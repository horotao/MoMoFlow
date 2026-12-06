import type { Tint } from './settings';
import { tintPixels } from './tint';

export function drawTint(image: HTMLImageElement, settings: Tint, out: CanvasRenderingContext2D) {
  const { naturalWidth: width, naturalHeight: height } = image;
  if (out.canvas.width !== width) out.canvas.width = width;
  if (out.canvas.height !== height) out.canvas.height = height;
  out.globalCompositeOperation = 'copy';
  out.drawImage(image, 0, 0);
  if (settings.intensity === 0) return;
  const frame = out.getImageData(0, 0, width, height);
  tintPixels(frame.data, settings);
  out.putImageData(frame, 0, 0);
}
