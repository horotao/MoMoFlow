import { assetBlob } from '../fileMedia.ts';
import type { FileAsset } from '../types';
import { beginStroke } from './mask.ts';
import type { Settings, Stroke } from './settings';

export function surface(width: number, height: number) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('无法创建图片画布');
  return ctx;
}

export async function loadSource(asset: FileAsset, signal: AbortSignal, limit = Infinity) {
  const url = URL.createObjectURL(await assetBlob(asset, signal));
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    signal.throwIfAborted();
    const scale = Math.min(1, limit / Math.max(image.naturalWidth, image.naturalHeight));
    const ctx = surface(
      Math.max(1, Math.round(image.naturalWidth * scale)),
      Math.max(1, Math.round(image.naturalHeight * scale))
    );
    ctx.drawImage(image, 0, 0, ctx.canvas.width, ctx.canvas.height);
    return { ctx, scale, originalWidth: image.naturalWidth };
  } finally {
    URL.revokeObjectURL(url);
  }
}

export async function filtered(
  source: Awaited<ReturnType<typeof loadSource>>,
  settings: Settings,
  signal: AbortSignal
) {
  signal.throwIfAborted();
  const { ctx, scale } = source;
  const { width, height } = ctx.canvas;
  const image = ctx.getImageData(0, 0, width, height);
  const worker = new Worker(new URL('./filter.worker.ts', import.meta.url), { type: 'module' });
  let stop: () => void;
  return new Promise<ImageData>((resolve, reject) => {
    stop = () => reject(signal.reason);
    signal.addEventListener('abort', stop, { once: true });
    worker.onmessage = (event) => resolve(event.data);
    worker.onerror = () => reject(new Error('模糊处理失败'));
    worker.postMessage({ image, scale, settings }, [image.data.buffer]);
  })
    .then((image) => {
      const output = surface(width, height);
      output.putImageData(image, 0, 0);
      return output.canvas;
    })
    .finally(() => {
      signal.removeEventListener('abort', stop);
      worker.terminate();
    });
}

export function createMask(width: number, height: number) {
  const ctx = surface(width, height);
  const start = (stroke: Stroke) => beginStroke(ctx, stroke);
  return {
    canvas: ctx.canvas,
    start,
    replay(strokes: Stroke[]) {
      ctx.clearRect(0, 0, width, height);
      for (const stroke of strokes) {
        const extend = start(stroke);
        stroke.points.forEach((point, i) => extend(point, stroke.points[i - 1]));
      }
    },
  };
}

// Draw mode places the masked effect over the original, including for translucent motion trails.
export function composite(
  dst: CanvasRenderingContext2D,
  original: HTMLCanvasElement,
  effect: HTMLCanvasElement,
  mask: HTMLCanvasElement | undefined,
  scratch: CanvasRenderingContext2D
) {
  dst.globalCompositeOperation = 'copy';
  dst.drawImage(mask ? original : effect, 0, 0, original.width, original.height);
  if (mask) {
    scratch.globalCompositeOperation = 'copy';
    scratch.drawImage(effect, 0, 0, original.width, original.height);
    scratch.globalCompositeOperation = 'destination-in';
    scratch.drawImage(mask, 0, 0);
    dst.globalCompositeOperation = 'source-over';
    dst.drawImage(scratch.canvas, 0, 0);
  }
  dst.globalCompositeOperation = 'source-over';
}

export async function renderResult(
  asset: FileAsset,
  settings: Settings,
  strokes: Stroke[],
  signal: AbortSignal
) {
  const source = await loadSource(asset, signal);
  const { width, height } = source.ctx.canvas;
  // An untouched mask and radius zero both produce the original pixels.
  // Avoid extra full-resolution canvases for these common no-op cases.
  const unchanged = !settings.radius || (settings.mode === 'draw' && !strokes.length);
  const effect = unchanged ? source.ctx.canvas : await filtered(source, settings, signal);
  let result = effect;
  if (!unchanged && settings.mode === 'draw') {
    const mask = createMask(width, height),
      output = surface(width, height);
    mask.replay(strokes);
    composite(output, source.ctx.canvas, effect, mask.canvas, surface(width, height));
    result = output.canvas;
  }
  signal.throwIfAborted();
  const blob = await new Promise<Blob>((resolve, reject) =>
    result.toBlob((value) => (value ? resolve(value) : reject(new Error('无法保存模糊结果'))), 'image/png')
  );
  return { blob, width, height };
}
