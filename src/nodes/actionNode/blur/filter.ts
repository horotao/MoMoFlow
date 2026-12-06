import { independentFilter } from './independent.ts';
import type { Settings } from './settings.ts';

const spinDegrees = 20;
const radians = Math.PI / 180;

export function samples(s: Settings, scale: number) {
  const motion = s.blurType === 'motion';
  // Keep the same sample count at preview resolution. Radius controls density
  // in radial mode, while strength determines the extent of the transform.
  const steps = Math.max(1, s.radius * (motion ? 2 : 1));
  const angle = s.angle * radians;
  return Array.from({ length: steps + 1 }, (_, i) => {
    const t = i / steps;
    const distance = (2 * t - 1) * s.radius * scale;
    const strength = t * s.radialStrength;
    return {
      x: motion ? distance * Math.cos(angle) : 0,
      y: motion ? distance * Math.sin(angle) : 0,
      zoom: !motion && s.radialMode === 'zoom' ? 1 + strength : 1,
      rotation: !motion && s.radialMode === 'spin' ? strength * spinDegrees * radians : 0,
    };
  });
}

// The sharp band and its linear falloff on each side share the same half-width.
export function tiltAmount(position: number, center: number, width: number) {
  return Math.min(1, Math.max(0, (2 * Math.abs(position - center)) / width - 1));
}

export function selectPixels(src: ImageData, blurred: ImageData, s: Settings) {
  const { data, width, height } = src;
  const out = blurred.data;
  const rgb = parseInt(s.targetColor.slice(1), 16);
  for (let i = 0; i < data.length; i += 4) {
    let amount: number;
    if (s.blurType === 'targetcolor') {
      const delta = Math.max(
        Math.abs(data[i] - (rgb >> 16)),
        Math.abs(data[i + 1] - ((rgb >> 8) & 255)),
        Math.abs(data[i + 2] - (rgb & 255))
      );
      amount = delta <= s.targetTolerance !== s.targetInvert ? 1 : 0;
    } else {
      const pos =
        s.tiltOrientation === 'horizontal' ? Math.floor(i / 4 / width) / height : ((i / 4) % width) / width;
      amount = tiltAmount(pos, s.tiltCenter, s.tiltWidth);
    }
    if (amount === 1) continue;
    for (let c = i; c < i + 4; c++) out[c] = data[c] + (out[c] - data[c]) * amount;
  }
}

export function filterImage(image: ImageData, s: Settings, scale: number, preserveSource = false): ImageData {
  if (!s.radius) return image;
  const { width, height } = image;
  const radius = s.radius * scale;
  if (['box', 'bilateral', 'bokeh'].includes(s.blurType)) {
    const pixels = independentFilter(image.data, width, height, Math.max(1, Math.round(radius)), s);
    // Live previews retain their input for the next frame. One-shot exports
    // can reuse the original buffer, including on very large images.
    if (preserveSource) return new ImageData(pixels, width, height);
    image.data.set(pixels);
    return image;
  }

  const source = new OffscreenCanvas(width, height).getContext('2d');
  const output = new OffscreenCanvas(width, height).getContext('2d');
  if (!source || !output) throw new Error('无法创建模糊画布');
  source.putImageData(image, 0, 0);
  if (s.blurType === 'motion' || s.blurType === 'radial') {
    // Repeated source-over draws on transparent pixels preserve both the
    // directional bias and the partial alpha of the reference PNG.
    const layers = samples(s, scale);
    output.globalAlpha = 1 / layers.length;
    for (const { x, y, zoom, rotation } of layers) {
      output.setTransform(1, 0, 0, 1, width / 2 + x, height / 2 + y);
      output.rotate(rotation);
      output.scale(zoom, zoom);
      output.drawImage(source.canvas, -width / 2, -height / 2);
    }
  } else {
    output.filter = 'blur(' + radius + 'px)';
    output.drawImage(source.canvas, 0, 0);
  }
  const result = output.getImageData(0, 0, width, height);
  if (s.blurType === 'tiltshift' || s.blurType === 'targetcolor') selectPixels(image, result, s);
  return result;
}
