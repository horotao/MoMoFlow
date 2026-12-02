import { useState, type ReactNode } from 'react';
import { ImagePromptNode, type ImagePromptNodeProps } from '../components/image-prompt-node/ImagePromptNode';
import { ImagePromptToolbar } from '../components/image-prompt-node/ImagePromptToolbar';
import { ImageAssetPreview } from '../components/image-prompt-node/ImageAssetPreview';
import { useNodeCommand, requestNodeCommand } from './nodeCommands';
import { canvasImageSize } from './canvasImageGeometry';
import { downloadAsset } from './fileMedia';
import { useCanvasImageCrop } from './useCanvasImageCrop';
import { useCanvasImageDraw } from './useCanvasImageDraw';
import { useCanvasMaskedImageEdit } from './useCanvasMaskedImageEdit';
import { useCanvasImageRemoveBackground } from './useCanvasImageRemoveBackground';
import type { FileAsset } from './types';

export type CanvasImageChrome = Pick<ImagePromptNodeProps, 'title' | 'onTitleChange' | 'selected' | 'locked' | 'onSelectedChange' | 'outputConnected'> & {
  output: ReactNode;
  replacing: boolean;
  showToolbar: boolean;
  toolbarHidden: boolean;
};

export function ImportedCanvasImage({ id, asset, chrome }: { id: string; asset?: FileAsset; chrome: CanvasImageChrome }) {
  const [error, setError] = useState('');
  const [previewOpen, setPreviewOpen] = useState(false);
  const { output, showToolbar, toolbarHidden, replacing, ...frame } = chrome;
  const crop = useCanvasImageCrop(id, asset, Boolean(frame.locked) || replacing);
  const draw = useCanvasImageDraw(id, asset, Boolean(frame.locked) || replacing || crop.active);
  const maskedEdit = useCanvasMaskedImageEdit(id, asset, Boolean(frame.locked) || replacing || crop.active || draw.active);
  const removeBackground = useCanvasImageRemoveBackground(id, asset, Boolean(frame.locked) || replacing || crop.active || draw.active || maskedEdit.active);
  const openOutpaint = removeBackground.active ? undefined : maskedEdit.openOutpaint;
  useNodeCommand(id, 'outpaint', () => openOutpaint?.());

  return <div className="canvas-image-mount" style={maskedEdit.size ?? draw.size ?? crop.size ?? canvasImageSize('auto', asset)}>
    <ImagePromptNode {...frame} assetKind="image" className="canvas-imported-image" editModeLabel={maskedEdit.label ?? draw.label ?? (removeBackground.active ? '移除背景中' : undefined)}
      result={asset && <img src={asset.url} alt={asset.name} />}
      resultOverlay={removeBackground.overlay}
      onPreviewImage={asset ? () => setPreviewOpen(true) : undefined}
      handles={{ image: null, output }}
      toolbar={showToolbar ? <ImagePromptToolbar className="nodrag nopan" {...(maskedEdit.inpainting ? maskedEdit.controls : {})} hidden={toolbarHidden} locked={frame.locked}
        onCrop={crop.open} cropActive={crop.active} cropDisabled={!asset || replacing}
        onDraw={draw.open} drawActive={draw.active}
        onRemoveBackground={removeBackground.start} removeBackgroundActive={removeBackground.active}
        onOutpaint={openOutpaint} outpaintActive={maskedEdit.outpainting}
        onInpaint={maskedEdit.openInpaint} inpaintActive={maskedEdit.inpainting} inpaintOnly={maskedEdit.inpainting}
        replaceDisabled={replacing} onReplaceImage={() => requestNodeCommand(id, 'replace')} downloadDisabled={!asset}
        onPreviewImage={asset ? () => setPreviewOpen(true) : undefined}
        onDownload={() => { if (asset) void downloadAsset(asset).catch(() => setError('图片下载失败。')); }} /> : null}
    />
    {crop.editor}{crop.error}{draw.editor}{draw.error}{maskedEdit.editor}{maskedEdit.error}{removeBackground.error}
    {previewOpen && asset && <ImageAssetPreview asset={asset} onClose={() => setPreviewOpen(false)} />}
    {error && <button type="button" className="nodrag" role="alert" onClick={() => setError('')}>{error}</button>}
  </div>;
}
