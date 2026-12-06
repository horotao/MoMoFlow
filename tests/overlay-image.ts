import { drawOverlay } from '../src/nodes/actionNode/overlayImage/render';
import { overlayDefaults, type Overlay } from '../src/nodes/actionNode/overlayImage/settings';
import { surface } from '../src/nodes/actionNode/shared/surface';

const result = document.querySelector('output')!;
const base = surface(80, 50), layer = surface(20, 20), out = surface(80, 50);
base.fillStyle = '#3066aa';
base.fillRect(0, 0, 80, 50);
layer.fillStyle = '#ef9245';
layer.fillRect(0, 0, 20, 20);
const draw = (patch: Partial<Overlay>) => drawOverlay(base.canvas, layer.canvas, { ...overlayDefaults, ...patch }, out);
function expect(x: number, y: number, expected: number[]) {
  const actual = out.getImageData(x, y, 1, 1).data;
  if (expected.some((n, i) => Math.abs(n - actual[i]) > 1)) throw Error(`(${x}, ${y}) expected ${expected}, got ${actual}`);
}
try {
  const samples: Record<Overlay['blend'], number[]> = {
    normal: [239, 146, 69], multiply: [45, 58, 46], screen: [242, 190, 193],
    overlay: [90, 117, 131], 'soft-light': [103, 111, 144],
  };
  for (const blend of Object.keys(samples) as Overlay['blend'][]) {
    draw({ blend });
    expect(68, 42, samples[blend]);
    expect(40, 25, [48, 102, 170]);
  }
  draw({ opacity: 0.5 });
  expect(68, 42, [144, 124, 120, 255]);
  draw({ center: { x: 0.5, y: 0.5 }, size: { x: 0.5, y: 0.2 }, rotation: 90 });
  expect(40, 40, samples.normal);
  expect(55, 25, [48, 102, 170]);
  base.clearRect(0, 0, 80, 50);
  draw({ opacity: 0 });
  expect(40, 40, [0, 0, 0, 0]);
  result.textContent = 'PASS · 混合、透明度、旋转和透明背景';
} catch (error) {
  result.textContent = String(error);
  throw error;
}
