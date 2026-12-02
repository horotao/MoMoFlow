import { useEffect, useId, useRef, useState, type PointerEvent } from 'react';
import { Check, Pencil, Square, Trash2, Undo2, X } from 'lucide-react';
import {
  brushPathData,
  clampDrawPoint,
  defaultDrawColor,
  defaultDrawStrokeWidth,
  drawPaletteColors,
  normalizeDrawRect,
  type DrawPoint,
  type DrawShape,
  type DrawTool,
} from '../../nodes/imageDraw';
import type { FileAsset } from '../../nodes/types';
import './image-draw.css';

const drawMenus = '.image-node-tools-menu, .image-model-menu, .image-aspect-menu';

type ActiveGesture =
  | { kind: 'brush'; pointer: number; bounds: DOMRect; color: string; strokeWidth: number; points: DrawPoint[] }
  | { kind: 'rect'; pointer: number; bounds: DOMRect; color: string; strokeWidth: number; start: DrawPoint; end: DrawPoint };

export function ImageDrawEditor({ source, size, saving, error, onApply, onCancel, onError }: {
  source: FileAsset;
  size: { width: number; height: number };
  saving: boolean;
  error: string;
  onApply: (shapes: readonly DrawShape[]) => void;
  onCancel: (restoreFocus?: boolean) => void;
  onError: () => void;
}) {
  const { width, height } = size;
  const root = useRef<HTMLDivElement>(null);
  const surface = useRef<HTMLDivElement>(null);
  const currentPath = useRef<SVGPathElement>(null);
  const currentRect = useRef<SVGRectElement>(null);
  const gesture = useRef<ActiveGesture>();
  const [tool, setTool] = useState<DrawTool>('brush');
  const [color, setColor] = useState<string>(defaultDrawColor);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [shapes, setShapes] = useState<DrawShape[]>([]);
  const actions = useRef({ saving, shapes, paletteOpen, onApply, onCancel });
  actions.current = { saving, shapes, paletteOpen, onApply, onCancel };
  const helpId = useId();
  const isPresetColor = drawPaletteColors.some(item => item.value.toLowerCase() === color.toLowerCase());

  useEffect(() => {
    surface.current?.focus({ preventScroll: true });
    function key(event: KeyboardEvent) {
      const target = event.target;
      if (document.querySelector('[role="menu"]:not([data-state="closed"]), dialog[open]')) return;
      if (target instanceof Element && target.closest(drawMenus)) return;
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopImmediatePropagation();
        if (actions.current.paletteOpen) {
          setPaletteOpen(false);
          return;
        }
        actions.current.onCancel();
        return;
      }
      if (event.key === 'Enter' && !(target instanceof Element && target.closest('button, input'))) {
        event.preventDefault();
        event.stopImmediatePropagation();
        if (!actions.current.saving) {
          if (actions.current.shapes.length) actions.current.onApply(actions.current.shapes);
          else actions.current.onCancel();
        }
        return;
      }
      if (target instanceof Element && target.closest('input, textarea, select, [contenteditable]')) return;
      if (event.code === 'Space') {
        if (target instanceof Element && target.closest('button')) return;
        root.current?.setAttribute('data-panning', 'true');
        event.preventDefault();
        return;
      }
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'z') {
        event.preventDefault();
        event.stopImmediatePropagation();
        if (!event.shiftKey && !actions.current.saving && !gesture.current) {
          setShapes(previous => previous.slice(0, -1));
        }
        return;
      }
      if (!['Tab', 'Shift'].includes(event.key) && !(target instanceof Element && target.closest('.image-draw-editor, .image-node-toolbar'))) {
        event.stopImmediatePropagation();
      }
    }
    function resetPan() { root.current?.removeAttribute('data-panning'); }
    function keyUp(event: KeyboardEvent) { if (event.code === 'Space') resetPan(); }
    function outside(event: globalThis.PointerEvent) {
      if (event.button !== 0 || root.current?.hasAttribute('data-panning') || gesture.current || actions.current.saving) return;
      if (!(event.target instanceof Element) || root.current?.contains(event.target)) return;
      if (event.target.closest(drawMenus) || event.target.closest('.image-inspector, .canvas-navigation')) return;
      if (event.target.closest('.image-node-toolbar') && root.current?.closest('.react-flow__node')?.contains(event.target)) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      if (actions.current.shapes.length) actions.current.onApply(actions.current.shapes);
      else actions.current.onCancel(false);
    }
    window.addEventListener('keydown', key, true);
    window.addEventListener('keyup', keyUp, true);
    window.addEventListener('blur', resetPan);
    window.addEventListener('pointerdown', outside, true);
    return () => {
      window.removeEventListener('keydown', key, true);
      window.removeEventListener('keyup', keyUp, true);
      window.removeEventListener('blur', resetPan);
      window.removeEventListener('pointerdown', outside, true);
    };
  }, []);

  function toViewPoint(clientX: number, clientY: number, bounds: DOMRect): DrawPoint {
    return clampDrawPoint(
      {
        x: ((clientX - bounds.x) / bounds.width) * width,
        y: ((clientY - bounds.y) / bounds.height) * height,
      },
      { width, height },
    );
  }

  function clearLivePreview() {
    currentPath.current?.removeAttribute('d');
    currentRect.current?.setAttribute('width', '0');
    currentRect.current?.setAttribute('height', '0');
  }

  function handlePointerDown(event: PointerEvent<HTMLDivElement>) {
    if (event.button === 1 || root.current?.hasAttribute('data-panning')) return;
    event.stopPropagation();
    if (event.button !== 0 || saving || gesture.current) return;
    event.preventDefault();
    if (paletteOpen) setPaletteOpen(false);
    event.currentTarget.focus({ preventScroll: true });
    const bounds = event.currentTarget.getBoundingClientRect();
    const startPoint = toViewPoint(event.clientX, event.clientY, bounds);
    event.currentTarget.setPointerCapture(event.pointerId);

    if (tool === 'brush') {
      const points = [startPoint];
      gesture.current = { kind: 'brush', pointer: event.pointerId, bounds, color, strokeWidth: defaultDrawStrokeWidth, points };
      currentPath.current?.setAttribute('stroke', color);
      currentPath.current?.setAttribute('stroke-width', String(defaultDrawStrokeWidth));
      currentPath.current?.setAttribute('d', brushPathData(points));
    } else {
      gesture.current = { kind: 'rect', pointer: event.pointerId, bounds, color, strokeWidth: defaultDrawStrokeWidth, start: startPoint, end: startPoint };
      currentRect.current?.setAttribute('stroke', color);
      currentRect.current?.setAttribute('stroke-width', String(defaultDrawStrokeWidth));
      currentRect.current?.setAttribute('x', String(startPoint.x));
      currentRect.current?.setAttribute('y', String(startPoint.y));
      currentRect.current?.setAttribute('width', '0');
      currentRect.current?.setAttribute('height', '0');
    }
  }

  function handlePointerMove(event: PointerEvent<HTMLDivElement>) {
    const active = gesture.current;
    if (!active || active.pointer !== event.pointerId) return;
    if (active.kind === 'brush') {
      const samples = event.nativeEvent.getCoalescedEvents?.() ?? [];
      const points = samples.length
        ? samples.map(sample => toViewPoint(sample.clientX, sample.clientY, active.bounds))
        : [toViewPoint(event.clientX, event.clientY, active.bounds)];
      active.points.push(...points);
      currentPath.current?.setAttribute('d', brushPathData(active.points));
    } else {
      active.end = toViewPoint(event.clientX, event.clientY, active.bounds);
      const rect = normalizeDrawRect(active.start, active.end, { width, height });
      currentRect.current?.setAttribute('x', String(rect.x));
      currentRect.current?.setAttribute('y', String(rect.y));
      currentRect.current?.setAttribute('width', String(rect.width));
      currentRect.current?.setAttribute('height', String(rect.height));
    }
  }

  function handlePointerEnd(event: PointerEvent<HTMLDivElement>, cancelled = false) {
    const active = gesture.current;
    if (!active || active.pointer !== event.pointerId) return;
    gesture.current = undefined;
    clearLivePreview();
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    if (cancelled) return;
    if (active.kind === 'brush') {
      setShapes(previous => [
        ...previous,
        { kind: 'brush', color: active.color, strokeWidth: active.strokeWidth, points: active.points },
      ]);
    } else {
      const rect = normalizeDrawRect(active.start, active.end, { width, height });
      if (rect.width >= 2 || rect.height >= 2) {
        setShapes(previous => [
          ...previous,
          { kind: 'rect', color: active.color, strokeWidth: active.strokeWidth, ...rect },
        ]);
      }
    }
  }

  return (
    <div ref={root} className="image-draw-editor image-edit-mode" role="group" aria-label="绘制标注" aria-busy={saving}>
      <div
        ref={surface}
        className="image-draw-surface nodrag"
        role="group"
        tabIndex={0}
        aria-label="绘图画布"
        aria-describedby={helpId}
        data-tool={tool}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={event => handlePointerEnd(event)}
        onPointerCancel={event => handlePointerEnd(event, true)}
        onLostPointerCapture={event => handlePointerEnd(event, true)}
        onDoubleClick={event => { event.preventDefault(); event.stopPropagation(); }}
      >
        <p id={helpId} className="image-crop-sr-only">
          使用底部工具栏选择画笔、矩形工具和颜色进行绘制。按 Cmd 或 Ctrl 加 Z 撤销上一笔，Enter 或点击完成保存为新图片节点，Escape 取消。按住空格或中键拖动可平移画布。
        </p>
        <img src={source.url} alt={source.name} draggable={false} onError={onError} />
        <svg className="image-draw-layer" viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none" aria-hidden="true">
          {shapes.map((shape, index) => shape.kind === 'brush' ? (
            <path
              key={index}
              d={brushPathData(shape.points)}
              fill="none"
              stroke={shape.color}
              strokeWidth={shape.strokeWidth}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          ) : (
            <rect
              key={index}
              x={shape.x}
              y={shape.y}
              width={shape.width}
              height={shape.height}
              fill="none"
              stroke={shape.color}
              strokeWidth={shape.strokeWidth}
              strokeLinejoin="miter"
            />
          ))}
          <path ref={currentPath} fill="none" strokeLinecap="round" strokeLinejoin="round" />
          <rect ref={currentRect} fill="none" strokeLinejoin="miter" width="0" height="0" />
        </svg>
      </div>

      <div
        className="image-draw-toolbar nodrag nopan nowheel"
        role="toolbar"
        aria-label="标注工具栏"
        onPointerDown={event => event.stopPropagation()}
        onWheel={event => event.stopPropagation()}
        onKeyDown={event => {
          if (event.key !== 'Escape') event.stopPropagation();
        }}
      >
        <div className="image-draw-tool-group" role="group" aria-label="绘图工具">
          <button
            type="button"
            className="image-draw-tool-btn"
            aria-label="画笔"
            aria-pressed={tool === 'brush'}
            title="画笔"
            disabled={saving}
            onClick={() => { setTool('brush'); setPaletteOpen(false); }}
          >
            <Pencil size={15} aria-hidden="true" />
          </button>
          <button
            type="button"
            className="image-draw-tool-btn"
            aria-label="矩形工具"
            aria-pressed={tool === 'rect'}
            title="矩形"
            disabled={saving}
            onClick={() => { setTool('rect'); setPaletteOpen(false); }}
          >
            <Square size={15} aria-hidden="true" />
          </button>
        </div>

        <span className="image-draw-separator" aria-hidden="true" />

        <div className="image-draw-color-slot">
          <button
            type="button"
            className="image-draw-tool-btn image-draw-color-trigger"
            aria-label="选择颜色"
            aria-haspopup="dialog"
            aria-expanded={paletteOpen}
            title="颜色色板"
            disabled={saving}
            onClick={() => setPaletteOpen(open => !open)}
          >
            <span className="image-draw-swatch-dot" style={{ backgroundColor: color }} />
          </button>

          {paletteOpen && (
            <div className="image-draw-palette-popover" role="group" aria-label="颜色色板">
              {drawPaletteColors.map(swatch => {
                const active = color.toLowerCase() === swatch.value.toLowerCase();
                return (
                  <button
                    key={swatch.id}
                    type="button"
                    className="image-draw-swatch"
                    aria-label={swatch.label}
                    aria-pressed={active}
                    title={swatch.label}
                    disabled={saving}
                    onClick={() => { setColor(swatch.value); setPaletteOpen(false); }}
                  >
                    <span className="image-draw-swatch-dot" style={{ backgroundColor: swatch.value }} />
                  </button>
                );
              })}
              <label
                className={`image-draw-swatch image-draw-custom-color${!isPresetColor ? ' is-active' : ''}`}
                title="自定义颜色"
              >
                <input
                  type="color"
                  aria-label="自定义颜色"
                  value={color}
                  disabled={saving}
                  onChange={event => setColor(event.target.value)}
                />
                <span className="image-draw-custom-ring" style={{ backgroundColor: !isPresetColor ? color : undefined }} />
              </label>
            </div>
          )}
        </div>

        {shapes.length > 0 && (
          <>
            <span className="image-draw-separator" aria-hidden="true" />
            <div className="image-draw-action-group" role="group" aria-label="编辑操作">
              <button
                type="button"
                className="image-draw-tool-btn"
                aria-label="撤销上一笔"
                title="撤销 (Cmd/Ctrl+Z)"
                disabled={saving}
                onClick={() => { setPaletteOpen(false); setShapes(previous => previous.slice(0, -1)); }}
              >
                <Undo2 size={15} aria-hidden="true" />
              </button>
              <button
                type="button"
                className="image-draw-tool-btn"
                aria-label="清空绘制"
                title="清空"
                disabled={saving}
                onClick={() => { setPaletteOpen(false); setShapes([]); }}
              >
                <Trash2 size={15} aria-hidden="true" />
              </button>
            </div>
          </>
        )}

        <span className="image-draw-separator" aria-hidden="true" />

        <div className="image-draw-confirm-group">
          <button
            type="button"
            className="image-draw-tool-btn"
            aria-label="取消绘制"
            title="取消 (Esc)"
            disabled={saving}
            onClick={() => onCancel()}
          >
            <X size={15} aria-hidden="true" />
          </button>
          <button
            type="button"
            className="image-draw-confirm-btn"
            aria-label="完成绘制"
            disabled={saving || shapes.length === 0}
            onClick={() => onApply(shapes)}
          >
            <Check size={14} aria-hidden="true" />
            <span>{saving ? '保存中…' : '完成'}</span>
          </button>
        </div>
      </div>

      {error && <p className="image-draw-error" role="alert">{error}</p>}
    </div>
  );
}
