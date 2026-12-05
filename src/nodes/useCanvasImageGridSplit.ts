import { useLayoutEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { useReactFlow } from '@xyflow/react';
import { selectedImageResult } from './annotationGraph';
import { assetResources } from './assetResources';
import { batchSlots } from './batch';
import { anchorCanvasImage, canvasImageSize } from './canvasImageGeometry';
import { splitImageAsset, type ImageGridMode, type ImageGridSize } from './imageGridSplit';
import { createImportedCanvasImage } from './importCanvasImage';
import { isCanvasImageNode, isNodeLocked, type AppNode, type CanvasBatch, type FileAsset } from './types';

const outputGap = 64;

export function useCanvasImageGridSplit(id: string, asset: FileAsset | undefined, disabled: boolean, setError: (error: string) => void) {
  const { getNode, getNodesBounds, setNodes } = useReactFlow<AppNode>();
  const [busy, setBusy] = useState(false);
  const operation = useRef<AbortController>();
  const assetId = asset?.id;
  const assetUrl = asset?.url;

  useLayoutEffect(() => () => { operation.current?.abort(); }, [id, assetId, assetUrl, disabled]);

  function sourceStillMatches() {
    const node = getNode(id);
    if (!node || !isCanvasImageNode(node) || isNodeLocked(node) || (node.parentId && isNodeLocked(getNode(node.parentId)))) {
      return false;
    }
    const current = selectedImageResult(node);
    return current?.id === assetId && current?.url === assetUrl;
  }

  async function split(size: ImageGridSize, mode: ImageGridMode) {
    if (!asset || disabled || operation.current || !sourceStillMatches()) return;
    if (mode === 'batch' && size.rows * size.columns > batchSlots.length) return;
    const controller = new AbortController();
    operation.current = controller;
    setBusy(true);
    setError('');
    let slices: FileAsset[] = [];
    let committed = false;
    try {
      slices = await splitImageAsset(asset, size, controller.signal);
      if (controller.signal.aborted || !sourceStillMatches()) return;
      const bounds = getNodesBounds([id]);
      const x = bounds.x + bounds.width + outputGap;
      const y = bounds.y;
      let output: AppNode[];
      if (mode === 'batch') {
        output = [anchorCanvasImage<CanvasBatch>({
          id: crypto.randomUUID(), type: 'batch', selected: true, position: { x, y },
          data: {
            label: `${asset.name.replace(/\.[^.]+$/, '')} ${size.rows} × ${size.columns}`,
            uploads: slices.map(slice => ({ id: slice.id, asset: slice })),
          },
        })];
      } else {
        const sizes = slices.map(slice => canvasImageSize('auto', slice));
        const columnWidth = Math.max(...sizes.map(item => item.width)) + outputGap;
        const rowHeight = Math.max(...sizes.map(item => item.height)) + outputGap;
        output = slices.map((slice, index) => createImportedCanvasImage(slice, {
          x: x + index % size.columns * columnWidth,
          y: y + Math.floor(index / size.columns) * rowHeight,
        }));
      }
      flushSync(() => setNodes(nodes => [
        ...nodes.map(node => node.selected ? { ...node, selected: false } : node),
        ...output,
      ]));
      committed = true;
    } catch (error) {
      if (!controller.signal.aborted) {
        setError(error instanceof Error ? error.message : '图片切分失败，请检查图片后重试。');
      }
    } finally {
      if (!committed) assetResources.discard(slices.map(slice => slice.url));
      operation.current = undefined;
      if (!controller.signal.aborted || getNode(id)) setBusy(false);
    }
  }

  return { busy, onSplit: !asset || disabled || busy ? undefined : split };
}
