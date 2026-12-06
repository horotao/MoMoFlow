import { surface } from '../shared/surface.ts';
import './brush.css';
import { previewWidth, previewHeight } from '../shared/geometry';
import {
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent,
} from 'react';
import { CanvasHistoryContext } from '../../../components/useCanvasHistory';
import type { FileAsset } from '../../types';
import { composite, loadSource, createMask } from './render';
import { createLivePreview } from './livePreview';
import { defaults, visibleKeys, type Point, type Settings, type Stroke } from './settings';

type Source = Awaited<ReturnType<typeof loadSource>>;
type Gesture = { id: number; stroke: Stroke; extend: (to: Point, from?: Point) => void };
export function BlurPreview({
  asset,
  settings,
  strokes,
  active,
  commit,
  report,
}: {
  asset: FileAsset;
  settings: Settings;
  strokes: Stroke[];
  active: boolean;
  commit: (stroke: Stroke) => void;
  report: (error: string) => void;
}) {
  const history = useContext(CanvasHistoryContext);
  const canvas = useRef<HTMLCanvasElement>(null),
    cursor = useRef<HTMLSpanElement>(null);
  const rendered = useRef<{ mask: ReturnType<typeof createMask>; strokes: Stroke[] }>();
  const pending = useRef<Gesture>();
  const [source, setSource] = useState<Source>();
  const [effect, setEffect] = useState<{ canvas: HTMLCanvasElement }>();
  const buffers = useMemo(() => {
    if (!source) return;
    const { width, height } = source.ctx.canvas;
    return {
      output: surface(width, height),
      mask: createMask(width, height),
      scratch: surface(width, height),
    };
  }, [source]);
  // Filter only when effect parameters change. Painting and brush adjustments
  // reuse the cached image without restarting the filter.
  const signature = JSON.stringify(
    Object.fromEntries(
      visibleKeys(settings)
        .filter((key) => !['mode', 'brushSize', 'brushHardness', 'brushIntensity', 'erase'].includes(key))
        .map((key) => [key, settings[key]])
    )
  );
  useEffect(() => {
    const abort = new AbortController();
    report('');
    void loadSource(asset, abort.signal, 1024)
      .then(setSource)
      .catch(() => {
        if (!abort.signal.aborted) report('无法读取输入图片');
      });
    return () => abort.abort();
  }, [asset, report]);
  const preview = useMemo(
    () =>
      source &&
      createLivePreview(
        source,
        (canvas) => {
          setEffect({ canvas });
          report('');
        },
        () => report('无法生成模糊预览')
      ),
    [source, report]
  );
  useLayoutEffect(() => () => preview?.dispose(), [preview]);
  useLayoutEffect(() => {
    preview?.update({ ...defaults, ...JSON.parse(signature) });
  }, [preview, signature]);
  const draw = settings.mode === 'draw';
  const hasRadius = settings.radius > 0;
  const paint = useMemo(
    () => () => {
      const dst = canvas.current?.getContext('2d');
      if (!dst || !source || !buffers) return;
      const { width, height } = source.ctx.canvas;
      const small = dst.canvas.width !== width || dst.canvas.height !== height;
      composite(
        small ? buffers.output : dst,
        source.ctx.canvas,
        hasRadius && effect ? effect.canvas : source.ctx.canvas,
        draw && hasRadius && effect ? buffers.mask.canvas : undefined,
        buffers.scratch
      );
      // A full-size GPU canvas aliases fine details at card scale. Resample
      // before presentation, retaining full preview resolution while painting.
      if (small) {
        dst.globalCompositeOperation = 'copy';
        dst.imageSmoothingQuality = 'high';
        dst.drawImage(buffers.output.canvas, 0, 0, dst.canvas.width, dst.canvas.height);
      }
    },
    [buffers, draw, effect, hasRadius, source]
  );
  useLayoutEffect(() => {
    if (!buffers) return;

    const cached = rendered.current;
    if (
      pending.current ||
      cached?.mask !== buffers.mask ||
      cached.strokes.length !== strokes.length ||
      !strokes.every((stroke, i) => stroke === cached.strokes[i])
    )
      buffers.mask.replay(strokes);
    rendered.current = { mask: buffers.mask, strokes };
    pending.current = undefined;
  }, [buffers, strokes, active, draw]);
  useLayoutEffect(() => {
    if (cursor.current) cursor.current.hidden = true;
  }, [active, draw]);
  useLayoutEffect(paint, [paint, strokes, active]);
  const cancelStroke = useCallback(() => {
    if (!pending.current || !buffers) return;
    pending.current = undefined;
    buffers.mask.replay(strokes);
    paint();
  }, [buffers, strokes, paint]);
  useLayoutEffect(() => {
    if (!active) return;
    // Two touches can arrive before the first capture is established. In that
    // case transferring capture alone never fires lostpointercapture.
    function interrupt(event: globalThis.PointerEvent) {
      if (event.pointerType === 'touch' && event.pointerId !== pending.current?.id) cancelStroke();
    }
    window.addEventListener('pointerdown', interrupt, true);
    window.addEventListener('blur', cancelStroke);
    return () => {
      window.removeEventListener('pointerdown', interrupt, true);
      window.removeEventListener('blur', cancelStroke);
    };
  }, [active, cancelStroke]);
  if (!source || !buffers) return null;
  const { width, height } = source.ctx.canvas;
  const displayScale = active ? 1 : Math.min(1, (2 * previewWidth) / width, (2 * previewHeight) / height);
  const canPaint = active && draw;
  const radius = settings.brushSize / source.originalWidth;
  function point(e: PointerEvent<HTMLCanvasElement>): Point {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = (e.clientX - rect.left) / rect.width,
      y = (e.clientY - rect.top) / rect.height;
    const ring = cursor.current!;
    ring.hidden = !canPaint || x < 0 || y < 0 || x > 1 || y > 1;
    ring.style.left = x * 100 + '%';
    ring.style.top = y * 100 + '%';
    return [x, y];
  }
  function extend(e: PointerEvent<HTMLCanvasElement>) {
    const next = point(e),
      gesture = pending.current;
    if (!gesture || gesture.id !== e.pointerId || !buffers) return;
    const { stroke } = gesture;
    const last = stroke.points[stroke.points.length - 1];
    if (last && last[0] === next[0] && last[1] === next[1]) return;
    gesture.extend(next, last);
    stroke.points.push(next);
    paint();
  }
  return (
    <div
      className="action-art"
      style={{ aspectRatio: width + '/' + height, width: 'min(100%, ' + (width / height) * 100 + 'cqh)' }}
    >
      <canvas
        ref={canvas}
        width={Math.max(1, Math.round(width * displayScale))}
        height={Math.max(1, Math.round(height * displayScale))}
        aria-label="模糊预览"
        data-paint={canPaint}
        onPointerDown={(e) => {
          if (!canPaint || e.button !== 0 || pending.current) return;
          e.preventDefault();
          e.stopPropagation();
          e.currentTarget.setPointerCapture(e.pointerId);
          const stroke: Stroke = {
            points: [],
            radius,
            hardness: settings.brushHardness,
            intensity: settings.brushIntensity,
            erase: settings.erase,
          };
          pending.current = { id: e.pointerId, stroke, extend: buffers.mask.start(stroke) };
          extend(e);
        }}
        onPointerMove={extend}
        onPointerLeave={() => {
          if (cursor.current) cursor.current.hidden = true;
        }}
        onPointerUp={(e) => {
          if (pending.current?.id !== e.pointerId) return;
          extend(e);
          const stroke = pending.current.stroke;
          pending.current = undefined;
          rendered.current = { mask: buffers.mask, strokes: [...strokes, stroke] };
          history.endEditGroup();
          commit(stroke);
        }}
        onPointerCancel={cancelStroke}
        onLostPointerCapture={cancelStroke}
      />
      <span
        ref={cursor}
        className="blur-brush"
        data-action-cursor=""
        hidden
        style={{ width: radius * 200 + '%' }}
      />
    </div>
  );
}
