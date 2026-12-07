import { resultColumnGap, resultRowGap } from './geometry.ts';
import type { Edge, Rect } from '@xyflow/react';
import { isCanvasImageNode, type AppNode, type FileAsset } from '../../types.ts';

// Persisted handle IDs predate the shared action UI. Keep them for saved graphs.
// Only this dedicated wire identifies an updatable result. It never feeds a model input.
export const resultHandles = { sourceHandle: 'blur-result', targetHandle: 'blur-origin' };
export const textResultHandles = { sourceHandle: 'split-result', targetHandle: 'split-origin' };
export function isTextResultWire(edge: Pick<Edge, 'sourceHandle' | 'targetHandle'>) {
  return edge.sourceHandle === textResultHandles.sourceHandle && edge.targetHandle === textResultHandles.targetHandle;
}
export function isActionResultWire(edge: Pick<Edge, 'sourceHandle' | 'targetHandle'>) {
  return isTextResultWire(edge) || (edge.sourceHandle === resultHandles.sourceHandle && edge.targetHandle === resultHandles.targetHandle);
}

// Older canvases may have several snapshots. Keep the earlier ones intact.
export function connectedResult(source: string, edges: Edge[], getNode: (id: string) => AppNode | undefined) {
  for (let i = edges.length - 1; i >= 0; i--) {
    const edge = edges[i];
    if (edge.source !== source || !isActionResultWire(edge)) continue;
    const node = getNode(edge.target);
    if (node && isCanvasImageNode(node) && node.data.imageSource === 'imported') return edge;
  }
}

export function appendResult(nodes: AppNode[], target: string, asset: FileAsset) {
  return nodes.map((node) => {
    if (
      node.id !== target ||
      !isCanvasImageNode(node) ||
      node.data.imageSource !== 'imported' ||
      node.data.locked
    )
      return node;
    return {
      ...node,
      data: { ...node.data, results: [...(node.data.results ?? []), asset], activeResultId: asset.id },
    };
  });
}

const topOffset = 16;
export function resultBounds(
  source: Rect,
  size: Pick<Rect, 'width' | 'height'>,
  occupied: (rect: Rect) => boolean
) {
  const rect = { ...size, x: source.x + source.width + resultColumnGap, y: source.y + topOffset };
  while (occupied(rect)) rect.y += size.height + resultRowGap;
  return rect;
}
