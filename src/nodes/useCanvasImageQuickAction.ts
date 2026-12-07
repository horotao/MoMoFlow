import { useCallback } from 'react';
import { flushSync } from 'react-dom';
import { useReactFlow } from '@xyflow/react';
import { buildQuickImageAction, type ImageActionNodeType } from './imageQuickActions';
import { isCanvasImageNode, isNodeLocked, type AppNode } from './types';

export function useCanvasImageQuickAction(id: string, disabled: boolean) {
  const flow = useReactFlow<AppNode>();

  const addAction = useCallback((type: ImageActionNodeType) => {
    if (disabled) return;
    const sourceNode = flow.getNode(id);
    if (!sourceNode || !isCanvasImageNode(sourceNode) || isNodeLocked(sourceNode) || (sourceNode.parentId && isNodeLocked(flow.getNode(sourceNode.parentId)))) {
      return;
    }
    const sourceBounds = flow.getNodesBounds([id]);
    const occupied = flow.getNodes()
      .filter(node => !node.hidden && node.type !== 'canvas-group')
      .map(node => flow.getNodesBounds([node.id]));
    const { node, edge } = buildQuickImageAction(id, type, sourceBounds, occupied);
    flushSync(() => {
      flow.setNodes(nodes => [
        ...nodes.map(current => current.selected ? { ...current, selected: false } : current),
        node,
      ]);
      flow.setEdges(edges => [...edges, edge]);
    });
  }, [disabled, flow, id]);

  return disabled ? undefined : addAction;
}
