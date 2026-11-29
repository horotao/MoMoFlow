import type { CropHandle } from './imageCrop';

export type OutpaintHandle = Exclude<CropHandle, 'move'>;
export type Margins = { top: number; right: number; bottom: number; left: number };
export const zeroMargins: Margins = { top: 0, right: 0, bottom: 0, left: 0 };

export function resizeMargins(start: Margins, handle: OutpaintHandle, dx: number, dy: number): Margins {
  // Quantize the pointer delta so reversing a drag at fractional zoom
  // returns exactly to zero and dismisses the prompt.
  dx = Math.round(dx * 64) / 64;
  dy = Math.round(dy * 64) / 64;
  return {
    top: handle.includes('n') ? Math.max(0, start.top - dy) : start.top,
    bottom: handle.includes('s') ? Math.max(0, start.bottom + dy) : start.bottom,
    left: handle.includes('w') ? Math.max(0, start.left - dx) : start.left,
    right: handle.includes('e') ? Math.max(0, start.right + dx) : start.right,
  };
}

// Image edits accept multiples of 16. Keep the requested framing and use
// roughly one megapixel, matching the default 1K masked-edit setting.
export function outpaintGeometry(view: { width: number; height: number }, margins: Margins) {
  const frameWidth = view.width + margins.left + margins.right;
  const frameHeight = view.height + margins.top + margins.bottom;
  const ratio = frameWidth / frameHeight;
  if (ratio > 3 || ratio < 1 / 3) throw new Error('扩图后的宽高比须在 1:3 至 3:1 之间，请调整手柄。');
  const short = Math.round(64 / Math.sqrt(Math.max(ratio, 1 / ratio)));
  const long = Math.round(short * Math.max(ratio, 1 / ratio));
  const width = (ratio >= 1 ? long : short) * 16;
  const height = (ratio >= 1 ? short : long) * 16;
  const left = Math.round(margins.left / frameWidth * width);
  const right = Math.round(margins.right / frameWidth * width);
  const top = Math.round(margins.top / frameHeight * height);
  const bottom = Math.round(margins.bottom / frameHeight * height);
  if (!(left || right || top || bottom)) throw new Error('请再向外拖动一点，为扩图留出空间。');
  return { width, height, original: { x: left, y: top, width: width - left - right, height: height - top - bottom } };
}
