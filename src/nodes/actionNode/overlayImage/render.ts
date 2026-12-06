import type { Overlay } from './settings';
import { radians } from './transform';

export function drawOverlay(base: CanvasImageSource, layer: CanvasImageSource, settings: Overlay, out: CanvasRenderingContext2D) {
  const { width, height } = out.canvas;
  const { center, size, rotation, opacity, blend } = settings;
  const w = width * size.x, h = height * size.y;
  out.clearRect(0, 0, width, height);
  out.drawImage(base, 0, 0, width, height);
  out.save();
  try {
    out.translate(center.x * width, center.y * height);
    out.rotate(radians(rotation));
    out.globalAlpha = opacity;
    out.globalCompositeOperation = blend === 'normal' ? 'source-over' : blend;
    out.drawImage(layer, -w / 2, -h / 2, w, h);
  } finally {
    out.restore();
  }
}
