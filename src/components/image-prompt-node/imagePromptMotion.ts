// Shared by prompt editors and text results. Layout pixels stay independent of canvas zoom.
const motion = {
  depth: 74, scale: 95, blur: 1.55,
  bottomDepth: 136, bottomFade: 50, paragraphDim: 34,
};
export const wheelDuration = 400;

function smooth(value: number) {
  const t = Math.min(1, Math.max(0, value));
  return t * t * (3 - 2 * t);
}

export function wheelRemainder(elapsed: number) {
  const t = Math.max(0, Math.min(1, elapsed / wheelDuration));
  return (1 - t) ** 3 * (1 + 3 * t);
}

// Shared by uniform prompt rows and the measured lines of a formatted result.
export function motionEdges(top: number, viewport: number, scrollHeight: number, contentHeight: number,
  line: number) {
  const edge = top + viewport;
  const padding = scrollHeight - contentHeight;
  const topDepth = Math.min(motion.depth, viewport * .44);
  const depth = Math.min(motion.bottomDepth, viewport * .48);
  const topStrength = topDepth ? smooth(top / (line / 2)) : 0;
  const bottomStrength = smooth((scrollHeight - edge) / Math.max(1, Math.min(3 * line, padding || line)));
  return { edge, topDepth, depth, topStrength, bottomStrength };
}

type Edges = ReturnType<typeof motionEdges>;

export function edgeValue(preview: number) {
  return `calc(1 - ${1 - preview} * var(--edge-preview))`;
}

export function edgeMask({ edge, topStrength, depth }: Edges, scrollHeight: number) {
  // The final 17px soften the clip separately from per-line paragraph dimming.
  const bottom = depth ? smooth((scrollHeight - edge) / 18) * motion.bottomFade / 86 : 0;
  return `linear-gradient(rgb(0 0 0 / ${edgeValue(1 - topStrength)}), black 10px, black calc(100% - 17px), rgb(0 0 0 / ${edgeValue(1 - bottom)}))`;
}

export function promptBands(top: number, viewport: number, scrollHeight: number, contentHeight: number, line: number) {
  const edges = motionEdges(top, viewport, scrollHeight, contentHeight, line);
  const { topDepth, depth, edge, bottomStrength } = edges;
  const first = Math.floor(top / line) * line;
  // A short prompt above the result has room for only a few lines. Split by
  // line center there, so neither edge can take a line from the other.
  const rows = Math.ceil(topDepth / line + .5);
  const topEnd = top > 0 && topDepth ? Math.min(first + rows * line,
    Math.ceil((edge - depth) / line - .5) * line) : first;
  const bottomEnd = Math.min(contentHeight, Math.ceil(edge / line) * line);
  const bottomStart = depth && bottomStrength
    ? Math.min(bottomEnd, Math.max(topEnd, Math.floor((edge - depth) / line) * line))
    : bottomEnd;
  return { ...edges, first, topEnd, bottomStart, bottomEnd };
}

export function exitingLine({ topStrength, topDepth }: Edges, center: number) {
  const t = topDepth ? topStrength * smooth(1 - center / topDepth) : 0;
  return { scale: 1 - (1 - motion.scale / 100) * t, blur: motion.blur * t, opacity: 1 - t ** 1.8 };
}

export function enteringOpacity({ edge, depth, bottomStrength }: Edges, y: number, paragraph: number, line: number) {
  if (!depth || !bottomStrength) return 1;
  const distance = Math.max(0, edge - y - line / 2);
  const progress = Math.max(0, 1 - distance / depth);
  const dim = smooth((paragraph + line / 2 - edge + depth) / (1.5 * line)) * motion.paragraphDim / 100;
  const opacity = (1 - motion.bottomFade / 100 * progress ** 1.25) * (1 - dim);
  return 1 - (1 - opacity) * bottomStrength;
}
