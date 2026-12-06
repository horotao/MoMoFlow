import { assetBlob } from '../../fileMedia';
import type { FileAsset } from '../../types';
import { surface } from '../shared/surface';
import { coefficients, gradePixels } from './grade';
import type { Grade } from './settings';

const vertex = `
attribute vec2 pos;
varying vec2 uv;
void main(){
  uv = vec2(0.5 + pos.x * 0.5, 0.5 - pos.y * 0.5);
  gl_Position = vec4(pos,0.,1.);
}`;
const fragment = `
precision highp float;
varying vec2 uv;
uniform sampler2D source;
uniform vec4 tone;
uniform mat3 saturation, hue;
uniform vec3 bias;
void main(){
  vec4 pixel = texture2D(source, uv);
  vec3 rgb = clamp(pixel.rgb * tone.x, 0., 1.);
  rgb = clamp((rgb - 0.5) * tone.y + 0.5, 0., 1.);
  rgb = clamp(saturation * rgb, 0., 1.);
  rgb = clamp(hue * rgb, 0., 1.) * 255. + bias;
  // FLORA weights highlights and shadows before clipping the temperature/tint offsets.
  float l = dot(rgb, vec3(0.299, 0.587, 0.114)) / 255.;
  vec2 weight = vec2(l, 1. - l);
  rgb += 60. * dot(tone.zw, weight * weight);
  gl_FragColor = vec4(clamp(rgb / 255., 0., 1.), pixel.a);
}`;

function pipeline(gl: WebGLRenderingContext) {
  const program = gl.createProgram();
  if (!program) throw Error('WebGL program');
  for (const [type, code] of [
    [gl.VERTEX_SHADER, vertex],
    [gl.FRAGMENT_SHADER, fragment],
  ] as const) {
    const shader = gl.createShader(type);
    if (!shader) throw Error('WebGL shader');
    gl.shaderSource(shader, code);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
    gl.deleteShader(shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS))
    throw Error(gl.getProgramInfoLog(program) ?? 'WebGL link');
  gl.useProgram(program);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const pos = gl.getAttribLocation(program, 'pos');
  gl.enableVertexAttribArray(pos);
  gl.vertexAttribPointer(pos, 2, gl.FLOAT, false, 0, 0);
  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
  for (const key of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T])
    gl.texParameteri(gl.TEXTURE_2D, key, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  const uniform = (key: string) => gl.getUniformLocation(program, key);
  const tone = uniform('tone'),
    sat = uniform('saturation'),
    hue = uniform('hue'),
    bias = uniform('bias');
  const limit = gl.getParameter(gl.MAX_TEXTURE_SIZE);
  let uploaded: HTMLImageElement | undefined;
  return (image: HTMLImageElement, p: Grade, out: CanvasRenderingContext2D) => {
    const { width, height } = out.canvas;
    if (width > limit || height > limit) return false;
    if (uploaded !== image) {
      uploaded = undefined;
      gl.canvas.width = width;
      gl.canvas.height = height;
      if (gl.drawingBufferWidth !== width || gl.drawingBufferHeight !== height) return false;
      gl.viewport(0, 0, width, height);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
      if (gl.getError() !== gl.NO_ERROR) return false;
      uploaded = image;
    }
    const m = coefficients(p);
    gl.uniform4f(tone, p.brightness, p.contrast, p.highlights, p.shadows);
    gl.uniformMatrix3fv(sat, false, m.sat);
    gl.uniformMatrix3fv(hue, false, m.hue);
    gl.uniform3fv(bias, m.bias);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    if (gl.isContextLost() || gl.getError() !== gl.NO_ERROR) return false;
    out.drawImage(gl.canvas, 0, 0);
    return true;
  };
}

// A single transient context serves all cards. Each card retains its own 2D
// frame. Repeated slider ticks on the same image only update uniforms.
let gpu: { gl: WebGLRenderingContext; draw: ReturnType<typeof pipeline> } | undefined;
let idle: number | undefined;
function release() {
  gpu?.gl.getExtension('WEBGL_lose_context')?.loseContext();
  gpu = undefined;
}
function drawGpu(image: HTMLImageElement, p: Grade, out: CanvasRenderingContext2D) {
  if (gpu?.gl.isContextLost()) release();
  if (!gpu) {
    const gl = document
      .createElement('canvas')
      .getContext('webgl', { premultipliedAlpha: false, preserveDrawingBuffer: true });
    if (!gl) return false;
    try {
      gpu = { gl, draw: pipeline(gl) };
    } catch {
      gl.getExtension('WEBGL_lose_context')?.loseContext();
      return false;
    }
  }
  window.clearTimeout(idle);
  idle = window.setTimeout(release, 5000);
  return gpu.draw(image, p, out);
}
export function drawGrade(image: HTMLImageElement, p: Grade, out: CanvasRenderingContext2D) {
  const width = image.naturalWidth,
    height = image.naturalHeight;
  if (out.canvas.width !== width) out.canvas.width = width;
  if (out.canvas.height !== height) out.canvas.height = height;
  out.globalCompositeOperation = 'copy';
  if (drawGpu(image, p, out)) return;
  out.drawImage(image, 0, 0);
  const frame = out.getImageData(0, 0, width, height);
  gradePixels(frame.data, p);
  out.putImageData(frame, 0, 0);
}
export async function readImage(asset: FileAsset, signal: AbortSignal) {
  const url = URL.createObjectURL(await assetBlob(asset, signal));
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    signal.throwIfAborted();
    return image;
  } finally {
    URL.revokeObjectURL(url);
  }
}
export async function renderGrade(asset: FileAsset, p: Grade, signal: AbortSignal) {
  const image = await readImage(asset, signal);
  const width = image.naturalWidth,
    height = image.naturalHeight;
  const out = surface(width, height);
  drawGrade(image, p, out);
  const blob = await new Promise<Blob>((resolve, reject) =>
    out.canvas.toBlob((b) => (b ? resolve(b) : reject(Error('PNG 编码失败'))), 'image/png')
  );
  signal.throwIfAborted();
  return { blob, width, height };
}
