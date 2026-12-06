import { clamp, parseHex } from '../../../lib/color.ts';
import type { FilterSettings } from './settings.ts';

export const luma = (r: number, g: number, b: number) => r * 0.299 + g * 0.587 + b * 0.114;

// Restart Mulberry32 at seed zero for each frame. Consume two nonzero samples
// per pixel in scan order, even for transparent pixels, to keep the grain fixed.
function normalNoise() {
  let seed = 0;
  function uniform(): number {
    seed = (seed + 0x6d2b79f5) | 0;
    let x = Math.imul(seed ^ (seed >>> 15), seed | 1);
    x ^= x + Math.imul(x ^ (x >>> 7), x | 61);
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296 || uniform();
  }
  return () => Math.sqrt(-2 * Math.log(uniform())) * Math.cos(2 * Math.PI * uniform());
}

// Match both float32 stages without allocating a second full-size RGB buffer.
// Clamp only on assignment to the byte array, after blending and half-up rounding.
function mix(original: number, effect: number, amount: number) {
  return Math.round(Math.fround(original * (1 - amount) + Math.fround(effect) * amount));
}

export function filterPixels(
  pixels: Uint8ClampedArray,
  width: number,
  settings: FilterSettings,
  dots?: Uint8ClampedArray
) {
  const { filter, intensity, grain, vignetteSoftness: softness } = settings;
  if (!intensity) return;
  if (filter === 'halftone' && dots?.length !== pixels.length) throw Error('缺少网点图像');
  const low = parseHex(settings.shadowColor)!;
  const high = parseHex(settings.highlightColor)!;
  const target = parseHex(settings.targetColor)!;
  const noise = normalNoise();
  const cx = width / 2,
    cy = pixels.length / (8 * width);
  const radius = Math.sqrt(cx * cx + cy * cy);
  const start = 1 - softness;
  const mask = 255 << (8 - settings.posterizeBits);
  const solar = (c: number) => (c < settings.solarizeThreshold ? c : 255 - c);
  const warmth = settings.sepiaWarmth - 1;
  for (let i = 0; i < pixels.length; i += 4) {
    const r = pixels[i],
      g = pixels[i + 1],
      b = pixels[i + 2];
    const y = luma(r, g, b);
    let red: number, green: number, blue: number;
    switch (filter) {
      case 'grayscale':
        red = green = blue = y;
        break;
      case 'bw':
        red = green = blue = y > settings.bwThreshold ? 255 : 0;
        break;
      case 'moon':
        red = green = blue = 128 + (y - 128) * 1.25;
        break;
      case 'noir':
        red = green = blue = 128 + (y - 128) * 1.5 + (grain ? grain * noise() : 0);
        break;
      case 'sepia':
        red = r * (0.393 + 0.02 * warmth) + g * (0.769 + 0.02 * warmth) + b * (0.189 + 0.02 * warmth);
        green = r * (0.349 + 0.04 * warmth) + g * (0.686 + 0.04 * warmth) + b * (0.168 + 0.04 * warmth);
        blue = r * (0.272 - 0.06 * warmth) + g * (0.534 - 0.06 * warmth) + b * (0.131 - 0.06 * warmth);
        break;
      case 'invert':
        red = 255 - r;
        green = 255 - g;
        blue = 255 - b;
        break;
      case 'posterize':
        red = r & mask;
        green = g & mask;
        blue = b & mask;
        break;
      case 'solarize':
        red = solar(r);
        green = solar(g);
        blue = solar(b);
        break;
      case 'duotone': {
        const t = y / 255;
        red = low.r * (1 - t) + high.r * t;
        green = low.g * (1 - t) + high.g * t;
        blue = low.b * (1 - t) + high.b * t;
        break;
      }
      case 'clarendon': {
        const a = (r - 128) * 1.3 + 128,
          c = (g - 128) * 1.3 + 128,
          d = (b - 128) * 1.3 + 128;
        const gray = luma(a, c, d),
          cool = 15 * (1 - gray / 255);
        red = gray + (a - gray) * 1.25 - cool;
        green = gray + (c - gray) * 1.25;
        blue = gray + (d - gray) * 1.25 + cool;
        break;
      }
      case 'nashville':
        red = Math.max(50, r + 20);
        green = Math.max(40, g + 5);
        blue = Math.max(45, b - 25);
        break;
      case 'fade': {
        const a = r * 0.85 + 30,
          c = g * 0.85 + 30,
          d = b * 0.85 + 30;
        const gray = luma(a, c, d);
        red = gray + (a - gray) * 0.85;
        green = gray + (c - gray) * 0.85;
        blue = gray + (d - gray) * 0.85;
        break;
      }
      case 'vignette': {
        const dx = ((i / 4) % width) - cx,
          dy = Math.floor(i / 4 / width) - cy;
        const distance = Math.sqrt(dx * dx + dy * dy) / radius;
        const factor = 1 - settings.vignetteStrength * clamp((distance - start) / (1 - start), 0, 1);
        red = r * factor;
        green = g * factor;
        blue = b * factor;
        break;
      }
      case 'colorpop': {
        const delta = Math.max(Math.abs(r - target.r), Math.abs(g - target.g), Math.abs(b - target.b));
        const keep = clamp(1 - delta / settings.colorpopTolerance, 0, 1);
        const gray = y * (1 - keep);
        red = gray + r * keep;
        green = gray + g * keep;
        blue = gray + b * keep;
        break;
      }
      case 'crossprocess':
        red = r * 1.05 + 5;
        green = g * 1.1 - 10;
        blue = b * 0.9 + 15;
        break;
      case 'halftone':
        red = dots![i];
        green = dots![i + 1];
        blue = dots![i + 2];
        break;
    }
    pixels[i] = mix(r, red, intensity);
    pixels[i + 1] = mix(g, green, intensity);
    pixels[i + 2] = mix(b, blue, intensity);
  }
}
