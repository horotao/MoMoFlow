import { omit } from '../../lib/omit.ts';
import { isTechnique, type CanvasTechnique, type TechniqueData } from '../../nodes/technique.ts';
import type { AppNode } from '../../nodes/types.ts';
import type { XYPosition } from '@xyflow/react';

export const wire = (source: AppNode, target: AppNode, targetHandle: string, sourceHandle = 'result') => ({
  id: crypto.randomUUID(),
  source: source.id,
  target: target.id,
  sourceHandle,
  targetHandle,
});

// Persist the recipe and its example media, never an instance's history or lock.
export function techniqueTemplate(data: TechniqueData, fallbackId: string): CanvasTechnique {
  const id = data.techniqueId ?? fallbackId;
  const recipe = omit(data, ['runs', 'locked']);
  return {
    id,
    type: 'technique',
    position: { x: 0, y: 0 },
    origin: [0.5, 0],
    data: structuredClone({ ...recipe, techniqueId: id }),
  };
}

export function mergeTechniques(saved: CanvasTechnique[], canvas: AppNode[]) {
  const seen = new Set(saved.map((item) => item.id));
  const items = [...saved];
  for (const node of canvas) {
    if (!isTechnique(node)) continue;
    const id = node.data.techniqueId ?? node.id;
    if (seen.has(id)) continue;
    seen.add(id);
    items.push(techniqueTemplate(node.data, id));
  }
  return items;
}

export function insertTechnique(template: CanvasTechnique, position: XYPosition, dockZoom?: number): CanvasTechnique {
  // The Dock provides the viewport center. Leave room for the details panel.
  // The context menu provides the desired top-left corner of a 384px node.
  const anchor = dockZoom
    ? { x: position.x - 150 / dockZoom, y: position.y - Math.max(160, template.data.outputs.length * 44 - 2) / 2 }
    : { x: position.x + 192, y: position.y };
  return {
    ...structuredClone(template),
    id: crypto.randomUUID(),
    selected: true,
    position: anchor,
  };
}
