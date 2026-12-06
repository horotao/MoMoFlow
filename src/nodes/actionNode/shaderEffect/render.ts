import { knobs, type Effect, type ShaderSettings } from './settings';
import { fragment, vertex } from './shaders';

function link(gl: WebGLRenderingContext, effect: Effect) {
  const program = gl.createProgram();
  if (!program) throw Error('WebGL program');
  for (const [type, code] of [
    [gl.VERTEX_SHADER, vertex],
    [gl.FRAGMENT_SHADER, fragment(effect)],
  ] as const) {
    const shader = gl.createShader(type);
    if (!shader) throw Error('WebGL shader');
    gl.shaderSource(shader, code);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
    gl.deleteShader(shader);
  }
  gl.bindAttribLocation(program, 0, 'position');
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    throw Error(gl.getProgramInfoLog(program) || 'WebGL link');
  }
  return {
    program,
    size: gl.getUniformLocation(program, 'size'),
    intensity: gl.getUniformLocation(program, 'intensity'),
    amount: gl.getUniformLocation(program, 'amount'),
  };
}

// Cards retain their own 2D frames. Share one GPU context so large canvases
// don't exhaust the browser's context limit. The sampler uses texture unit 0.
function createRenderer() {
  const canvas = document.createElement('canvas');
  const gl = canvas.getContext('webgl', { premultipliedAlpha: false, preserveDrawingBuffer: true });
  if (!gl) throw Error('WebGL unavailable');
  const programs = new Map<Effect, ReturnType<typeof link>>();
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
  for (const axis of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T])
    gl.texParameteri(gl.TEXTURE_2D, axis, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  let uploaded: HTMLImageElement | undefined;

  return {
    gl,
    draw(image: HTMLImageElement, settings: ShaderSettings, out: CanvasRenderingContext2D) {
      const { naturalWidth: w, naturalHeight: h } = image;
      if (uploaded !== image) {
        if (canvas.width !== w) canvas.width = w;
        if (canvas.height !== h) canvas.height = h;
        if (gl.drawingBufferWidth !== w || gl.drawingBufferHeight !== h) throw Error('WebGL size');
        gl.viewport(0, 0, w, h);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
        uploaded = image;
      }
      const { effect, intensity } = settings;
      const pipeline = programs.get(effect) ?? link(gl, effect);
      programs.set(effect, pipeline);
      const [x, y] = knobs[effect];
      gl.useProgram(pipeline.program);
      gl.uniform2f(pipeline.size, w, h);
      gl.uniform1f(pipeline.intensity, intensity);
      gl.uniform2f(pipeline.amount, x ? settings[x] : 0, y ? settings[y] : 0);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      if (gl.isContextLost() || gl.getError() !== gl.NO_ERROR) throw Error('WebGL draw');
      if (out.canvas.width !== w) out.canvas.width = w;
      if (out.canvas.height !== h) out.canvas.height = h;
      out.globalCompositeOperation = 'copy';
      out.drawImage(canvas, 0, 0);
    },
  };
}

let renderer: ReturnType<typeof createRenderer> | undefined;
let idle: number | undefined;
function release() {
  renderer?.gl.getExtension('WEBGL_lose_context')?.loseContext();
  renderer = undefined;
}

export function drawShader(image: HTMLImageElement, settings: ShaderSettings, out: CanvasRenderingContext2D) {
  window.clearTimeout(idle);
  if (renderer?.gl.isContextLost()) release();
  try {
    renderer ??= createRenderer();
    renderer.draw(image, settings, out);
    idle = window.setTimeout(release, 5000);
  } catch (error) {
    release();
    throw error;
  }
}
