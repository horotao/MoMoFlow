import { elementEditImages } from './elementEditImages.ts';
import { apiCredentialHeaders } from '../components/apiSettings.ts';
import { downloadImageAssets } from './apimartImageAssets.ts';
import { requestApimartImage } from './apimartClient.ts';
import { uploadApimartImages } from './apimartUpload.ts';
import { downloadApimartResult, encodeRasterImage } from './apimartResult.ts';
import { assetResources } from './assetResources.ts';
import { readImage } from './imageGenerationClient.ts';
import { upscaleProblem, type UpscaleResolution } from './imageUpscale.ts';
import { isNanoBanana3, nanoBanana3ExtModel, nanoBananaInputFormats, nanoBananaImageLimitMiB, nanoBananaMaxImages, nanoBananaMaxInputBytes, nanoBananaProModel, validateNanoBananaModel, validateNanoBananaSettings, type NanoBananaRequest } from './nanoBanana.ts';
import type { FileAsset } from './types';

export async function requestImageUpscale(url: string, imageSize: UpscaleResolution, signal: AbortSignal): Promise<FileAsset> {
  signal.throwIfAborted();
  const headers = apiCredentialHeaders('apimart');
  const blob = await readImage(url, signal, false, nanoBananaInputFormats);
  // Validate the actual bytes before uploading, even for old or remote assets.
  const bitmap = await createImageBitmap(blob);
  try {
    const problem = upscaleProblem({ width: bitmap.width, height: bitmap.height, size: blob.size }, imageSize);
    if (problem) throw new Error(problem);
  } finally { bitmap.close(); }
  const images = await uploadApimartImages([blob], headers, signal);
  const input = { model: nanoBanana3ExtModel, generationType: 'upscale', imageSize, outputFormat: 'png', images };
  return requestApimartImage('/api/nano-banana', input, headers, signal, async result => {
    const [asset] = await downloadImageAssets([result.imageUrl], result, signal, 'Nano-Banana-3-Upscale', imageSize === '8K');
    return asset;
  });
}

export async function requestNanoBanana(input: NanoBananaRequest, signal: AbortSignal): Promise<FileAsset[]> {
  const credentialHeaders = apiCredentialHeaders('apimart');
  const model = validateNanoBananaModel(input.model);
  const settings = validateNanoBananaSettings(input, model);
  signal.throwIfAborted();
  if (!input.prompt.trim() || input.prompt.length > 32000) throw new Error('请连接非空提示词，最多 32000 个字符。');
  if (input.elementEdits && !input.images.length) throw new Error('请连接需要编辑的原图。');
  if (input.images.length + (input.elementEdits?.length ? 1 : 0) > nanoBananaMaxImages) throw new Error(`最多支持 ${nanoBananaMaxImages} 张参考图片。`);
  const limitMiB = nanoBananaImageLimitMiB(model);
  const blobs: Blob[] = [];
  let total = 0;
  function addImage(blob: Blob) {
    total += blob.size;
    if (!blob.size || blob.size > limitMiB * 1024 * 1024) throw new Error(`单张参考图片必须非空且不能超过 ${limitMiB} MiB。`);
    if (total > nanoBananaMaxInputBytes) throw new Error('参考图片总大小不能超过 46 MiB。');
    blobs.push(blob);
  }
  for (const [index, url] of input.images.entries()) {
    const blob = await readImage(url, signal, false, nanoBananaInputFormats);
    if (index === 0 && input.elementEdits) {
      for (const image of await elementEditImages(blob, input.elementEdits, signal)) addImage(image);
    } else addImage(blob);
  }
  const images = await uploadApimartImages(blobs, credentialHeaders, signal);
  const filename = model === nanoBananaProModel ? 'Nano-Banana-Pro' : 'Nano-Banana-2.1';
  return requestApimartImage('/api/nano-banana', { ...settings, ...(input.model ? { model } : {}), prompt: input.prompt, images }, credentialHeaders, signal, async result => {
    if (isNanoBanana3(model)) {
      if (!Array.isArray(result.imageUrls) || !result.imageUrls.length) throw new Error('APIMart 未返回图片结果。');
      return downloadImageAssets(result.imageUrls, result, signal, 'Nano-Banana-3', settings.imageSize === '8K');
    }
    const source = await downloadApimartResult(result, undefined, signal);
    const { blob, width, height } = await encodeRasterImage(source, settings.outputFormat, signal);
    signal.throwIfAborted();
    return [{
      taskCredits: result.taskCredits, id: crypto.randomUUID(), name: `${filename}-${Date.now()}.${settings.outputFormat}`,
      kind: 'image', url: assetResources.create(blob), size: blob.size, width, height,
    }];
  }, { allImages: isNanoBanana3(model) });
}
