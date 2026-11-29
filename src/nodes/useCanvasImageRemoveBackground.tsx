import { useCallback, useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { useReactFlow } from '@xyflow/react';
import { BackgroundRemovalScan } from '../components/image-prompt-node/BackgroundRemovalScan';
import { createLibraryNode } from '../components/libraryCatalog';
import { sunburstPreset } from '../components/imageNodePresets';
import { selectedImageResult } from './annotationGraph';
import { assetResources } from './assetResources';
import { canvasImageBaseSize, canvasImageSize, hasImageDimensions } from './canvasImageGeometry';
import { measureAsset } from './fileMedia';
import { analyzeImageForBackgroundRemoval, buildRemoveBackgroundNodeData } from './imageRemoveBackground';
import { isCanvasImageNode, isNodeLocked, type AppNode, type FileAsset } from './types';

export function requestImageRemoveBackground(id: string) {
  window.dispatchEvent(new CustomEvent('canvas-remove-background-image', { detail: id }));
}

export function useCanvasImageRemoveBackground(id: string, asset?: FileAsset, disabled = false) {
  const flow = useReactFlow<AppNode>();
  const [phase, setPhase] = useState<'idle' | 'scanning' | 'finishing'>('idle');
  const [error, setError] = useState('');
  const scanCanvas = useRef<HTMLCanvasElement>(null);
  const operation = useRef<AbortController>();
  const activeAsset = useRef<{ id: string; url: string }>();

  useEffect(() => () => { operation.current?.abort(); }, []);

  useEffect(() => {
    const current = activeAsset.current;
    if (!current) return;
    if (disabled || asset?.id !== current.id || asset?.url !== current.url) {
      operation.current?.abort();
      operation.current = undefined;
      activeAsset.current = undefined;
      setPhase('idle');
    }
  }, [asset?.id, asset?.url, disabled]);

  const matches = useCallback((image: FileAsset) => {
    const node = flow.getNode(id);
    if (!node || !isCanvasImageNode(node) || isNodeLocked(node) || (node.parentId && isNodeLocked(flow.getNode(node.parentId)))) return false;
    const displayed = selectedImageResult(node);
    return displayed?.id === image.id && displayed.url === image.url;
  }, [flow, id]);

  const start = useCallback(async () => {
    if (!asset || disabled || operation.current) return;
    if (!matches(asset)) return;
    const controller = new AbortController();
    operation.current = controller;
    activeAsset.current = { id: asset.id, url: asset.url };
    const release = assetResources.retain([asset.url]);
    setPhase('scanning');
    setError('');
    try {
      const measured = hasImageDimensions(asset) ? asset : await measureAsset(asset);
      if (controller.signal.aborted || !matches(asset)) return;
      const prompt = await analyzeImageForBackgroundRemoval(asset.url, controller.signal);
      if (controller.signal.aborted || !matches(asset)) return;

      if (!document.hidden) {
        flushSync(() => setPhase('finishing'));
        const fade = scanCanvas.current?.getAnimations().find(animation =>
          animation instanceof CSSTransition && animation.transitionProperty === 'opacity');
        if (fade) {
          const finishWhenHidden = () => { if (document.hidden) fade.finish(); };
          document.addEventListener('visibilitychange', finishWhenHidden);
          try {
            // Removing the source also cancels its CSS transition.
            await fade.finished.catch(() => {});
            // Let the browser paint the clear source before adding the result.
            if (!document.hidden && !controller.signal.aborted) await new Promise(resolve => window.setTimeout(resolve, 0));
          } finally {
            document.removeEventListener('visibilitychange', finishWhenHidden);
          }
        }
        if (controller.signal.aborted || !matches(asset)) return;
      }

      const sourceNode = flow.getNode(id);
      if (!sourceNode || !isCanvasImageNode(sourceNode)) return;
      const sourceProvider = sourceNode.data.imageSource === 'imported' ? undefined : sourceNode.data.provider;
      const data = buildRemoveBackgroundNodeData(prompt, {
        dimensions: hasImageDimensions(measured) ? measured : undefined,
        sourceProvider,
        preset: sunburstPreset.newNodeData(),
      });
      const targetSize = canvasImageSize(data.composer.ratio, undefined, hasImageDimensions(measured) ? measured : undefined);

      const bounds = flow.getNodesBounds([id]);
      let x = bounds.x + bounds.width + 64;
      const y = bounds.y;
      const occupied = flow.getNodes().filter(node => !node.hidden && node.type !== 'canvas-group')
        .map(node => flow.getNodesBounds([node.id]));
      for (const other of occupied.sort((a, b) => a.x - b.x)) {
        if (y < other.y + other.height && y + targetSize.height > other.y && x < other.x + other.width + 32 && x + targetSize.width + 32 > other.x) {
          x = other.x + other.width + 64;
        }
      }
      const node = createLibraryNode('image', { x: x + (targetSize.width - canvasImageBaseSize) / 2, y });
      node.data = data;

      flushSync(() => {
        flow.setNodes(nodes => [...nodes.map(current => current.selected ? { ...current, selected: false } : current), node]);
        flow.setEdges(edges => [...edges, { id: crypto.randomUUID(), source: id, target: node.id, sourceHandle: 'result', targetHandle: 'image-0' }]);
      });
      window.dispatchEvent(new CustomEvent('describer-run', { detail: node.id }));
    } catch (cause) {
      if (!controller.signal.aborted) {
        setError(cause instanceof Error ? cause.message : '移除背景分析失败，请重试。');
      }
    } finally {
      release();
      if (operation.current === controller) {
        operation.current = undefined;
        activeAsset.current = undefined;
        setPhase('idle');
      }
    }
  }, [asset, disabled, flow, id, matches]);

  useEffect(() => {
    const onRequest = (event: Event) => {
      if ((event as CustomEvent).detail === id) void start();
    };
    window.addEventListener('canvas-remove-background-image', onRequest);
    return () => window.removeEventListener('canvas-remove-background-image', onRequest);
  }, [id, start]);

  return {
    start,
    active: phase !== 'idle',
    overlay: phase !== 'idle' && <BackgroundRemovalScan canvasRef={scanCanvas} finishing={phase === 'finishing'} />,
    error: error ? <div className="canvas-image-error nodrag nopan nowheel" role="alert" onPointerDown={event => event.stopPropagation()}>
      {error}
      <button type="button" aria-label="关闭提示" onClick={() => setError('')}>×</button>
    </div> : null,
  };
}
