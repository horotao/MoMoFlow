import { useStore, useStoreApi, type Edge } from '@xyflow/react';
import { useLayoutEffect, useRef, useState, type Dispatch, type ReactNode, type SetStateAction } from 'react';
import { isCanvasGroup, type AppNode } from '../nodes/types';
import { selectWires, WireEndpointsContext, wiresInSelection, type WireEndpoints } from './wireSelection';

export function WireSelectionProvider({ nodes, setEdges, children }: {
  nodes: AppNode[];
  setEdges: Dispatch<SetStateAction<Edge[]>>;
  children: ReactNode;
}) {
  const [wires] = useState<WireEndpoints>(() => new Map());
  const store = useStoreApi();
  const rect = useStore(state => state.userSelectionActive && state.edges.length ? state.userSelectionRect : null);
  const selectingWires = useRef(false);
  useLayoutEffect(() => {
    if (!rect) { selectingWires.current = false; return; }
    if (nodes.some(node => node.selected && !isCanvasGroup(node))) {
      // Return control to React Flow as soon as the box reaches a node.
      // An isolated node won't emit any edge changes to clear earlier hits.
      if (selectingWires.current) {
        const ids = new Set(nodes.filter(node => node.selected).map(node => node.id));
        setEdges(edges => selectWires(edges, edge => ids.has(edge.source) || ids.has(edge.target)));
        selectingWires.current = false;
      }
      return;
    }
    const ids = wiresInSelection(wires, rect, store.getState().transform);
    if (ids.size || selectingWires.current) setEdges(edges => selectWires(edges, edge => ids.has(edge.id)));
    selectingWires.current = ids.size > 0;
  }, [nodes, rect, setEdges, store, wires]);
  return <WireEndpointsContext.Provider value={wires}>{children}</WireEndpointsContext.Provider>;
}
