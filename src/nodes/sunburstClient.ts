import { elementEditImages } from './elementEditImages.ts';
import { notifyApimartGenerationCompleted } from './apimartGeneration.ts';
import { uploadApimartImages, readImageApiResponse } from './apimartUpload.ts';
import { downloadApimartResult, encodeRasterImage } from './apimartResult.ts';
import { uploadOpenAIImages } from './openaiImageUpload.ts';
import { apiCredentialHeaders } from '../components/apiSettings.ts';
import { ModelRequestCancelled, modelTimeoutCode, modelRequestError } from './modelRequestError.ts';
import { readImage, dataUrl } from './imageGenerationClient.ts';
import { assetResources } from './assetResources.ts';
import type { FileAsset } from './types';
import { isApimartStandard, apimartExtMarkupError, validateSunburstSettings, validateSunburstImageInputs, validateSunburstMarkup, validateSunburstProvider, type SunburstRequest } from './sunburst.ts';
import { renderSunburstMarkup } from './sunburstMarkup.ts';
import { validateVectorSvg } from './vectorSvg.ts';


function waitForApimartPoll(signal: AbortSignal): Promise<void> {
  signal.throwIfAborted();
  return new Promise((resolve, reject) => {
    const abort = () => { clearTimeout(timer); reject(signal.reason); };
    const timer = setTimeout(() => { signal.removeEventListener('abort', abort); resolve(); }, 4000);
    signal.addEventListener('abort', abort, { once: true });
  });
}

export async function requestSunburst(input: SunburstRequest, signal: AbortSignal): Promise<FileAsset> {
  const provider = validateSunburstProvider(input.provider);
  const apimart = provider === 'apimart';
  const credentialHeaders = apiCredentialHeaders(provider);
  const openAIKey = apimart ? undefined : credentialHeaders['X-MoMoFlow-Api-Key'];
  const openAIBaseUrl = credentialHeaders['X-MoMoFlow-Base-Url'];
  const { maskMode, markupMarks, elementEdits, ...request } = input;
  if (markupMarks?.length) {
    if (apimart && !isApimartStandard(input.channelModel)) throw new Error(apimartExtMarkupError);
    validateSunburstMarkup(input.outputFormat, input.images.length > 0, Boolean(input.mask));
  }
  validateSunburstImageInputs(input.outputFormat, input.images.length > 0, Boolean(input.mask), provider, input.channelModel);
  validateSunburstSettings(input);
  if (!input.prompt.trim() || input.prompt.length > 32000) throw new Error('请连接非空 Prompt，最多 32000 个字符。');
  if (input.images.length > 16) throw new Error('最多支持 16 张参考图片。');
  if (!apimart && input.images.length && !openAIKey && typeof location !== 'undefined'
    && !['localhost', '127.0.0.1', '[::1]'].includes(location.hostname)) {
    throw new Error('请先在「更多 → API 设置」保存 OpenAI 官方 Key，再上传参考图片。');
  }
  const blobs: Blob[] = []; let total = 0;
  for (const url of input.images) {
    const blob = await readImage(url, signal, false, apimart && (isApimartStandard(input.channelModel) || (input.resolution ?? '1K') === '1K') ? ['image/png', 'image/jpeg', 'image/webp', 'image/gif'] : undefined); total += blob.size;
    if (apimart && blob.size > 20 * 1024 * 1024) throw new Error('APIMart 单张参考图片不能超过 20 MiB。');
    if (total > 46 * 1024 * 1024) throw new Error('输入图片总大小不能超过 46 MiB。');
    blobs.push(blob);
  }
  if (elementEdits) {
    if (!blobs.length) throw new Error('元素编辑缺少原图。');
    const [source, ...rest] = blobs;
    blobs.splice(0, blobs.length, ...await elementEditImages(source, elementEdits, signal), ...rest);
    total = blobs.reduce((sum, blob) => sum + blob.size, 0);
    signal.throwIfAborted();
  }
  const markup = markupMarks?.length ? await renderSunburstMarkup(blobs[0], markupMarks, signal) : undefined;
  let mask = input.mask ? await readImage(input.mask, signal, true) : undefined;
  if (total + (mask?.size ?? 0) + (markup?.size ?? 0) > 46 * 1024 * 1024) throw new Error('输入图片总大小不能超过 46 MiB。');
  if (mask) {
    if (!blobs.length) throw new Error('使用 Mask 时必须连接 Image。');
    const first = await createImageBitmap(blobs[0]);
    try {
      const bitmap = await createImageBitmap(mask);
      try {
        if (bitmap.width !== first.width || bitmap.height !== first.height) throw new Error('Mask 尺寸必须与第一张 Image 一致。');
        const canvas = document.createElement('canvas'); canvas.width = bitmap.width; canvas.height = bitmap.height;
        const context = canvas.getContext('2d'); if (!context) throw new Error('无法验证 Mask。');
        context.drawImage(bitmap, 0, 0);
        const imageData = context.getImageData(0, 0, bitmap.width, bitmap.height);
        const pixels = imageData.data;
        let transparent = false;
        for (let index = 3; index < pixels.length; index += 4) { if (pixels[index] < 255) { transparent = true; break; } }
        if (!transparent && maskMode === 'luminance') {
          // Match Painter's white = edit convention without changing the Invert asset.
          for (let index = 0; index < pixels.length; index += 4) {
            const alpha = 255 - Math.round(.299 * pixels[index] + .587 * pixels[index + 1] + .114 * pixels[index + 2]);
            pixels[index] = pixels[index + 1] = pixels[index + 2] = 0;
            pixels[index + 3] = alpha;
            if (alpha < 255) transparent = true;
          }
          if (transparent) {
            context.putImageData(imageData, 0, 0);
            mask = await new Promise<Blob>((resolve, reject) => canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('无法导出 Mask。')), 'image/png'));
            signal.throwIfAborted();
            if (mask.size > 32 * 1024 * 1024) throw new Error('单张图片不能超过 32 MiB。');
            if (total + mask.size > 46 * 1024 * 1024) throw new Error('输入图片总大小不能超过 46 MiB。');
          }
        }
        if (maskMode === 'outpaint' && request.background === 'auto') {
          // The mask protects the original rectangle, including its transparent pixels.
          context.globalCompositeOperation = 'copy';
          context.drawImage(first, 0, 0);
          const frame = context.getImageData(0, 0, first.width, first.height).data;
          let opaque = true;
          for (let alpha = 3; alpha < frame.length; alpha += 4) {
            if (pixels[alpha] && frame[alpha] < 255) { opaque = false; break; }
          }
          if (opaque) request.background = 'opaque';
        }
        if (!transparent) throw new Error('Mask 需要透明区域，透明部分表示要编辑的区域。');
      } finally { bitmap.close(); }
    } finally { first.close(); }
  }
  signal.throwIfAborted();
  const overlay = mask ?? markup;
  const attachments = [...blobs, ...(overlay ? [overlay] : [])];
  const uploaded = apimart ? await uploadApimartImages(attachments, credentialHeaders, signal)
    : openAIKey && openAIBaseUrl && attachments.length ? await uploadOpenAIImages(attachments, openAIBaseUrl, openAIKey, signal) : undefined;
  const overlayInput = overlay ? uploaded ? uploaded[blobs.length] : await dataUrl(overlay) : undefined;
  signal.throwIfAborted();
  let response = await fetch(apimart ? '/api/apimart/images' : '/api/sunburst', {
    method: 'POST', headers: { 'Content-Type': 'application/json', ...(!apimart ? { Accept: 'image/*' } : {}), ...credentialHeaders }, signal,
    body: JSON.stringify({ ...request, images: uploaded ? uploaded.slice(0, blobs.length) : await Promise.all(blobs.map(dataUrl)), ...(overlayInput ? { [mask ? 'mask' : 'markup']: overlayInput } : {}) }),
  });
  const mime = response.headers.get('content-type')?.split(';')[0].trim().toLowerCase();
  const binaryFormat = !apimart && response.ok && mime?.startsWith('image/') ? (mime === 'image/svg+xml' ? 'svg' : mime.slice(6)) : undefined;
  let result = binaryFormat ? { format: binaryFormat } : await readImageApiResponse(response);
  let apimartTaskId: string | undefined;
  if (apimart && response.ok) {
    const taskId: unknown = result.taskId;
    if (typeof taskId !== 'string' || !/^[a-zA-Z0-9_-]{1,200}$/.test(taskId)) throw new Error('APIMart 未返回有效任务编号，请检查请求记录。');
    apimartTaskId = taskId;
    // Keep polling the submitted task even when a status request times out.
    // Only the initial request can create a billable generation.
    for (;;) {
      await waitForApimartPoll(signal);
      response = await fetch('/api/apimart/task', {
        method: 'POST', headers: { 'Content-Type': 'application/json', ...credentialHeaders }, signal,
        body: JSON.stringify({ taskId, outputFormat: input.outputFormat }),
      });
      result = await response.json().catch(() => { throw new Error(`无法读取 APIMart 任务 ${taskId}，请检查请求记录。`); });
      if (!response.ok && result.code === modelTimeoutCode) continue;
      if (!response.ok) { result.error = `${result.error || 'APIMart 查询失败。'}\n任务编号：${taskId}`; break; }
      if (result.status === 'cancelled') throw new ModelRequestCancelled(`APIMart 任务已取消。\n任务编号：${taskId}`);
      if (result.status === 'completed') {
        notifyApimartGenerationCompleted();
        break;
      }
      if (!['submitted', 'pending', 'processing'].includes(result.status)) throw new Error(`APIMart 任务状态无效，任务编号：${taskId}`);
    }
  }
  if (!response.ok) throw modelRequestError(result.error || '图片生成失败。', response.status, result.code);
  let blob: Blob;
  try {
    if (apimart) blob = await downloadApimartResult(result, input.outputFormat, signal);
    else if (binaryFormat) {
      if (!['png', 'jpeg', 'webp', 'svg'].includes(binaryFormat)) throw new Error('OpenAI 返回了不支持的图片格式。');
      const bytes = Number(response.headers.get('x-momoflow-image-bytes'));
      if (!Number.isSafeInteger(bytes) || bytes < 1 || bytes > 48 * 1024 * 1024) throw new Error('OpenAI 图片大小无效。');
      try { blob = await response.blob(); }
      catch {
        signal.throwIfAborted();
        throw new Error('OpenAI 图片回传中断；已提交请求可能计费，请先检查用量再手动重试。');
      }
      if (blob.size !== bytes) throw new Error('OpenAI 图片回传不完整，请先检查用量再手动重试。');
    }
    else {
      if (typeof result.image !== 'string' || !/^data:image\/(png|jpeg|webp|gif|svg\+xml);base64,/.test(result.image)) throw new Error('未返回有效图片。');
      blob = await (await fetch(result.image, { signal })).blob();
    }
    const svg = blob.type === 'image/svg+xml';
    if ((input.outputFormat === 'svg') !== svg || (result.format === 'svg') !== svg) throw new Error('返回格式与请求不符，未取得 SVG 矢量结果。');
    let dimensions: { width: number; height: number };
    if (svg) dimensions = validateVectorSvg(new TextDecoder('utf-8', { fatal: true }).decode(await blob.arrayBuffer()));
    else if (apimart && (input.outputFormat === 'png' || input.outputFormat === 'jpeg' || input.outputFormat === 'webp')) {
      const encoded = await encodeRasterImage(blob, input.outputFormat, signal);
      blob = encoded.blob;
      dimensions = { width: encoded.width, height: encoded.height };
    } else {
      const bitmap = await createImageBitmap(blob);
      dimensions = { width: bitmap.width, height: bitmap.height }; bitmap.close();
    }
    signal.throwIfAborted();
    return { id: crypto.randomUUID(), name: `${input.variant ?? 'Sunburst'}-${Date.now()}.${result.format}`, kind: 'image', url: assetResources.create(blob), size: blob.size, ...(apimart && typeof result.taskCredits === 'number' ? { taskCredits: result.taskCredits } : {}), ...dimensions };
  } catch (error) {
    if (!apimartTaskId || signal.aborted) throw error;
    throw new Error(`${error instanceof Error ? error.message : 'APIMart 结果读取失败。'}\n任务编号：${apimartTaskId}`);
  }
}
