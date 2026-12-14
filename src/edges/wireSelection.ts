import type { Edge, Rect, Transform } from '@xyflow/react';
import { createContext } from 'react';
import { wireIntersectsBox, type Point } from './wireGeometry.ts';

export type WireEndpoints = Map<string, { start: Point; end: Point }>;
export const WireEndpointsContext = createContext<WireEndpoints | null>(null);

export function wiresInSelection(wires: WireEndpoints, rect: Rect, [x, y, zoom]: Transform) {
  // The visible path has a 3-unit stroke. Its wider invisible click target
  // would pick up neighbouring wires when dragging through a dense graph.
  const box = {
    left: (rect.x - x) / zoom - 1.5, top: (rect.y - y) / zoom - 1.5,
    right: (rect.x + rect.width - x) / zoom + 1.5, bottom: (rect.y + rect.height - y) / zoom + 1.5,
  };
  const ids = new Set<string>();
  for (const [id, { start, end }] of wires) {
    if (wireIntersectsBox(start, end, box)) ids.add(id);
  }
  return ids;
}

export function selectWires(edges: Edge[], matches: (edge: Edge) => boolean) {
  let next = edges;
  edges.forEach((edge, index) => {
    const selected = !edge.hidden && edge.selectable !== false && matches(edge);
    if (Boolean(edge.selected) === selected) return;
    if (next === edges) next = edges.slice();
    next[index] = { ...edge, selected };
  });
  return next;
}
