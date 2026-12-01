import type { XYPosition } from '@xyflow/react';
import { omit } from '../lib/omit.ts';
import { assetResources } from './assetResources.ts';
import { canvasImageSize, hasImageDimensions } from './canvasImageGeometry.ts';
import { measureAsset } from './fileMedia.ts';
import { savedImagePrompt } from './generationRecord.ts';
import { defaultSunburstSettings } from './sunburst.ts';
import { isMp4File } from './importCanvasVideo.ts';
import type { CanvasImage, FileAsset } from './types';

export function clipboardMediaFiles(clipboard: DataTransfer): File[] {
  const isSupported = (file: File) => isMp4File(file) || file.type.startsWith('image/')
    || ((!file.type || file.type === 'application/octet-stream')
      && /\.(avif|bmp|gif|ico|jpe?g|png|svg|webp)$/i.test(file.name));
  const files = Array.from(clipboard.files).filter(isSupported);
  if (files.length) return files;

  return Array.from(clipboard.items).flatMap(item => {
    const file = item.kind === 'file' ? item.getAsFile() : null;
    return file && isSupported(file) ? [file] : [];
  });
}

export async function readCanvasImage(file: File): Promise<FileAsset> {
  if (!file.size || (file.type && file.type !== 'application/octet-stream' && !file.type.startsWith('image/'))) {
    throw new Error(`无法导入「${file.name}」。请选择图片文件。`);
  }
  const url = assetResources.create(file);
  try {
    const asset = await measureAsset({ id: crypto.randomUUID(), kind: 'image', name: file.name,
      size: file.size, mimeType: file.type, createdAt: Date.now(), url });
    if (!hasImageDimensions(asset)) throw new Error(`无法读取「${file.name}」。`);
    return asset;
  } catch (error) {
    assetResources.discard([url]);
    throw error;
  }
}

export function createImportedCanvasImage(asset: FileAsset, position: XYPosition): CanvasImage {
  return {
    id: crypto.randomUUID(), type: 'sunburst', origin: [.5, 0], selected: true,
    position: { x: position.x + canvasImageSize('auto', asset).width / 2, y: position.y },
    data: {
      ...defaultSunburstSettings, label: asset.name || 'Image', imageSource: 'imported',
      imageInputs: 16, composer: { prompt: '', quantity: 1, ratio: 'auto' },
      results: [asset], activeResultId: asset.id,
    },
  };
}

export interface ExtractedCanvasImageOptions {
  dimensions?: { width?: number; height?: number };
  sourceData?: CanvasImage['data'];
  prompt?: string;
}

export function createExtractedCanvasImage(
  asset: FileAsset,
  center: XYPosition,
  options?: ExtractedCanvasImageOptions,
): CanvasImage {
  const id = crypto.randomUUID();
  const dimensions = options?.dimensions;
  const generation = asset.generation
    ? {
        ...asset.generation,
        outputSignature: asset.generation.outputSignature === asset.id ? id : asset.generation.outputSignature,
      }
    : undefined;
  const sized: FileAsset = {
    ...asset,
    id,
    ...(generation ? { generation } : {}),
    ...(!hasImageDimensions(asset) && dimensions && hasImageDimensions(dimensions)
      ? { width: dimensions.width, height: dimensions.height } : {}),
  };
  const { width, height } = canvasImageSize('auto', sized);
  const topLeft = { x: center.x - width / 2, y: center.y - height / 2 };

  const sourceData = options?.sourceData;
  const rawPrompt = savedImagePrompt(sized) ?? options?.prompt;
  const prompt = rawPrompt?.trim() ? rawPrompt : '';
  if (sourceData && sourceData.imageSource !== 'imported' && prompt) {
    const settings = omit(sourceData, ['locked', 'inpaint', 'annotations', 'colorTags', 'imageSource', 'results', 'activeResultId', 'composer']);
    return {
      id: crypto.randomUUID(),
      type: 'sunburst',
      origin: [.5, 0],
      selected: true,
      position: { x: topLeft.x + width / 2, y: topLeft.y },
      data: {
        ...settings,
        label: sourceData.label || sized.name || 'Image',
        composer: {
          ...sourceData.composer,
          prompt,
          quantity: 1,
          mentions: undefined,
          followReferenceRatio: undefined,
        },
        results: [sized],
        activeResultId: sized.id,
      },
    };
  }

  return createImportedCanvasImage(sized, topLeft);
}
