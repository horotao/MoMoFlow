import { Activity, ChartNoAxesColumn, Crosshair, Layers, X } from 'lucide-react';
import { useContext, useEffect, useLayoutEffect, useRef, useState, type PointerEvent } from 'react';
import { CanvasHistoryContext } from '../../../components/useCanvasHistory';
import type { FileAsset } from '../../types';
import { previewHeight, previewWidth } from '../shared/geometry';
import { readImage, drawGrade } from './render';
import { defaultScope, type Grade, type Scope } from './settings';
import { paintScope } from './scopes';
import './scope.css';

const modes = [
  ['histogram', 'RGB 直方图', ChartNoAxesColumn],
  ['waveform', '波形图', Activity],
  ['vectorscope', '矢量示波器', Crosshair],
  ['all', '全部示波器', Layers],
] as const;
const unit = (v: number) => Math.min(1, Math.max(0, v));
type Props = {
  asset: FileAsset;
  settings: Grade;
  scope?: Scope;
  locked: boolean;
  report: (message: string) => void;
  onScope: (scope: Scope) => void;
  hide: () => void;
};
export function GradePreview({
  asset,
  settings,
  scope = defaultScope,
  locked,
  report,
  onScope,
  hide,
}: Props) {
  const [image, setImage] = useState<HTMLImageElement>();
  const frame = useRef<HTMLCanvasElement>(null),
    graph = useRef<HTMLCanvasElement>(null);
  const history = useContext(CanvasHistoryContext);
  const gesture = useRef<{
    id: number;
    x: number;
    y: number;
    start: Scope;
    resize: boolean;
    scale: number;
    right: number;
    bottom: number;
  }>();
  const mode = scope.mode;
  useEffect(() => {
    const abort = new AbortController();
    void readImage(asset, abort.signal)
      .then(setImage)
      .catch(() => {
        if (!abort.signal.aborted) report('无法读取输入图片');
      });
    return () => abort.abort();
  }, [asset, report]);
  useLayoutEffect(() => {
    if (!image || !frame.current) return;
    const output = frame.current.getContext('2d');
    try {
      if (!output) throw Error();
      drawGrade(image, settings, output);
      report('');
    } catch {
      report('无法生成色彩校正预览');
    }
  }, [image, settings, report]);
  useLayoutEffect(() => {
    if (image && frame.current && graph.current) paintScope(graph.current, frame.current, mode);
  }, [image, settings, mode]);
  if (!image) return null;
  const ratio = image.naturalWidth / image.naturalHeight;
  const aspect =
    mode === 'all' ? 152 / 300 : mode === 'vectorscope' ? 1 : 152 / (mode === 'histogram' ? 84 : 96);
  const width = Math.min(
    ((mode === 'vectorscope' ? 56 : 76) * scope.size) / 100,
    (previewHeight - 34) * aspect
  );
  const height = width / aspect,
    dx = previewWidth - width - 8,
    dy = previewHeight - height - 8;
  const left = 4 + scope.x * dx,
    top = 4 + scope.y * dy;
  function start(e: PointerEvent<HTMLDivElement>) {
    if (locked || e.button !== 0 || (e.target as Element).closest('.grade-toolbar')) return;
    e.preventDefault();
    history.endEditGroup();
    e.currentTarget.setPointerCapture(e.pointerId);
    gesture.current = {
      id: e.pointerId,
      x: e.clientX,
      y: e.clientY,
      start: scope,
      right: left + width,
      bottom: top + height,
      resize: !!(e.target as Element).closest('.grade-grip'),
      scale: e.currentTarget.getBoundingClientRect().width / width,
    };
  }
  function move(e: PointerEvent<HTMLDivElement>) {
    const g = gesture.current;
    if (!g || g.id !== e.pointerId || locked) return;
    const x = (e.clientX - g.x) / g.scale,
      y = (e.clientY - g.y) / g.scale;
    if (g.resize) {
      const base = mode === 'vectorscope' ? 56 : 76;
      const size = Math.max(
        50,
        Math.min(250, Math.round(g.start.size - (100 * (x + y / aspect)) / (base * (1 + 1 / aspect ** 2))))
      );
      // Keep the opposite corner fixed until the graph meets a frame edge.
      const w = Math.min((base * size) / 100, (previewHeight - 34) * aspect),
        h = w / aspect;
      onScope({
        ...g.start,
        size,
        x: unit((g.right - w - 4) / (previewWidth - w - 8)),
        y: unit((g.bottom - h - 4) / (previewHeight - h - 8)),
      });
    } else onScope({ ...g.start, x: unit(g.start.x + x / dx), y: unit(g.start.y + y / dy) });
  }
  return (
    <>
      <div className="action-art" style={{ aspectRatio: ratio, width: 'min(100%, ' + ratio * 100 + 'cqh)' }}>
        <canvas ref={frame} aria-label="色彩校正预览" />
      </div>
      {settings.showScope && (
        <div
          className="grade-scope nodrag nopan nowheel"
          data-action-interactive=""
          style={{ width, height, left, top }}
          onDoubleClick={(e) => e.stopPropagation()}
          onKeyDown={(e) => e.stopPropagation()}
          onPointerDown={start}
          onPointerMove={move}
          onLostPointerCapture={() => {
            gesture.current = undefined;
          }}
        >
          <canvas ref={graph} aria-label="色彩示波器" style={{ opacity: scope.opacity / 100 }} />
          {!locked && (
            <>
              <div
                className="grade-toolbar"
                role="group"
                aria-label="示波器设置"
                style={{
                  ...(left + width >= 176 ? { right: 0 } : { left: 0 }),
                  transformOrigin: (left + width >= 176 ? 'right ' : 'left ') + (top < 30 ? 'top' : 'bottom'),
                  ...(top < 30 ? { top: '100%' } : { bottom: '100%' }),
                }}
              >
                {modes.map(([key, label, Icon]) => (
                  <button
                    type="button"
                    key={key}
                    title={label}
                    aria-label={label}
                    aria-pressed={mode === key}
                    onClick={() => {
                      history.endEditGroup();
                      onScope({ ...scope, mode: key });
                    }}
                  >
                    <Icon size={13} />
                  </button>
                ))}
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={scope.opacity}
                  aria-label="示波器不透明度"
                  title={scope.opacity + '%'}
                  onPointerDown={history.endEditGroup}
                  onChange={(e) => onScope({ ...scope, opacity: e.target.valueAsNumber })}
                />
                <button
                  type="button"
                  title="隐藏示波器"
                  aria-label="隐藏示波器"
                  onClick={() => {
                    history.endEditGroup();
                    hide();
                  }}
                >
                  <X size={14} />
                </button>
              </div>
              <span className="grade-grip" title="拖动调整示波器大小" />
            </>
          )}
        </div>
      )}
    </>
  );
}
