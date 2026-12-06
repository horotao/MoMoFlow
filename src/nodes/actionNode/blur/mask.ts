import type { Point, Stroke } from './settings';

// Preserve each pointer sample. Fill long gaps at roughly a quarter radius.
// The ratio is in image coordinates so preview, replay and export stamp alike.
const spacing = 0.25;
export function traceSegment(
  to: Point,
  from: Point | undefined,
  aspect: number,
  radius: number,
  stamp: (x: number, y: number) => void
) {
  if (!from) {
    stamp(to[0], to[1]);
    return;
  }
  const dx = to[0] - from[0],
    dy = to[1] - from[1];
  const distance = Math.hypot(dx, dy / aspect);
  if (!distance || radius <= 0) return;
  const steps = Math.max(1, Math.floor(distance / (radius * spacing)));
  for (let i = 1; i <= steps; i++) stamp(from[0] + (dx * i) / steps, from[1] + (dy * i) / steps);
}

export function beginStroke(ctx: CanvasRenderingContext2D, stroke: Stroke) {
  const { width, height } = ctx.canvas;
  const r = stroke.radius * width;
  const stamp = (u: number, v: number) => {
    const x = u * width,
      y = v * height;
    if (x + r < 0 || y + r < 0 || x - r >= width || y - r >= height) return;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    if (stroke.hardness === 1) {
      ctx.fillStyle = 'white';
    } else {
      const gradient = ctx.createRadialGradient(x, y, r * stroke.hardness, x, y, r);
      gradient.addColorStop(0, 'white');
      gradient.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = gradient;
    }
    ctx.fill();
  };
  return (to: Point, from?: Point) => {
    ctx.globalAlpha = stroke.intensity;
    ctx.globalCompositeOperation = stroke.erase ? 'destination-out' : 'source-over';
    traceSegment(to, from, width / height, stroke.radius, stamp);
  };
}
