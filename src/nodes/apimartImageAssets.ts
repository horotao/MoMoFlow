import { downloadApimartResult } from './apimartResult.ts';
import { assetResources } from './assetResources.ts';
import type { FileAsset } from './types';

export async function downloadImageAssets(urls: unknown[], result: { taskCredits?: number; format?: unknown },
  signal: AbortSignal, filename: string, large: boolean, format?: string): Promise<FileAsset[]> {
  const assets: FileAsset[] = [];
  try {
    for (const [index, imageUrl] of urls.entries()) {
      const blob = await downloadApimartResult({ imageUrl, format: result.format }, format, signal, {
        maxMiB: large ? 320 : 128, timeoutMs: 180000,
      });
      const bitmap = await createImageBitmap(blob);
      const { width, height } = bitmap;
      bitmap.close();
      signal.throwIfAborted();
      const createdAt = Date.now();
      assets.push({ taskCredits: result.taskCredits, id: crypto.randomUUID(), name: `${filename}-${index + 1}-${createdAt}.${blob.type.slice(6)}`, kind: 'image',
        url: assetResources.create(blob), size: blob.size, mimeType: blob.type, width, height, createdAt });
    }
    return assets;
  } catch (error) {
    assetResources.discard(assets.map(asset => asset.url));
    throw error;
  }
}
