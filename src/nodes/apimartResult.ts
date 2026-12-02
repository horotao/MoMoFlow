export function apimartResultUrl(value: unknown): string {
  if (typeof value !== 'string') throw new Error('APIMart 未返回有效结果 URL。');
  let url: URL;
  try { url = new URL(value); } catch { throw new Error('APIMart 未返回有效结果 URL。'); }
  const host = url.hostname.toLowerCase().replace(/\.$/, '');
  if (url.protocol !== 'https:' || url.username || url.password || !host.includes('.')
    || /^[\d.]+$/.test(host) || host.includes(':') || host.endsWith('.localhost') || host.endsWith('.local')) {
    throw new Error('APIMart 结果必须为公开 HTTPS 图片地址。');
  }
  return url.href;
}

// Download directly from the CDN, without the user's provider credentials.
// Keep the original bytes as a Blob so existing asset persistence still works.
export async function downloadApimartResult(result: { imageUrl?: unknown; format?: unknown }, format: string | undefined, signal: AbortSignal,
  { maxMiB = 32, timeoutMs = 60000 } = {}): Promise<Blob> {
  signal.throwIfAborted();
  if (format && result.format !== format) throw new Error('APIMart 返回的图片格式与请求不符。');
  const url = apimartResultUrl(result.imageUrl);
  const downloadSignal = AbortSignal.any([signal, AbortSignal.timeout(timeoutMs)]);
  let response: Response;
  try {
    response = await fetch(url, { signal: downloadSignal, credentials: 'omit', referrerPolicy: 'no-referrer', redirect: 'error', mode: 'cors' });
  } catch {
    signal.throwIfAborted();
    throw new Error('无法下载 APIMart 结果，可能是网络、链接过期或 CDN 跨域限制；不会重新生成。');
  }
  const reader = response.body?.getReader();
  try {
    if (!response.ok) throw new Error(`APIMart 图片下载失败（HTTP ${response.status}）；不会重新生成。`);
    const rawMime = response.headers.get('content-type')?.split(';')[0].trim().toLowerCase();
    const mime = rawMime === 'image/jpg' ? 'image/jpeg' : rawMime;
    const allowed = format === 'svg' ? ['image/svg+xml']
      : format === 'gif' ? ['image/gif']
      : ['image/png', 'image/jpeg', 'image/webp'];
    if (!mime || !allowed.includes(mime)) throw new Error('APIMart 返回的图片格式与请求不符。');
    if (!reader) throw new Error('APIMart 返回空图片。');
    const limit = maxMiB * 1024 * 1024;
    if (Number(response.headers.get('content-length')) > limit) throw new Error(`APIMart 返回图片超过 ${maxMiB} MiB。`);
    const chunks: Uint8Array<ArrayBuffer>[] = [];
    let size = 0;
    for (;;) {
      downloadSignal.throwIfAborted();
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > limit) throw new Error(`APIMart 返回图片超过 ${maxMiB} MiB。`);
      chunks.push(new Uint8Array(value));
    }
    downloadSignal.throwIfAborted();
    if (!size) throw new Error('APIMart 返回空图片。');
    return new Blob(chunks, { type: mime });
  } finally { await reader?.cancel().catch(() => {}); reader?.releaseLock(); }
}

export async function encodeRasterImage(blob: Blob, format: 'png' | 'jpeg' | 'webp', signal: AbortSignal) {
  signal.throwIfAborted();
  const bitmap = await createImageBitmap(blob);
  let canvas: HTMLCanvasElement | undefined;
  try {
    signal.throwIfAborted();
    const dimensions = { width: bitmap.width, height: bitmap.height };
    const mimeType = `image/${format}`;
    // Preserve original bytes when the provider already returned the chosen format.
    if (blob.type === mimeType) return { blob, ...dimensions };
    canvas = document.createElement('canvas');
    canvas.width = bitmap.width; canvas.height = bitmap.height;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('无法转换图片格式。');
    if (format === 'jpeg') {
      context.fillStyle = '#ffffff'; context.fillRect(0, 0, canvas.width, canvas.height);
    }
    context.drawImage(bitmap, 0, 0);
    const encoded = await new Promise<Blob>((resolve, reject) => canvas!.toBlob(value => value ? resolve(value) : reject(new Error('无法转换图片格式。')), mimeType, .95));
    signal.throwIfAborted();
    if (encoded.type !== mimeType) throw new Error('浏览器不支持所选图片格式。');
    return { blob: encoded, ...dimensions };
  } finally {
    bitmap.close();
    if (canvas) { canvas.width = 0; canvas.height = 0; }
  }
}

export function apimartInputUrl(value: unknown): string {
  try {
    if (typeof value !== 'string' || value.length > 8192) throw new Error();
    return apimartResultUrl(value);
  } catch { throw new Error('APIMart 参考图片必须为公开 HTTPS URL。'); }
}
