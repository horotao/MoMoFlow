import type { Grade } from './settings';

// Column-major CSS filter matrices. Keep the two clamps separate even when
// combining filters would be faster: clipped saturated colors rotate differently.
export function coefficients(p: Grade) {
  const angle = (p.hueShift * Math.PI) / 180;
  const cos = Math.cos(angle),
    sin = Math.sin(angle);
  const weights = [0.213, 0.715, 0.072];
  const rotation = [-0.213, 0.143, -0.787, -0.715, 0.14, 0.715, 0.928, -0.283, 0.072];
  const matrix = (amount: number, turn: number) =>
    rotation.map((v, i) => {
      const gray = weights[Math.floor(i / 3)];
      return gray + ((i % 4 === 0 ? 1 : 0) - gray) * amount + turn * v;
    });
  return {
    sat: matrix(p.saturation, 0),
    hue: matrix(cos, sin),
    bias: [40 * p.warmth + 15 * p.tint, -30 * p.tint, -30 * p.warmth + 15 * p.tint],
  };
}

const clip = (n: number) => Math.max(0, Math.min(1, n));
const channel = (m: number[], i: number, r: number, g: number, b: number) =>
  clip(m[i] * r + m[i + 3] * g + m[i + 6] * b);

// Same sRGB arithmetic for devices without WebGL or textures larger than the GPU limit.
export function gradePixels(bytes: Uint8ClampedArray, p: Grade) {
  const { sat, hue, bias } = coefficients(p);
  const tone = (v: number) => clip((clip((v / 255) * p.brightness) - 0.5) * p.contrast + 0.5);
  for (let i = 0; i < bytes.length; i += 4) {
    const a = tone(bytes[i]),
      b = tone(bytes[i + 1]),
      c = tone(bytes[i + 2]);
    const x = channel(sat, 0, a, b, c),
      y = channel(sat, 1, a, b, c),
      z = channel(sat, 2, a, b, c);
    const red = 255 * channel(hue, 0, x, y, z) + bias[0],
      green = 255 * channel(hue, 1, x, y, z) + bias[1],
      blue = 255 * channel(hue, 2, x, y, z) + bias[2];
    const l = (0.299 * red + 0.587 * green + 0.114 * blue) / 255;
    const lift = 60 * (p.highlights * l * l + p.shadows * (1 - l) * (1 - l));
    bytes[i] = red + lift;
    bytes[i + 1] = green + lift;
    bytes[i + 2] = blue + lift;
  }
}
