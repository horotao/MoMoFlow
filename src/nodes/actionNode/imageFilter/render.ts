import { surface } from '../shared/surface';
import { filterPixels, luma } from './pixels';
import type { FilterSettings } from './settings';

const oversized = '网点大于图片尺寸，请调小网点或更换大图';

function gridBounds(w: number, h: number, { dotAngle, dotSize }: FilterSettings) {
  const angle = (dotAngle * Math.PI) / 180;
  const extent = (x: number, y: number) =>
    Math.ceil(Math.abs(x * Math.cos(angle)) + Math.abs(y * Math.sin(angle)));
  const width = extent(w, h),
    height = extent(h, w);
  return { angle, extent, width, height, error: Math.min(width, height) < dotSize ? oversized : '' };
}

export function filterSizeError(settings: FilterSettings, size: { width?: number; height?: number }) {
  if (settings.filter !== 'halftone' || !settings.intensity || !size.width || !size.height) return '';
  return gridBounds(size.width, size.height, settings).error;
}

function halftone(image: HTMLImageElement, settings: FilterSettings) {
  const { dotSize, dotBg, dotColor } = settings;
  const { naturalWidth: w, naturalHeight: h } = image;
  const { angle, extent, width, height, error } = gridBounds(w, h, settings);
  if (error) throw Error(error);

  // Sample the rotated image over white, independently of the chosen paper color.
  const sample = surface(width, height);
  sample.fillStyle = '#fff';
  sample.fillRect(0, 0, width, height);
  sample.translate(width / 2, height / 2);
  sample.rotate(-angle);
  sample.drawImage(image, -w / 2, -h / 2);
  sample.resetTransform();
  const samples = sample.getImageData(0, 0, width, height).data;
  const grid = surface(width, height);
  grid.fillStyle = dotBg;
  grid.fillRect(0, 0, width, height);
  grid.fillStyle = dotColor;
  for (let y = 0; y + dotSize <= height; y += dotSize) {
    for (let x = 0; x + dotSize <= width; x += dotSize) {
      let sum = 0;
      for (let row = y; row < y + dotSize; row++) {
        const end = (row * width + x + dotSize) * 4;
        for (let i = end - dotSize * 4; i < end; i += 4)
          sum += luma(samples[i], samples[i + 1], samples[i + 2]);
      }
      const darkness = Math.max(0, 1 - sum / (dotSize * dotSize) / 255);
      const radius = Math.sqrt(darkness) * (dotSize * 0.55);
      if (radius < 0.4) continue;
      grid.beginPath();
      grid.arc(x + dotSize / 2, y + dotSize / 2, radius, 0, 2 * Math.PI);
      grid.fill();
    }
  }
  if (!angle) return grid.getImageData(0, 0, w, h).data;

  // Preserve the integer center crop (including half-pixel offsets on odd sizes).
  const ew = extent(width, height),
    eh = extent(height, width);
  const cropped = surface(ew, eh);
  cropped.fillStyle = dotBg;
  cropped.fillRect(0, 0, ew, eh);
  cropped.translate(ew / 2, eh / 2);
  cropped.rotate(angle);
  cropped.drawImage(grid.canvas, -width / 2, -height / 2);
  return cropped.getImageData(Math.floor((ew - w) / 2), Math.floor((eh - h) / 2), w, h).data;
}

// The shared preview keeps its decoded image across slider ticks. Cache the
// unmodified pixels so repeated reads cannot change alpha rounding or stack effects.
const originals = new WeakMap<HTMLImageElement, ImageData>();

export function drawFilter(image: HTMLImageElement, settings: FilterSettings, out: CanvasRenderingContext2D) {
  const { naturalWidth: width, naturalHeight: height } = image;
  if (out.canvas.width !== width) out.canvas.width = width;
  if (out.canvas.height !== height) out.canvas.height = height;
  let source = originals.get(image);
  if (!source) {
    const input = surface(width, height);
    input.drawImage(image, 0, 0);
    source = input.getImageData(0, 0, width, height);
    originals.set(image, source);
  }
  if (!settings.intensity) {
    out.putImageData(source, 0, 0);
    return;
  }
  const frame = new ImageData(source.data.slice(), width, height);
  const dots = settings.filter === 'halftone' ? halftone(image, settings) : undefined;
  filterPixels(frame.data, width, settings, dots);
  out.putImageData(frame, 0, 0);
}
