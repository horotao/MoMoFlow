import type { Box } from './detection';

export type Corner = 'nw' | 'ne' | 'sw' | 'se';
export type Edit = import('../../nodes/elementEditImages').ElementBoxEdit;
export const coords = (b: Box) => [b.y_min, b.x_min, b.y_max, b.x_max];
const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));

export function selectBox(current: Box[], hit: Box, multiple: boolean): Box[] {
  if (!multiple) return current.length === 1 && current[0] === hit ? [] : [hit];
  return current.includes(hit) ? current.filter(box => box !== hit) : [...current, hit];
}

export function transform(b: Box, dx: number, dy: number, corner?: Corner): Box {
  const w = b.x_max - b.x_min, h = b.y_max - b.y_min;
  if (!corner) {
    const x = clamp(Math.round(dx), -b.x_min, 1000 - b.x_max);
    const y = clamp(Math.round(dy), -b.y_min, 1000 - b.y_max);
    return { ...b, x_min: b.x_min+x, x_max: b.x_max+x, y_min: b.y_min+y, y_max: b.y_max+y };
  }
  const left = corner.endsWith('w'), top = corner.startsWith('n');
  const ax = left ? b.x_max : b.x_min, ay = top ? b.y_max : b.y_min;
  const limit = Math.min((left ? ax : 1000-ax)/w, (top ? ay : 1000-ay)/h);
  const scale = clamp(1 + (dx*w*(left ? -1 : 1) + dy*h*(top ? -1 : 1))/(w*w+h*h),
    Math.min(1, Math.max(4/w, 4/h)), limit);
  const width = Math.round(w*scale), height = Math.round(h*scale);
  return { ...b, x_min: left ? ax-width : ax, x_max: left ? ax : ax+width,
    y_min: top ? ay-height : ay, y_max: top ? ay : ay+height };
}

export function elementEdits(references: ReadonlyMap<Box,Box>): Edit[] {
  return Array.from(references, ([source,target]) => ({
    label: source.label, source: coords(source),
    ...(source === target ? {} : { target: coords(target) }),
  }));
}

export function editPrompt(edits: Edit[]) {
  const moving = edits.some(edit => edit.target);
  return [
    'Edit Image 1 using the user instruction. Keep the canvas, viewpoint and aspect ratio fixed. Preserve unrelated details.',
    'Image 2 is a location guide only. Each pink SOURCE identifies an existing referenced object. Numbers correspond to the list order. Apply the requested changes to the referenced objects. Never render the guide markings or labels.',
    'For entries without a target, preserve position and size unless the user explicitly requests otherwise.',
    ...(moving ? ['For entries with a target, move and uniformly resize the same object into the matching green TARGET, applying any requested appearance changes. Restore the vacated background naturally. Do not duplicate the object.'] : []),
    'Coordinates are [top, left, bottom, right], integers normalized from 0 to 1000 independently along the original image height and width. Object edits:',
    JSON.stringify(edits),
  ].join('\n');
}

export function boxRadius(width: number, height: number) {
  // Start near a quarter of the short side, then ease smoothly into the 20px cap.
  const t = Math.min(1, Math.min(width, height) / 160);
  return 20 * t * (2 - t);
}

export const placement = (b: Box, width: number, height: number) => ({
  borderRadius: boxRadius((b.x_max-b.x_min)*width/1000, (b.y_max-b.y_min)*height/1000),
  left: b.x_min/10+'%', top: b.y_min/10+'%',
  width: (b.x_max-b.x_min)/10+'%', height: (b.y_max-b.y_min)/10+'%' });
