import { nanoBanana3ExtModel } from '../../nodes/nanoBanana.ts';
import { defaultSunburstSettings } from '../../nodes/sunburst.ts';
import type { SunburstNode } from '../../nodes/types';
import type { Box } from './detection';

export type Corner = 'nw' | 'ne' | 'sw' | 'se';
export type Edit = import('../../nodes/elementEditImages').ElementBoxEdit;
export type ElementQuickAction = import('../../nodes/elementEditImages').ElementBoxAction;
export const coords = (b: Box) => [b.y_min, b.x_min, b.y_max, b.x_max];
const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));

// Embedded browsers can omit modifier flags on every pointer event while the key is held.
export function createReferenceModifiers() {
  const held = new Set<string>();
  return {
    keyDown({ key }: Pick<KeyboardEvent, 'key'>) {
      if (key === 'Control' || key === 'Meta') held.add(key);
    },
    keyUp({ key }: Pick<KeyboardEvent, 'key'>) {
      held.delete(key);
    },
    reset() { held.clear(); },
    multiple(event: Pick<MouseEvent, 'ctrlKey' | 'metaKey'>, startedMultiple = false) {
      return startedMultiple || held.size > 0 || event.ctrlKey || event.metaKey;
    },
    controlClick(event: Pick<MouseEvent, 'ctrlKey'>) {
      return event.ctrlKey || held.has('Control');
    },
  };
}

export function selectBox(current: Box[], hit: Box, multiple: boolean): Box[] {
  if (!multiple) return current.length === 1 && current[0] === hit ? [] : [hit];
  return current.includes(hit) ? current.filter(box => box !== hit) : [...current, hit];
}

export function selectReferences(
  current: { queued: Map<Box, Box>; selected: Box[]; actions?: Map<Box, ElementQuickAction>; colors?: Map<Box, string> }, hit: Box, multiple: boolean,
) {
  const actions = new Map(current.actions ?? []);
  const colors = new Map(current.colors ?? []);
  // Restore hidden reference frames for Ctrl toggles, including after a click outside.
  const visible = new Set(current.selected);
  if (multiple) {
    for (const [source, target] of current.queued) {
      if (source === target && !actions.has(source) && !colors.has(source)) visible.add(source);
    }
  }
  const selected = selectBox([...visible], hit, multiple);
  const referenced = multiple ? selected : [hit];
  const queued = new Map(current.queued);
  // Switching references must not discard a committed move, quick action, or recolor.
  for (const [source, target] of queued) {
    if (source === target && !actions.has(source) && !colors.has(source) && !referenced.includes(source)) queued.delete(source);
  }
  for (const box of referenced) {
    if (!queued.has(box)) queued.set(box, box);
  }
  return { queued, selected, actions, colors };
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

export function elementEdits(
  references: ReadonlyMap<Box, Box>,
  actions?: ReadonlyMap<Box, ElementQuickAction>,
  colors?: ReadonlyMap<Box, string>,
): Edit[] {
  return Array.from(references, ([source, target]) => {
    const action = actions?.get(source);
    if (action) return { label: source.label, source: coords(source), action };
    const color = colors?.get(source);
    return {
      label: source.label, source: coords(source),
      ...(source === target ? {} : { target: coords(target) }),
      ...(color ? { color } : {}),
    };
  });
}

export function editPrompt(edits: Edit[]) {
  const moving = edits.some(edit => edit.target);
  const recoloring = edits.some(edit => edit.color);
  const removing = edits.some(edit => edit.action === 'remove');
  const extracting = edits.some(edit => edit.action === 'extract');
  return [
    'Edit Image 1 using the user instruction. Keep the canvas, viewpoint and aspect ratio fixed. Preserve unrelated details.',
    'Image 2 is a location guide only. Each pink SOURCE identifies an existing referenced object. Numbers correspond to the list order. Apply the requested changes to the referenced objects. Never render the guide markings or labels.',
    'For entries without a target or action, preserve position and size unless the user explicitly requests otherwise.',
    ...(moving ? ['For entries with a target, move and uniformly resize the same object into the matching green TARGET, applying any requested appearance changes. Restore the vacated background naturally. Do not duplicate the object.'] : []),
    ...(recoloring ? ['For entries with a color (hex code like #RRGGBB), recolor the marked object to match that exact hexadecimal color while preserving its original material, texture, folds, shading, highlights, and scene lighting.'] : []),
    ...(removing ? ['For entries with action "remove", completely remove the marked object along with its cast shadows and reflections, and seamlessly reconstruct the occluded background to match surrounding textures, lighting, and perspective.'] : []),
    ...(extracting ? ['For entries with action "extract", isolate and extract only the marked object(s) onto a completely transparent background with true alpha transparency (no checkerboard pattern, no solid color fill, no backdrop, and no cast shadows), preserving exact appearance, fine edges, and lighting.'] : []),
    'Coordinates are [top, left, bottom, right], integers normalized from 0 to 1000 independently along the original image height and width. Object edits:',
    JSON.stringify(edits),
  ].join('\n');
}

export function elementActionPrompt(action: ElementQuickAction, edits: Edit[]) {
  if (action === 'remove') {
    return [
      'Edit Image 1 by completely removing the selected object(s). Keep the canvas, viewpoint and aspect ratio fixed. Preserve all unrelated details.',
      'Image 2 is a location guide only. Each pink SOURCE identifies an object to remove. Numbers correspond to the list order. Remove each marked object along with its cast shadows and reflections, and seamlessly reconstruct the occluded background to match surrounding textures, lighting, and perspective. Never render the guide markings or labels.',
      'Coordinates are [top, left, bottom, right], integers normalized from 0 to 1000 independently along the original image height and width. Objects to remove:',
      JSON.stringify(edits),
    ].join('\n');
  }
  return [
    'Extract only the selected object(s) from Image 1 onto a completely transparent background with true alpha transparency (no checkerboard pattern, no solid color fill, no backdrop, and no cast shadows).',
    'Image 2 is a location guide only. Each pink SOURCE identifies an object to keep and extract. Numbers correspond to the list order. Remove the entire background, all unselected objects, and enclosed background gaps cleanly. Preserve each extracted object\'s exact appearance, shape, pose, colors, textures, lighting, and crisp natural edges without redrawing or restyling. Never render the guide markings or labels.',
    'Coordinates are [top, left, bottom, right], integers normalized from 0 to 1000 independently along the original image height and width. Objects to extract:',
    JSON.stringify(edits),
  ].join('\n');
}

export function buildElementEditNodeData(
  assetName: string,
  edits: Edit[],
  instruction: string,
): SunburstNode['data'] {
  const allExtract = edits.length > 0 && edits.every(edit => edit.action === 'extract');
  const allRemove = edits.length > 0 && edits.every(edit => edit.action === 'remove');
  const allRecolor = edits.length > 0 && edits.every(edit => Boolean(edit.color) && !edit.target && !edit.action);
  const hasExtract = edits.some(edit => edit.action === 'extract');
  const suffix = allExtract ? '提取' : allRemove ? '移除' : allRecolor ? '改色' : '改图';
  const basePrompt = allExtract
    ? elementActionPrompt('extract', edits)
    : allRemove
      ? elementActionPrompt('remove', edits)
      : edits.length ? editPrompt(edits) : 'Edit the original photograph according to the user request.';
  const prompt = [basePrompt, instruction && 'Additional user instruction: ' + instruction].filter(Boolean).join('\n');
  const nanoBanana3Settings: Record<string, string> = hasExtract
    ? { channel: nanoBanana3ExtModel, background: 'transparent' }
    : { channel: nanoBanana3ExtModel };
  return {
    ...defaultSunburstSettings,
    imageInputs: 16,
    provider: 'apimart',
    variant: 'Sunburst',
    elementEdits: edits,
    label: `${assetName} · ${suffix}`,
    composer: {
      prompt,
      quantity: 1,
      ratio: 'auto',
      selection: { modelIds: ['nano-banana-3'], autoSelect: false, multiple: false },
      modelSettings: { 'nano-banana-3': nanoBanana3Settings },
    },
  };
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
