import { surface } from '../shared/surface.ts';
import { filtered, type loadSource } from './render.ts';
import type { Settings } from './settings';

type Source = Awaited<ReturnType<typeof loadSource>>;
const liveLimits: Partial<Record<Settings['blurType'], number>> = { bilateral: 176, bokeh: 256 };
const refineAfterMs = 90;
const releaseAfterMs = 1500;

function liveSource(source: Source, type: Settings['blurType']) {
  const { width, height } = source.ctx.canvas;
  const ratio = (liveLimits[type] ?? Infinity) / Math.max(width, height);
  if (ratio >= 1) return source;
  const ctx = surface(Math.max(1, Math.round(width * ratio)), Math.max(1, Math.round(height * ratio)));
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(source.ctx.canvas, 0, 0, ctx.canvas.width, ctx.canvas.height);
  return { ...source, ctx, scale: source.scale * ratio };
}

// One frame in flight, one replaceable request. Publish completed frames while
// dragging so continuous input cannot starve the preview or build a backlog.
export function createLivePreview(
  source: Source,
  show: (canvas: HTMLCanvasElement) => void,
  fail: () => void
) {
  let session: ReturnType<typeof open> | undefined;
  let refine: AbortController | undefined;
  let timer: number | undefined;

  function stopWorker() {
    session?.close();
    session = undefined;
  }

  function dispose() {
    window.clearTimeout(timer);
    refine?.abort();
    stopWorker();
  }

  function open(type: Settings['blurType']) {
    const live = liveSource(source, type);
    const { width, height } = live.ctx.canvas;
    const output = surface(width, height);
    const worker = new Worker(new URL('./filter.worker.ts', import.meta.url), { type: 'module' });
    let first = true;
    let busy = false;
    let queued: Settings | undefined;
    let release: number | undefined;

    function submit(settings: Settings) {
      if (busy) {
        queued = settings;
        return;
      }
      window.clearTimeout(release);
      busy = true;
      if (first) {
        first = false;
        const image = live.ctx.getImageData(0, 0, width, height);
        worker.postMessage({ image, scale: live.scale, settings, keepSource: true }, [image.data.buffer]);
      } else {
        worker.postMessage({ scale: live.scale, settings });
      }
    }

    worker.onmessage = ({ data }: MessageEvent<ImageData>) => {
      if (session?.worker !== worker) return;
      output.putImageData(data, 0, 0);
      show(output.canvas);
      busy = false;
      if (queued) {
        const next = queued;
        queued = undefined;
        submit(next);
      } else {
        release = window.setTimeout(stopWorker, releaseAfterMs);
      }
    };
    worker.onerror = () => {
      if (session?.worker !== worker) return;
      stopWorker();
      if (live === source) fail();
    };
    return {
      worker,
      type,
      submit,
      scaled: live !== source,
      close() {
        window.clearTimeout(release);
        worker.terminate();
      },
    };
  }

  function update(settings: Settings) {
    window.clearTimeout(timer);
    refine?.abort();
    if (!settings.radius || session?.type !== settings.blurType) stopWorker();
    if (!settings.radius) {
      show(source.ctx.canvas);
      return;
    }
    try {
      session ??= open(settings.blurType);
      session.submit(settings);
      if (!session.scaled) return;
    } catch {
      stopWorker();
      fail();
      return;
    }
    timer = window.setTimeout(() => {
      const abort = new AbortController();
      refine = abort;
      void filtered(source, settings, abort.signal).then(
        (result) => {
          if (abort.signal.aborted) return;
          stopWorker();
          show(result);
        },
        () => {
          if (!abort.signal.aborted) fail();
        }
      );
    }, refineAfterMs);
  }
  return { update, dispose };
}
