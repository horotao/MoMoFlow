import { drawShader } from '../src/nodes/actionNode/shaderEffect/render';
import { shaderSettings, type Effect } from '../src/nodes/actionNode/shaderEffect/settings';
import { renderPng } from '../src/nodes/actionNode/shared/image';
import { surface } from '../src/nodes/actionNode/shared/surface';

// FLORA reference samples on the 48 × 40 test pattern below. Only compare
// band zero for glitch: sin-based hashes can diverge across GPU drivers.
const samples: Record<Effect, number[][]> = {
  chromatic: [
    [47, 234, 149],
    [188, 192, 57],
    [98, 48, 195],
  ],
  glitch: [[44, 234, 151]],
  edges: [
    [93, 93, 93],
    [90, 90, 90],
    [90, 90, 90],
  ],
  crt: [
    [45, 192, 207],
    [134, 132, 19],
    [69, 33, 22],
  ],
  ripple: [
    [57, 231, 92],
    [178, 189, 94],
    [100, 50, 85],
  ],
  kaleidoscope: [
    [234, 55, 55],
    [209, 83, 203],
    [186, 100, 205],
  ],
  bloom: [
    [59, 251, 250],
    [245, 255, 87],
    [100, 48, 29],
  ],
  pixelate: [
    [28, 201, 39],
    [207, 201, 134],
    [88, 57, 143],
  ],
};
async function run() {
  const src = surface(48, 40),
    out = surface(1, 1);
  const frame = src.createImageData(48, 40);
  for (let i = 0; i < 48 * 40; i++)
    frame.data.set([(i % 48) * 5, Math.floor(i / 48) * 6, (i * 31) % 255, 255], 4 * i);
  src.putImageData(frame, 0, 0);
  const image = new Image();
  image.src = src.canvas.toDataURL();
  await image.decode();
  for (const effect of Object.keys(samples) as Effect[]) {
    drawShader(image, shaderSettings({ effect }), out);
    samples[effect].forEach((rgb, i) => {
      const [x, y] = [
        [11, 39],
        [36, 32],
        [20, 8],
      ][i];
      const actual = out.getImageData(x, y, 1, 1).data;
      if (rgb.some((v, c) => Math.abs(v - actual[c]) > 2)) throw Error(effect + ' ' + actual);
    });
    if (effect !== 'pixelate') {
      const original = out.getImageData(0, 0, 48, 40).data;
      drawShader(image, shaderSettings({ effect, blockSize: 64 }), out);
      if (out.getImageData(0, 0, 48, 40).data.some((v, i) => v !== original[i]))
        throw Error(effect + ' changed with hidden block size');
    }
    drawShader(image, shaderSettings({ effect, intensity: 0 }), out);
    if (out.getImageData(0, 0, 48, 40).data.some((v, i) => v !== frame.data[i]))
      throw Error(effect + ' intensity 0');
  }
  drawShader(image, shaderSettings({ effect: 'pixelate', blockSize: 1 }), out);
  if (out.getImageData(0, 0, 48, 40).data.some((v, i) => Math.abs(v - frame.data[i]) > 1))
    throw Error('1 px blocks should preserve the source');
  drawShader(image, shaderSettings({ effect: 'pixelate', blockSize: 8 }), out);
  const row = out.getImageData(0, 0, 16, 1).data;
  for (let x = 0; x < 16; x++) {
    if (Math.abs(row[4 * x] - (x < 8 ? 17.5 : 57.5)) > 1) throw Error('8 px block boundary');
  }
  src.clearRect(0, 0, 10, 10);
  const transparent = new Image();
  transparent.src = src.canvas.toDataURL();
  await transparent.decode();
  drawShader(transparent, shaderSettings({ effect: 'kaleidoscope' }), out);
  if (out.getImageData(0, 0, 1, 1).data[3] !== 0) throw Error('Source alpha');

  // Odd dimensions place a fragment at the exact center of the kaleidoscope.
  const odd = surface(47, 39);
  odd.drawImage(transparent, 0, 0);
  const centered = new Image();
  centered.src = odd.canvas.toDataURL();
  await centered.decode();
  drawShader(centered, shaderSettings({ effect: 'kaleidoscope' }), out);
  const center = odd.getImageData(23, 19, 1, 1).data;
  if (out.getImageData(23, 19, 1, 1).data.some((v, i) => Math.abs(v - center[i]) > 1))
    throw Error('Kaleidoscope center');

  const asset = { id: 'source', name: 'source.png', kind: 'image', url: centered.src } as const;
  for (const effect of Object.keys(samples) as Effect[]) {
    const settings = shaderSettings({ effect, intensity: 0.45, blockSize: 7 });
    drawShader(centered, settings, out);
    const preview = out.getImageData(0, 0, 47, 39).data;
    const { blob } = await renderPng(asset, settings, drawShader, new AbortController().signal);
    const png = await createImageBitmap(blob);
    try {
      if (blob.type !== 'image/png' || png.width !== 47 || png.height !== 39)
        throw Error(effect + ' PNG format or dimensions');
      odd.globalCompositeOperation = 'copy';
      odd.drawImage(png, 0, 0);
      if (odd.getImageData(0, 0, 47, 39).data.some((v, i) => v !== preview[i]))
        throw Error(effect + ' PNG differs from preview');
    } finally {
      png.close();
    }
  }
}
const status = document.querySelector('pre')!;
void run().then(
  () => {
    status.textContent = 'PASS · 8 effects, pixel block sizes, isolated controls, source alpha, center and PNG parity';
  },
  (error) => {
    status.textContent = 'FAIL · ' + error;
  }
);
