import {
  getViewportForBounds,
  ReactFlow,
  ReactFlowProvider,
  useNodesInitialized,
  useReactFlow,
  useStore,
} from '@xyflow/react';
import { useLayoutEffect, useMemo, useRef, type ReactNode, type RefObject } from 'react';
import { nodeTypes } from '../../nodes';
import { edgeTypes } from '../../edges';
import type { TechniqueData } from '../../nodes/technique';
import { canvasMinZoom, canvasMaxZoom } from '../CanvasNavigation';

function FitEditor() {
  const ready = useNodesInitialized();
  const flow = useReactFlow();
  const canvas = useStore((state) => state.domNode);
  const fitted = useRef(false);
  useLayoutEffect(() => {
    if (!ready || !canvas || !flow.viewportInitialized || fitted.current) return;
    const panel = canvas.querySelector<HTMLElement>('.tb-panel');
    const width = canvas.clientWidth - (panel?.offsetWidth ?? 0);
    if (width <= 0) return;
    const bounds = flow.getNodesBounds(flow.getNodes().filter((node) => !node.hidden));
    fitted.current = true;
    void flow.setViewport(getViewportForBounds(bounds, width, canvas.clientHeight, canvasMinZoom, 1, 0.16));
  }, [flow, canvas, ready]);
  return null;
}

// Use a separate flow store so the builder can measure and target packaged nodes
// without putting them in project history, autosave, or the user's viewport.
export function TechniqueEditCanvas({
  graph,
  canvas,
  children,
}: {
  graph: TechniqueData['graph'];
  canvas: RefObject<HTMLElement>;
  children: ReactNode;
}) {
  const nodes = useMemo(
    () =>
      graph.nodes.map((node) => ({
        ...node,
        className: 'canvas-image-node',
        draggable: false,
        connectable: false,
        selectable: false,
      })),
    [graph.nodes]
  );
  useLayoutEffect(() => {
    const main = canvas.current;
    if (!main || main.inert) return;
    main.inert = true;
    return () => {
      main.inert = false;
      main.focus({ preventScroll: true });
    };
  }, [canvas]);

  return (
    <div className="tb-edit-canvas">
      <ReactFlowProvider>
        <ReactFlow
          id="technique-edit"
          className="canvas-selection"
          data-building
          colorMode="dark"
          defaultNodes={nodes}
          defaultEdges={graph.edges}
          nodeTypes={nodeTypes}
          edgeTypes={edgeTypes}
          minZoom={canvasMinZoom}
          maxZoom={canvasMaxZoom}
          deleteKeyCode={null}
          nodesDraggable={false}
          nodesConnectable={false}
          elementsSelectable={false}
          zoomOnDoubleClick={false}
          onPaneContextMenu={(event) => event.preventDefault()}
          proOptions={{ hideAttribution: true }}
        >
          <FitEditor />
          {children}
        </ReactFlow>
      </ReactFlowProvider>
    </div>
  );
}
