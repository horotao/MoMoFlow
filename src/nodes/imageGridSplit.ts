import { assetResources } from './assetResources.ts';
import { assetBlob } from './fileMedia.ts';
import type { FileAsset } from './types';

export const imageGridLimit = 12;
export type ImageGridSize = { rows: number; columns: number };
export type ImageGridMode = 'nodes' | 'batch';

export async function splitImageAsset(asset: FileAsset, { rows, columns }: ImageGridSize, signal: AbortSignal) {
  const readError = () => new Error('无法读取图片，请检查图片后重试。');
  const blob = await assetBlob(asset, signal).catch(() => { throw readError(); });
  signal.throwIfAborted();
  const url = URL.createObjectURL(blob);
  const slices: FileAsset[] = [];
  try {
    const image = new Image();
    image.src = url;
    await image.decode().catch(() => { throw readError(); });
    const { naturalWidth, naturalHeight } = image;
    if (columns > naturalWidth || rows > naturalHeight) {
      throw new Error('网格行列数不能超过图片的像素尺寸。');
    }
    const canvas = document.createElement('canvas');
    const context = canvas.getContext('2d');
    if (!context) throw new Error('无法切分图片，请重试。');
    const name = asset.name.replace(/\.[^.]+$/, '') || '图片';
    const createdAt = Date.now();
    // Shared, rounded boundaries cover every source pixel, even for odd dimensions.
    for (let row = 0; row < rows; row++) {
      const y = Math.round(row * naturalHeight / rows);
      const height = Math.round((row + 1) * naturalHeight / rows) - y;
      for (let column = 0; column < columns; column++) {
        signal.throwIfAborted();
        const x = Math.round(column * naturalWidth / columns);
        const width = Math.round((column + 1) * naturalWidth / columns) - x;
        canvas.width = width;
        canvas.height = height;
        context.drawImage(image, x, y, width, height, 0, 0, width, height);
        const blob = await new Promise<Blob>((resolve, reject) => {
          canvas.toBlob(value => value ? resolve(value) : reject(new Error('无法保存图片切片。')), 'image/png');
        });
        slices.push({
          id: crypto.randomUUID(), name: `${name} ${column + 1}, ${row + 1}.png`, kind: 'image',
          url: assetResources.create(blob), width, height, size: blob.size, mimeType: blob.type, createdAt,
          maskMode: asset.maskMode,
        });
      }
    }
    signal.throwIfAborted();
    return slices;
  } catch (error) {
    assetResources.discard(slices.map(slice => slice.url));
    throw error;
  } finally {
    URL.revokeObjectURL(url);
  }
}
