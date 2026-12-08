import { apiCredentialHeaders } from '../components/apiSettings.ts';
import { requestApimartImage } from './apimartClient.ts';
import { downloadApimartResult } from './apimartResult.ts';
import { uploadApimartImages } from './apimartUpload.ts';
import { assetResources } from './assetResources.ts';
import { readImage } from './imageGenerationClient.ts';
import { validateMidjourneyRequest, type MidjourneyRequest } from './midjourney.ts';
import type { FileAsset } from './types';

export async function requestMidjourney(input: MidjourneyRequest, signal: AbortSignal): Promise<FileAsset[]> {
  const request = validateMidjourneyRequest(input);
  const headers = apiCredentialHeaders('apimart');
  const blobs = [];
  for (const source of request.images) blobs.push(await readImage(source, signal, false));
  const images = await uploadApimartImages(blobs, headers, signal);
  return requestApimartImage('/api/apimart/midjourney', { ...request, images }, headers, signal, async result => {
    const urls = result.imageUrls;
    if (!Array.isArray(urls) || !urls.length) throw new Error('APIMart 返回了无效的 Midjourney 图片列表。');
    const assets: FileAsset[] = [];
    try {
      for (const [index, imageUrl] of urls.entries()) {
        const blob = await downloadApimartResult({ imageUrl }, undefined, signal);
        const bitmap = await createImageBitmap(blob);
        const { width, height } = bitmap;
        bitmap.close();
        signal.throwIfAborted();
        const createdAt = Date.now();
        assets.push({ taskCredits: result.taskCredits, id: crypto.randomUUID(), name: `Midjourney-${index + 1}-${createdAt}.${blob.type.slice(6)}`, kind: 'image',
          url: assetResources.create(blob), size: blob.size, mimeType: blob.type, width, height, createdAt });
      }
      return assets;
    } catch (error) {
      assetResources.discard(assets.map(asset => asset.url));
      throw error;
    }
  }, { midjourney: true, interval: 5000 });
}
