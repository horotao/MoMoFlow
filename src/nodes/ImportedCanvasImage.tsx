import { useState, type ReactNode } from 'react';
import { nodeNoticeId, useCanvasNotifications } from '../components/CanvasNotificationsContext';
import { ImagePromptNode, type ImagePromptNodeProps } from '../components/image-prompt-node/ImagePromptNode';
import { ImageAssetPreview } from '../components/image-prompt-node/ImageAssetPreview';
import { useNodeCommand, requestNodeCommand } from './nodeCommands';
import { canvasImageSize } from './canvasImageGeometry';
import { downloadAsset } from './fileMedia';
import { useCanvasImageCrop } from './useCanvasImageCrop';
import { useCanvasImageDraw } from './useCanvasImageDraw';
import { useCanvasImageGridSplit } from './useCanvasImageGridSplit';
import { openImageUpscale } from './useCanvasImageUpscale';
import { usePublishVisibleImage } from './visibleCanvasImage';
import { useCanvasImageQuickAction } from './useCanvasImageQuickAction';
import { useCanvasMaskedImageEdit } from './useCanvasMaskedImageEdit';
import { useCanvasImageRemoveBackground } from './useCanvasImageRemoveBackground';
import { useReactFlow } from '@xyflow/react';
import { useModelTaskStore } from '../components/useModelTasks';
import { syncImageReferenceRatios } from './imageReferenceRatio';
import { useCanvasImageHistory } from './useCanvasImageHistory';
import { isActiveTask } from './taskQueue';
import { isCanvasImageNode, type AppNode, type FileAsset } from './types';

export type CanvasImageChrome = Pick<ImagePromptNodeProps, 'title' | 'onTitleChange' | 'selected' | 'locked' | 'onSelectedChange' | 'outputConnected'> & {
  output: ReactNode;
  replacing: boolean;
  toolbarHidden: boolean;
};

export function ImportedCanvasImage({ id, asset, results = [], chrome }: { id: string; asset?: FileAsset; results?: FileAsset[]; chrome: CanvasImageChrome }) {
  const { setNodes, getEdges } = useReactFlow<AppNode>();
  const { show: showNotice, dismiss: dismissNotice } = useCanvasNotifications();
  const tasks = useModelTaskStore();
  const [previewOpen, setPreviewOpen] = useState(false);
  const { output, toolbarHidden, replacing, ...frame } = chrome;
  const crop = useCanvasImageCrop(id, asset, Boolean(frame.locked) || replacing);
  const draw = useCanvasImageDraw(id, asset, Boolean(frame.locked) || replacing || crop.active);
  const maskedEdit = useCanvasMaskedImageEdit(id, asset, Boolean(frame.locked) || replacing || crop.active || draw.active);
  const removeBackground = useCanvasImageRemoveBackground(id, asset, Boolean(frame.locked) || replacing || crop.active || draw.active || maskedEdit.active);
  const reportGridSplitError = (message: string) => {
    const key = `${id}:grid-split`;
    if (message) showNotice({ kind: 'node-notice', key, title: '图片切分失败', description: message });
    else dismissNotice(nodeNoticeId(key));
  };
  const gridSplit = useCanvasImageGridSplit(id, asset, Boolean(frame.locked) || replacing || crop.active || draw.active || maskedEdit.active || removeBackground.active, reportGridSplitError);
  const toolsDisabled = Boolean(frame.locked) || replacing || crop.active || draw.active || maskedEdit.active || removeBackground.active || gridSplit.busy;
  const addQuickAction = useCanvasImageQuickAction(id, !asset || toolsDisabled);
  const upscale = asset && !toolsDisabled ? () => openImageUpscale(id) : undefined;
  usePublishVisibleImage(id, asset, Boolean(upscale));
  const openOutpaint = removeBackground.active ? undefined : maskedEdit.openOutpaint;
  useNodeCommand(id, 'outpaint', () => openOutpaint?.());

  const editing = replacing || crop.active || draw.active || maskedEdit.active || removeBackground.active || gridSplit.busy;
  const history = useCanvasImageHistory(results.length > 1 ? results : [], asset, {
    disableDrag: editing || frame.locked,
  });

  function selectVersion(index: number) {
    const next = results[index];
    if (!next || next.id === asset?.id || editing || frame.locked) return;
    const edges = getEdges();
    const busy = new Set(tasks.getSnapshot().filter(isActiveTask).map(task => task.nodeId));
    setNodes(nodes => {
      const updated = nodes.map(node => node.id === id && isCanvasImageNode(node)
        ? { ...node, data: { ...node.data, activeResultId: next.id } } : node);
      return syncImageReferenceRatios(updated, edges, id, busy);
    });
  }

  return <div className="canvas-image-mount" style={maskedEdit.size ?? draw.size ?? crop.size ?? canvasImageSize('auto', asset)}>
    <ImagePromptNode {...frame} assetKind="image" className="canvas-imported-image" editModeLabel={maskedEdit.label ?? draw.label ?? (removeBackground.active ? '移除背景中' : gridSplit.busy ? '正在切分' : undefined)}
      result={asset && <img src={asset.url} alt={asset.name} />}
      editAsset={asset} resultOverlay={removeBackground.overlay}
      {...history} onVariantChange={selectVersion}
      onPreviewImage={asset ? () => setPreviewOpen(true) : undefined}
      handles={{ image: null, output }}
      canvasImageToolbar={{
        className: 'nodrag nopan', ...(maskedEdit.inpainting ? maskedEdit.controls : {}), hidden: toolbarHidden, locked: frame.locked,
        onCrop: crop.open, cropActive: crop.active, cropDisabled: !asset || replacing,
        onDraw: draw.open, drawActive: draw.active,
        onSplitGrid: gridSplit.onSplit, onUpscale: upscale,
        onAddAction: addQuickAction,
        onRemoveBackground: removeBackground.start, removeBackgroundActive: removeBackground.active,
        onOutpaint: openOutpaint, outpaintActive: maskedEdit.outpainting,
        onInpaint: maskedEdit.openInpaint, inpaintActive: maskedEdit.inpainting, inpaintOnly: maskedEdit.inpainting,
        replaceDisabled: replacing, onReplaceImage: () => requestNodeCommand(id, 'replace'), downloadDisabled: !asset,
        onPreviewImage: asset ? () => setPreviewOpen(true) : undefined,
        onDownload: () => {
          if (asset) {
            void downloadAsset(asset).catch(() =>
              showNotice({ kind: 'node-download', description: '图片下载失败，请重试。', isImage: true }),
            );
          }
        },
      }}
    />
    {crop.editor}{draw.editor}{maskedEdit.editor}
    {previewOpen && asset && <ImageAssetPreview asset={asset} assets={results} onClose={() => setPreviewOpen(false)} />}
  </div>;
}
