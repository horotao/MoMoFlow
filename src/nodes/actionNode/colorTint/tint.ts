import { clamp, parseHex } from '../../../lib/color.ts';
import { tintDefaults, type Tint } from './settings.ts';

const luminance = (r: number, g: number, b: number) => r * 0.2126 + g * 0.7152 + b * 0.0722;

// All modes except Color are separable. Compute just 256 entries per channel
// per edit, including FLORA's rounding after the intensity mix.
function channelTable(t: number, amount: number, mode: Tint['blendMode']) {
  return Uint8Array.from({ length: 256 }, (_, i) => {
    const s = i / 255;
    let mixed: number;
    switch (mode) {
      case 'screen':
        mixed = 1 - (1 - s) * (1 - t);
        break;
      case 'overlay':
        mixed = s < 0.5 ? 2 * s * t : 1 - 2 * (1 - s) * (1 - t);
        break;
      case 'soft_light':
        mixed = (1 - 2 * t) * (s * s) + 2 * t * s;
        break;
      default:
        mixed = s * t;
    }
    return Math.round(clamp(s * (1 - amount) + mixed * amount, 0, 1) * 255);
  });
}

export function tintPixels(data: Uint8ClampedArray, settings: Tint) {
  const { color, intensity, blendMode } = settings;
  const amount = Number.isFinite(intensity) ? clamp(intensity, 0, 1) : tintDefaults.intensity;
  if (!amount) return;
  const rgb = parseHex(color) ?? parseHex(tintDefaults.color)!;
  const tr = rgb.r / 255,
    tg = rgb.g / 255,
    tb = rgb.b / 255;
  if (blendMode !== 'color') {
    const red = channelTable(tr, amount, blendMode);
    const green = channelTable(tg, amount, blendMode);
    const blue = channelTable(tb, amount, blendMode);
    for (let i = 0; i < data.length; i += 4) {
      data[i] = red[data[i]];
      data[i + 1] = green[data[i + 1]];
      data[i + 2] = blue[data[i + 2]];
    }
    return;
  }

  const tintLight = luminance(tr, tg, tb);
  const mix = (source: number, tinted: number) =>
    Math.round(255 * (source * (1 - amount) + clamp(tinted, 0, 1) * amount));
  for (let i = 0; i < data.length; i += 4) {
    const sr = data[i] / 255,
      sg = data[i + 1] / 255,
      sb = data[i + 2] / 255;
    const light = luminance(sr, sg, sb);
    const offset = light - tintLight;
    let r = tr + offset,
      g = tg + offset,
      b = tb + offset;
    // Bring the darkest channel into gamut first, then remeasure the brightest.
    // Scaling around the source luminance preserves it even on saturated tints.
    const low = Math.min(r, g, b);
    if (low < 0) {
      const scale = light - low > 1e-6 ? light / (light - low) : 0;
      r = light + (r - light) * scale;
      g = light + (g - light) * scale;
      b = light + (b - light) * scale;
    }
    const high = Math.max(r, g, b);
    if (high > 1) {
      const scale = high - light > 1e-6 ? (1 - light) / (high - light) : 0;
      r = light + (r - light) * scale;
      g = light + (g - light) * scale;
      b = light + (b - light) * scale;
    }
    data[i] = mix(sr, r);
    data[i + 1] = mix(sg, g);
    data[i + 2] = mix(sb, b);
  }
}
