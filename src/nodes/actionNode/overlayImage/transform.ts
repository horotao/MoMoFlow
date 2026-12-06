import { clamp, type Overlay, type Point } from './settings.ts';

export const handles = {
  nw: [-1, -1], n: [0, -1], ne: [1, -1], e: [1, 0],
  se: [1, 1], s: [0, 1], sw: [-1, 1], w: [-1, 0],
} as const;
export type Gesture = keyof typeof handles | 'move' | 'rotate';
export const radians = (degrees: number) => degrees * Math.PI / 180;

function rotate(x: number, y: number, angle: number) {
  const c = Math.cos(angle), s = Math.sin(angle);
  return { x: c * x - s * y, y: s * x + c * y };
}

// Pointers are measured in the displayed base image, excluding letterboxing.
// Work in pixels until the final conversion so rotation also works on non-square images.
export function transformOverlay(
  start: Overlay, gesture: Gesture, from: Point, to: Point, width: number, height: number
): Overlay {
  const { center, size, rotation } = start;
  const dx = to.x - from.x, dy = to.y - from.y;
  const move = (x: number, y: number) => ({ x: clamp(center.x + x / width), y: clamp(center.y + y / height) });
  if (gesture === 'move') return { ...start, center: move(dx, dy) };
  if (gesture === 'rotate') {
    const angle = (p: Point) => Math.atan2(p.y - center.y * height, p.x - center.x * width);
    const degrees = rotation + (angle(to) - angle(from)) * 180 / Math.PI;
    return { ...start, rotation: ((degrees + 540) % 360) - 180 };
  }
  const [sx, sy] = handles[gesture];
  const local = rotate(dx, dy, -radians(rotation));
  const w = size.x * width, h = size.y * height;
  let x = clamp(size.x + sx * local.x / width, 0.01);
  let y = clamp(size.y + sy * local.y / height, 0.01);
  if (sx && sy) {
    // Project onto the diagonal to preserve aspect ratio around the opposite corner.
    const factor = clamp(1 + (sx * w * local.x + sy * h * local.y) / (w * w + h * h),
      0.01 / Math.min(size.x, size.y), 1 / Math.max(size.x, size.y));
    x = size.x * factor;
    y = size.y * factor;
  }
  const shift = rotate(sx * (x * width - w) / 2, sy * (y * height - h) / 2, radians(rotation));
  return { ...start, size: { x, y }, center: move(shift.x, shift.y) };
}
