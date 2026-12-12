import { useReactFlow } from '@xyflow/react';
import { createExtractedCanvasImage, type ExtractedCanvasImageOptions } from './importCanvasImage';
import type { AppNode, FileAsset } from './types';

interface HistoryOptions {
  sourceData?: ExtractedCanvasImageOptions['sourceData'];
  prompt?: string;
  dimensions?: (asset: FileAsset) => ExtractedCanvasImageOptions['dimensions'];
  variantId?: (asset: FileAsset) => string;
  disableDrag?: boolean;
}

// Both image node types use ImagePromptHistory. Only generation tasks need
// temporary thumbnail IDs and dimensions discovered after an image loads.
export function useCanvasImageHistory(results: FileAsset[], active: FileAsset | undefined, options: HistoryOptions = {}) {
  const { setNodes, screenToFlowPosition } = useReactFlow<AppNode>();
  const variants = results.map(asset => {
    const { width, height } = options.dimensions?.(asset) ?? asset;
    return {
      id: options.variantId?.(asset) ?? asset.id,
      techniqueBatchId: asset.techniqueBatchId,
      thumbnail: <img src={asset.url} alt="" draggable={false} />,
      dragPreview: { url: asset.url, name: asset.name, width, height },
    };
  });

  function dragOut(index: number, point: { x: number; y: number }) {
    const asset = results[index];
    if (!asset) return;
    const extracted = createExtractedCanvasImage(asset, screenToFlowPosition(point), {
      dimensions: options.dimensions?.(asset),
      sourceData: options.sourceData,
      prompt: options.prompt,
    });
    setNodes(nodes => [...nodes.map(node => node.selected ? { ...node, selected: false } : node), extracted]);
  }

  return {
    variants,
    activeVariant: active ? Math.max(0, results.indexOf(active)) : 0,
    onVariantDragOut: options.disableDrag ? undefined : dragOut,
  };
}
