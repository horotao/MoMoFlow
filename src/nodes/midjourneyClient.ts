import { apiCredentialHeaders } from '../components/apiSettings.ts';
import { requestApimartImage } from './apimartClient.ts';
import { downloadApimartResult } from './apimartResult.ts';
import { uploadApimartImages } from './apimartUpload.ts';
import { assetResources } from './assetResources.ts';
import { readImage } from './imageGenerationClient.ts';
import { isMidjourneySource, validateMidjourneyRequest, type MidjourneyAction, type MidjourneyRequest, type MidjourneyVariation } from './midjourney.ts';
import type { FileAsset } from './types';

const endpoint = '/api/apimart/midjourney';

export async function requestMidjourney(input: MidjourneyRequest, signal: AbortSignal): Promise<FileAsset[]> {
  const request = validateMidjourneyRequest(input);
  const headers = apiCredentialHeaders('apimart');
  const blobs = [];
  for (const source of request.images) blobs.push(await readImage(source, signal, false));
  const images = await uploadApimartImages(blobs, headers, signal);
  return requestGrid({ ...request, images }, headers, signal);
}

export async function requestMidjourneyVariation(input: MidjourneyVariation, signal: AbortSignal) {
  if (!isMidjourneySource(input) || (input.strength !== 'high' && input.strength !== 'low')) throw new Error('无效的 Midjourney 变体请求。');
  const headers = apiCredentialHeaders('apimart');
  // High/low variation match buttons on a single image. Only ordinary U1–U4
  // selection uses the original grid index. Never download or publish that step.
  const selection = await requestApimartImage(endpoint, { action: 'upscale', taskId: input.taskId, index: input.index },
    headers, signal, async (result, taskId) => {
      if (!Array.isArray(result.imageUrls) || result.imageUrls.length !== 1) throw new Error('Midjourney 选图失败，未提交变体。');
      return { taskId, credits: result.taskCredits };
    }, { midjourney: true, interval: 3000 });
  return requestGrid({ action: `${input.strength}-variation`, taskId: selection.taskId, index: 1 }, headers, signal, selection.credits);
}

function requestGrid(input: MidjourneyRequest | MidjourneyAction, headers: Record<string, string>, signal: AbortSignal, selectionCredits = 0) {
  return requestApimartImage(endpoint, input, headers, signal, async (result, taskId) => {
    const urls = result.imageUrls;
    if (!Array.isArray(urls) || !urls.length) throw new Error('APIMart 返回了无效的 Midjourney 图片列表。');
    const taskCredits = result.taskCredits === undefined ? undefined : result.taskCredits + selectionCredits;
    const assets: FileAsset[] = [];
    try {
      for (const [index, imageUrl] of urls.entries()) {
        const blob = await downloadApimartResult({ imageUrl }, undefined, signal);
        const bitmap = await createImageBitmap(blob);
        const { width, height } = bitmap;
        bitmap.close();
        signal.throwIfAborted();
        const createdAt = Date.now();
        // Draft grids (24 images) do not support the same variation actions.
        const midjourney = urls.length <= 4 ? { taskId, index: index + 1 } : undefined;
        assets.push({ taskCredits, midjourney, id: crypto.randomUUID(), name: `Midjourney-${index + 1}-${createdAt}.${blob.type.slice(6)}`, kind: 'image',
          url: assetResources.create(blob), size: blob.size, mimeType: blob.type, width, height, createdAt });
      }
      return assets;
    } catch (error) {
      assetResources.discard(assets.map(asset => asset.url));
      throw error;
    }
  }, { midjourney: true, interval: 5000 });
}
