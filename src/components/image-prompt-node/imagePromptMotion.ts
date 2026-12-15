// Distances are in the editor's layout pixels, independent of canvas zoom.
const topDepth = 74;
const bottomDepth = 136;
export const wheelDuration = 400;

function smooth(value: number) {
  const t = Math.min(1, Math.max(0, value));
  return t * t * (3 - 2 * t);
}

export function wheelRemainder(elapsed: number) {
  const t = Math.max(0, Math.min(1, elapsed / wheelDuration));
  return (1 - t) ** 3 * (1 + 3 * t);
}

export function promptBands(top: number, viewport: number, scrollHeight: number, contentHeight: number,
  line: number, selection?: { top: number; bottom: number }) {
  const first = Math.floor(top / line) * line;
  // Include the partially visible line. At zero, hand the first line back fully opaque.
  const rows = Math.ceil(topDepth / line + .5);
  let topEnd = first + (top > 0 ? rows * line : 0);
  const topStrength = smooth(top / (line / 2));
  const edge = top + viewport;
  const depth = Math.min(bottomDepth, viewport * .48, Math.max(0, viewport - rows * line));
  const padding = scrollHeight - contentHeight;
  const bottomStrength = smooth((scrollHeight - edge) / Math.max(1, Math.min(3 * line, padding)));
  const bottomEnd = Math.min(contentHeight, Math.ceil(edge / line) * line);
  let bottomStart = depth && bottomStrength
    ? Math.min(bottomEnd, Math.max(topEnd, Math.floor((edge - depth) / line) * line))
    : bottomEnd;
  // Reveal the native selection without uncovering clipped text at either edge.
  if (selection && selection.bottom > top && selection.top < edge) {
    topEnd = Math.max(first, Math.min(topEnd, Math.floor(selection.top / line) * line));
    bottomStart = Math.min(bottomEnd, Math.max(bottomStart, Math.ceil(selection.bottom / line) * line));
  }
  return { first, topEnd, topStrength, edge, depth, bottomStart, bottomEnd, bottomStrength };
}

type Bands = ReturnType<typeof promptBands>;

export function exitingLine(bands: Bands, center: number) {
  const t = bands.topStrength * smooth(1 - center / topDepth);
  return { scale: 1 - .05 * t, blur: 1.55 * t, opacity: 1 - t ** 1.8 };
}

export function enteringLine(bands: Bands, y: number, paragraph: number, line: number) {
  const { edge, depth, bottomStrength } = bands;
  if (!depth || !bottomStrength) return { scale: 1, opacity: 1 };
  const distance = Math.max(0, edge - y - line / 2);
  const progress = Math.max(0, 1 - distance / depth);
  const dim = smooth((paragraph + line / 2 - edge + depth) / (1.5 * line)) * .34;
  const opacity = (1 - .86 * progress ** 1.25) * (1 - dim);
  const t = Math.max(0, 1 - distance / Math.min(2.8 * line, depth));
  return { scale: 1 + .02 * t * t * bottomStrength, opacity: 1 - (1 - opacity) * bottomStrength };
}
