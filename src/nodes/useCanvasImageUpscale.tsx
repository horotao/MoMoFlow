import { useCallback, useEffect, useLayoutEffect, useState, type RefObject } from 'react';
import { flushSync } from 'react-dom';
import { useReactFlow, useStoreApi, type ReactFlowInstance } from '@xyflow/react';
import { ImageUpscaleToolbar } from '../components/image-prompt-node/ImageUpscaleToolbar';
import { selectedImageResult } from './annotationGraph';
import { canvasImageSize } from './canvasImageGeometry';
import { createUpscaleNode, placeImageOutput } from './imageQuickActions';
import type { UpscaleResolution } from './imageUpscale';
import { isCanvasImageNode, isNodeLocked, type AppNode, type FileAsset } from './types';
import { useCanUpscale, useVisibleCanvasImage } from './visibleCanvasImage';
import type { PreviewTask } from './taskQueue';
import type { WorkflowExecution } from './workflowExecution';

const openEvent = 'canvas-image-upscale';
export function openImageUpscale(id: string) {
  window.dispatchEvent(new CustomEvent(openEvent, { detail: id }));
}

function sourceImage(flow: ReactFlowInstance<AppNode>, id: string) {
  const node = flow.getNode(id);
  if (!node || !isCanvasImageNode(node) || isNodeLocked(node) || (node.parentId && isNodeLocked(flow.getNode(node.parentId)))) return;
  return selectedImageResult(node);
}

// Keep the current zoom and only pan if the new preview would be obscured.
function revealOutput(flow: ReactFlowInstance<AppNode>, canvas: HTMLElement, x: number, width: number) {
  const viewport = flow.getViewport();
  const bounds = canvas.getBoundingClientRect();
  const inspector = canvas.querySelector('.image-inspector')?.getBoundingClientRect();
  const right = (inspector?.left ?? bounds.right) - bounds.left - 24;
  const left = x * viewport.zoom + viewport.x;
  const shift = Math.min(left - 80, left + width * viewport.zoom - right);
  if (shift > 0) void flow.setViewport({ ...viewport, x: viewport.x - shift }, {
    duration: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 220, interpolate: 'linear',
  });
}

export function useCanvasImageUpscale(execution: RefObject<WorkflowExecution | undefined>, reportError: (id: string, error: unknown, source: 'model') => void) {
  const flow = useReactFlow<AppNode>();
  const canvas = useStoreApi();
  const [panel, setPanel] = useState<{ id: string; asset: FileAsset; retry?: PreviewTask }>();
  const close = useCallback(() => setPanel(undefined), []);
  const visible = useVisibleCanvasImage(panel?.id ?? null);
  const available = useCanUpscale(panel?.id ?? null);
  useLayoutEffect(() => {
    if (panel && (!available || visible?.id !== panel.asset.id || visible.url !== panel.asset.url)) setPanel(undefined);
  }, [panel, visible, available]);

  const open = useCallback((id: string, retry?: PreviewTask) => {
    const asset = sourceImage(flow, id);
    if (asset) setPanel({ id, asset, retry });
  }, [flow]);
  useEffect(() => {
    const listener = (event: Event) => open((event as CustomEvent<string>).detail);
    window.addEventListener(openEvent, listener);
    return () => window.removeEventListener(openEvent, listener);
  }, [open]);
  const retry = useCallback((task: PreviewTask) => {
    if (task.upscale) open(task.upscale.sourceNodeId, task);
  }, [open]);

  function start(imageSize: UpscaleResolution, dimensions: { width: number; height: number }) {
    if (!panel || !available || !execution.current) return;
    const { id, asset, retry } = panel;
    const selected = sourceImage(flow, id);
    if (selected?.id !== asset.id || selected.url !== asset.url) return;

    const previous = retry && flow.getNode(retry.nodeId);
    const reuse = previous && isCanvasImageNode(previous) && !isNodeLocked(previous) && !previous.data.imageSource
      && (!previous.parentId || !isNodeLocked(flow.getNode(previous.parentId)))
      && !previous.data.results?.length && !previous.data.composer.prompt && retry.upscale?.imageSize === imageSize
      && flow.getEdges().some(edge => edge.source === id && edge.target === previous.id && edge.targetHandle === 'image-0');
    const size = canvasImageSize('auto', dimensions);
    const position = reuse ? flow.getNodesBounds([previous.id]) : placeImageOutput(flow.getNodesBounds([id]),
      flow.getNodes().filter(node => !node.hidden && node.type !== 'canvas-group').map(node => flow.getNodesBounds([node.id])), size);
    const node = reuse ? previous : createUpscaleNode(position, dimensions, imageSize);
    const target = node.id;
    // Publish the node and its input together before any image read or upload.
    flushSync(() => {
      setPanel(undefined);
      if (!reuse) {
        flow.setNodes(nodes => [...nodes.map(item => item.selected ? { ...item, selected: false } : item), node]);
        flow.setEdges(edges => [...edges, { id: crypto.randomUUID(), source: id, target, sourceHandle: 'result', targetHandle: 'image-0' }]);
      }
    });
    const root = canvas.getState().domNode;
    root?.focus({ preventScroll: true });
    try {
      void execution.current.run([target], 1, undefined, {
        upscale: { sourceNodeId: id, sourceId: asset.id, url: asset.url, imageSize, ...dimensions },
        retry: reuse ? { taskId: retry.id } : undefined,
      });
      if (root && !reuse) revealOutput(flow, root, position.x, size.width);
    } catch (error) { reportError(target, error, 'model'); }
  }

  return {
    retry,
    toolbar: panel && <ImageUpscaleToolbar key={panel.id} nodeId={panel.id} asset={panel.asset} initialSize={panel.retry?.upscale?.imageSize}
      onClose={close} onStart={start} />,
  };
}
