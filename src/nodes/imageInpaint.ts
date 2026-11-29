import { assetResources } from './assetResources';
import { readExecutionAsset } from './executionAssets';
import { outpaintGeometry, type Margins } from './imageOutpaintGeometry';
import { defaultSunburstSettings } from './sunburst';
import type { FileAsset, ImageInpaintInput } from './types';

export const defaultInpaintBrushSize = 50;
export const inpaintSettings = { ...defaultSunburstSettings, provider: 'openai', variant: 'Sunburst', resolution: '1K' } as const;

export type InpaintBrushMode = 'paint' | 'erase';

export interface InpaintStroke {
  path: string;
  diameter: number;
  mode: InpaintBrushMode;
}

function drawInpaintSelection(context: CanvasRenderingContext2D, strokes: readonly InpaintStroke[], view: { width: number; height: number }) {
  context.save();
  context.scale(context.canvas.width / view.width, context.canvas.height / view.height);
  context.lineCap = context.lineJoin = 'round';
  for (const { path, diameter, mode } of strokes) {
    context.globalCompositeOperation = mode === 'erase' ? 'destination-out' : 'source-over';
    context.lineWidth = diameter;
    context.stroke(new Path2D(path));
  }
  context.restore();
}

export function hasInpaintSelection(strokes: readonly InpaintStroke[], view: { width: number; height: number }) {
  const last = strokes[strokes.length - 1];
  if (!last) return false;
  if (last.mode === 'paint') return true;
  const scale = Math.min(1, 1024 / Math.max(view.width, view.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(view.width * scale));
  canvas.height = Math.max(1, Math.round(view.height * scale));
  const context = canvas.getContext('2d');
  if (!context) return false;
  drawInpaintSelection(context, strokes, view);
  const pixels = context.getImageData(0, 0, canvas.width, canvas.height).data;
  // Subpixel edges left by erasing over the same path do not form a selection.
  for (let index = 3; index < pixels.length; index += 4) {
    if (pixels[index] >= 128) return true;
  }
  return false;
}

function encodePng(canvas: HTMLCanvasElement) {
  return new Promise<Blob>((resolve, reject) => canvas.toBlob(blob => {
    if (blob) resolve(blob);
    else reject(new Error('无法导出重绘所需的 PNG。'));
  }, 'image/png'));
}

export type MaskedEdit = { mode: 'inpaint'; strokes: readonly InpaintStroke[] } | { mode: 'outpaint'; margins: Margins };

export async function prepareMaskedEditInput(source: FileAsset, edit: MaskedEdit,
  view: { width: number; height: number }, signal: AbortSignal): Promise<ImageInpaintInput> {
  const frame = edit.mode === 'outpaint' ? outpaintGeometry(view, edit.margins) : undefined;
  const { blob } = await readExecutionAsset(source.url, signal);
  const original = new Image();
  const objectUrl = URL.createObjectURL(blob);
  const canvas = document.createElement('canvas');
  try {
    original.src = objectUrl;
    await original.decode();
    signal.throwIfAborted();
    const width = frame?.width ?? original.naturalWidth;
    const height = frame?.height ?? original.naturalHeight;
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('无法准备局部重绘图片。');
    let image = blob;
    if (frame) {
      const rect = frame.original;
      context.drawImage(original, rect.x, rect.y, rect.width, rect.height);
      image = await encodePng(canvas);
      context.clearRect(0, 0, width, height);
      // Protect the whole original rectangle, including transparent source pixels.
      context.fillRect(rect.x, rect.y, rect.width, rect.height);
    } else if (edit.mode === 'inpaint') {
      if (blob.type !== 'image/png') {
        context.drawImage(original, 0, 0);
        image = await encodePng(canvas);
      }
      context.clearRect(0, 0, width, height);
      drawInpaintSelection(context, edit.strokes, view);
      // The API edits transparent pixels, so fill the inverse of the selection.
      context.globalCompositeOperation = 'source-out';
      context.fillRect(0, 0, width, height);
    }
    const mask = await encodePng(canvas);
    signal.throwIfAborted();
    if (image.size > 32 * 1024 * 1024 || mask.size > 32 * 1024 * 1024 || image.size + mask.size > 46 * 1024 * 1024) {
      throw new Error('原图与蒙版超出图片大小限制，请缩小原图后重试。');
    }
    const name = source.name.replace(/\.[^.]+$/, '');
    const asset = (file: Blob, name: string): FileAsset => ({
      id: crypto.randomUUID(), name, kind: 'image', url: assetResources.create(file),
      width, height, size: file.size, mimeType: 'image/png',
    });
    return {
      ...(edit.mode === 'outpaint' && { mode: edit.mode }),
      image: blob === image && source.url.startsWith('blob:')
        ? { ...source, crop: undefined, width, height, mimeType: 'image/png' }
        : asset(image, `${name}.png`),
      mask: asset(mask, `${name}-mask.png`),
    };
  } finally {
    URL.revokeObjectURL(objectUrl);
    canvas.width = canvas.height = 0;
  }
}
