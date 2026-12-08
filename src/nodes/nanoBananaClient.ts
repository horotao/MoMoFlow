import { apiCredentialHeaders } from '../components/apiSettings.ts';
import { requestApimartImage } from './apimartClient.ts';
import { uploadApimartImages } from './apimartUpload.ts';
import { downloadApimartResult, encodeRasterImage } from './apimartResult.ts';
import { assetResources } from './assetResources.ts';
import { readImage } from './imageGenerationClient.ts';
import { nanoBananaInputFormats, nanoBananaMaxImageBytes, nanoBananaMaxImages, nanoBananaMaxInputBytes, nanoBananaProModel, validateNanoBananaModel, validateNanoBananaSettings, type NanoBananaRequest } from './nanoBanana.ts';
import type { FileAsset } from './types';

export async function requestNanoBanana(input: NanoBananaRequest, signal: AbortSignal): Promise<FileAsset[]> {
  const credentialHeaders = apiCredentialHeaders('apimart');
  const model = validateNanoBananaModel(input.model);
  const settings = validateNanoBananaSettings(input, model);
  signal.throwIfAborted();
  if (!input.prompt.trim() || input.prompt.length > 32000) throw new Error('请连接非空提示词，最多 32000 个字符。');
  if (input.images.length > nanoBananaMaxImages) throw new Error(`最多支持 ${nanoBananaMaxImages} 张参考图片。`);
  const blobs: Blob[] = [];
  let total = 0;
  for (const url of input.images) {
    const blob = await readImage(url, signal, false, nanoBananaInputFormats);
    total += blob.size;
    if (!blob.size || blob.size > nanoBananaMaxImageBytes) throw new Error('单张参考图片必须非空且不能超过 20 MiB。');
    if (total > nanoBananaMaxInputBytes) throw new Error('参考图片总大小不能超过 46 MiB。');
    blobs.push(blob);
  }
  const images = await uploadApimartImages(blobs, credentialHeaders, signal);
  const filename = model === nanoBananaProModel ? 'Nano-Banana-Pro' : 'Nano-Banana-2.1';
  return requestApimartImage('/api/nano-banana', { ...settings, ...(input.model ? { model } : {}), prompt: input.prompt, images }, credentialHeaders, signal, async result => {
    const source = await downloadApimartResult(result, undefined, signal);
    const { blob, width, height } = await encodeRasterImage(source, settings.outputFormat, signal);
    signal.throwIfAborted();
    return [{
      taskCredits: result.taskCredits, id: crypto.randomUUID(), name: `${filename}-${Date.now()}.${settings.outputFormat}`,
      kind: 'image', url: assetResources.create(blob), size: blob.size, width, height,
    }];
  });
}
