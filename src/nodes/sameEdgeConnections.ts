import type { Edge } from '@xyflow/react';

// Input/reference rendering depends on connections, not edge selection or style.
// Preserve order, IDs and both handle IDs (including intermediate router edges).
export function sameEdgeConnections(previous: Edge[], next: Edge[]) {
  return previous === next || previous.length === next.length && previous.every((edge, index) => {
    const other = next[index];
    return edge.id === other.id && edge.source === other.source && edge.target === other.target
      && edge.sourceHandle === other.sourceHandle && edge.targetHandle === other.targetHandle;
  });
}
