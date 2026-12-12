import { Component, createRef, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { ImagePromptIcon } from './ImagePromptIcon';
import { useStore } from '@xyflow/react';
import { hasOpenCanvasOverlay, OVERLAY_CONTAINER_SELECTOR } from '../modalGuards';
import './image-prompt-history.css';

export interface ImagePromptVariantDragPreview {
  url: string;
  name?: string;
  width?: number;
  height?: number;
}

export interface ImagePromptVariant {
  techniqueBatchId?: string;
  id: string | number;
  thumbnail?: ReactNode;
  pending?: boolean;
  dragPreview?: ImagePromptVariantDragPreview;
}

const DRAG_THRESHOLD_PX = 6;

function dragGhostSize(width?: number, height?: number) {
  if (!width || !height || width <= 0 || height <= 0) return { width: 88, height: 88 };
  const maxSide = 104;
  const minSide = 56;
  const scale = maxSide / Math.max(width, height);
  return {
    width: Math.max(minSide, Math.round(width * scale)),
    height: Math.max(minSide, Math.round(height * scale)),
  };
}

function isCanvasDropPoint(x: number, y: number, strip: HTMLElement | null): boolean {
  if (strip) {
    const rect = strip.getBoundingClientRect();
    if (x >= rect.left - 4 && x <= rect.right + 4 && y >= rect.top - 4 && y <= rect.bottom + 4) return false;
  }
  const element = document.elementFromPoint(x, y);
  if (!element) return false;
  if (element.closest(`.image-inspector, ${OVERLAY_CONTAINER_SELECTOR}, .canvas-dock, .canvas-topbar`)) return false;
  const canvas = document.querySelector('.react-flow__renderer');
  return canvas ? Boolean(element.closest('.react-flow__renderer')) : true;
}

interface ProjectionProps {
  layoutKey: string;
  beforeProjection: () => void;
  children: ReactNode;
}
interface LayoutSnapshot {
  items: Map<HTMLButtonElement, DOMRect>;
  viewport: DOMRect | null;
}

// Like the reference carousel, commit the final layout once and project its
// buttons from their previous painted bounds. Reversals start at the current
// frame; width and margin are never animated on every frame.
class HistoryProjection extends Component<ProjectionProps> {
  private row = createRef<HTMLDivElement>();
  private animations: Animation[] = [];
  private restoreClip: (() => void) | undefined;
  private reducedMotion: MediaQueryList | null = null;

  componentDidMount() {
    this.reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
    this.reducedMotion.addEventListener('change', this.onMotionChange);
    this.props.beforeProjection();
  }

  getSnapshotBeforeUpdate(previous: ProjectionProps) {
    if (previous.layoutKey === this.props.layoutKey || !this.row.current) return null;
    return {
      items: new Map(Array.from(this.row.current.querySelectorAll('button'), item => [item, item.getBoundingClientRect()])),
      viewport: this.row.current.querySelector('.image-node-variant-viewport')?.getBoundingClientRect() ?? null,
    };
  }

  componentDidUpdate(_previous: ProjectionProps, _state: unknown, snapshot: LayoutSnapshot | null) {
    if (!snapshot) return;
    this.stop();
    this.props.beforeProjection();
    const row = this.row.current;
    if (!row || this.reducedMotion?.matches) return;
    const scale = row.getBoundingClientRect().width / row.offsetWidth;
    if (!Number.isFinite(scale) || scale <= 0) return;
    const projections: { item: HTMLButtonElement; transform: string }[] = [];
    for (const [item, previous] of snapshot.items) {
      if (!row.contains(item)) continue;
      const next = item.getBoundingClientRect();
      if (!previous.width || !next.width || !previous.height || !next.height) continue;
      const x = (previous.left - next.left + (previous.width - next.width) / 2) / scale;
      const y = (previous.top - next.top + (previous.height - next.height) / 2) / scale;
      const sx = previous.width / next.width;
      const sy = previous.height / next.height;
      if (x || y || sx !== 1 || sy !== 1) projections.push({ item, transform: `translate(${x}px, ${y}px) scale(${sx}, ${sy})` });
    }
    const viewport = row.querySelector<HTMLElement>('.image-node-variant-viewport');
    // Measure the final, untransformed layout first. Starting the animations
    // here would inflate scrollWidth and incorrectly skip the clip protection.
    if (projections.length && viewport && snapshot.viewport && viewport.scrollWidth <= viewport.clientWidth) {
      const next = viewport.getBoundingClientRect();
      const left = Math.min(0, (snapshot.viewport.left - next.left) / scale);
      const right = Math.min(0, (next.right - snapshot.viewport.right) / scale);
      if (left || right) {
        const { overflow, clipPath } = viewport.style;
        viewport.style.overflow = 'visible';
        viewport.style.clipPath = `inset(0px ${right}px 0px ${left}px)`;
        this.restoreClip = () => { viewport.style.overflow = overflow; viewport.style.clipPath = clipPath; };
      }
    }
    const animations = projections.map(({ item, transform }) => item.animate([
      { transform },
      { transform: 'none' },
    ], { duration: 250, easing: 'cubic-bezier(.4, 0, .2, 1)' }));
    this.animations = animations;
    void Promise.allSettled(animations.map(animation => animation.finished)).then(() => {
      if (this.animations === animations) this.stop();
    });
  }

  componentWillUnmount() {
    this.stop();
    this.reducedMotion?.removeEventListener('change', this.onMotionChange);
  }

  private onMotionChange = () => { if (this.reducedMotion?.matches) this.stop(); };
  private stop() {
    for (const animation of this.animations) animation.cancel();
    this.animations = [];
    this.restoreClip?.();
    this.restoreClip = undefined;
  }

  render() { return <div ref={this.row} className="image-node-variant-row">{this.props.children}</div>; }
}

interface DraggingVariant {
  index: number;
  preview: ImagePromptVariantDragPreview;
  width: number;
  height: number;
  x: number;
  y: number;
  droppable: boolean;
}

type HistoryProps = {
  variants: readonly ImagePromptVariant[];
  activeVariant: number;
  onVariantChange?: (index: number) => void;
  onVariantDragOut?: (index: number, point: { x: number; y: number }) => void;
};

// Standalone previews have no React Flow store. Only subscribe for canvas
// nodes with more than one version, leaving ordinary node shortcuts alone.
export function ImagePromptHistory({ nodeId, ...props }: HistoryProps & { nodeId?: string | null }) {
  if (props.variants.length < 2) return null;
  return nodeId ? <CanvasHistory nodeId={nodeId} {...props} /> : <HistoryStrip {...props} />;
}

function CanvasHistory({ nodeId, ...props }: HistoryProps & { nodeId: string }) {
  const technique = useStore(state => state.edges.some(edge => edge.target === nodeId && edge.sourceHandle?.startsWith('tech-out-')));
  const single = useStore(state => technique && !!state.nodeLookup.get(nodeId)?.selected &&
    !state.nodes.some(node => node.selected && node.id !== nodeId));
  const { activeVariant, variants, onVariantChange } = props;
  useEffect(() => {
    if (!single) return;
    function navigate(event: KeyboardEvent) {
      if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
      if (event.defaultPrevented || event.isComposing || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
      const target = event.target;
      if (target instanceof Element && target.closest('input, textarea, select, button, [contenteditable], [role="slider"], .image-node-variants')) return;
      if (hasOpenCanvasOverlay()) return;
      event.preventDefault();
      event.stopPropagation();
      onVariantChange?.((activeVariant + (event.key === 'ArrowLeft' ? -1 : 1) + variants.length) % variants.length);
    }
    window.addEventListener('keydown', navigate, true);
    return () => window.removeEventListener('keydown', navigate, true);
  }, [single, activeVariant, variants.length, onVariantChange]);
  return <HistoryStrip {...props} technique={technique} />;
}

function HistoryStrip({ variants, activeVariant, onVariantChange, onVariantDragOut, technique }: HistoryProps & { technique?: boolean }) {
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const [dragging, setDragging] = useState<DraggingVariant | null>(null);
  const stripRef = useRef<HTMLDivElement>(null);
  const viewport = useRef<HTMLDivElement>(null);
  const ghostRef = useRef<HTMLDivElement>(null);
  const suppressClickRef = useRef(false);
  const dragCleanupRef = useRef<(() => void) | null>(null);
  const dragOutCallbackRef = useRef(onVariantDragOut);
  dragOutCallbackRef.current = onVariantDragOut;
  const expanded = hovered || focused || dragging !== null || variants.some(variant => variant.pending);

  useEffect(() => () => { dragCleanupRef.current?.(); }, []);

  function centerActive() {
    const scroller = viewport.current;
    const active = scroller?.querySelector<HTMLElement>('[aria-pressed=true]');
    if (!scroller || !active) return;
    const target = active.offsetLeft - scroller.clientWidth / 2 + active.offsetWidth / 2;
    scroller.scrollLeft = Math.max(0, Math.min(target, scroller.scrollWidth - scroller.clientWidth));
  }

  function handleThumbnailPointerDown(event: ReactPointerEvent<HTMLButtonElement>, index: number, variant: ImagePromptVariant) {
    if (!onVariantDragOut || variant.pending || !variant.dragPreview) return;
    if (event.button !== 0 || !event.isPrimary) return;

    dragCleanupRef.current?.();

    const preview = variant.dragPreview;
    const startX = event.clientX;
    const startY = event.clientY;
    const pointerId = event.pointerId;
    const ghostSize = dragGhostSize(preview.width, preview.height);
    let started = false;
    let previousUserSelect = '';
    let previousCursor = '';

    const cleanup = () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onCancel);
      window.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('blur', onCancel);
      if (started) {
        document.body.style.userSelect = previousUserSelect;
        document.body.style.cursor = previousCursor;
      }
      if (dragCleanupRef.current === cleanup) dragCleanupRef.current = null;
    };

    const onPointerMove = (move: PointerEvent) => {
      if (move.pointerId !== pointerId) return;
      if (!started) {
        if (Math.hypot(move.clientX - startX, move.clientY - startY) < DRAG_THRESHOLD_PX) return;
        started = true;
        suppressClickRef.current = true;
        previousUserSelect = document.body.style.userSelect;
        previousCursor = document.body.style.cursor;
        document.body.style.userSelect = 'none';
        document.body.style.cursor = 'grabbing';
        const droppable = isCanvasDropPoint(move.clientX, move.clientY, stripRef.current);
        setDragging({ index, preview, ...ghostSize, x: move.clientX, y: move.clientY, droppable });
        return;
      }
      const ghost = ghostRef.current;
      if (!ghost) return;
      ghost.style.transform = `translate3d(${move.clientX - ghostSize.width / 2}px, ${move.clientY - ghostSize.height / 2}px, 0)`;
      ghost.dataset.droppable = isCanvasDropPoint(move.clientX, move.clientY, stripRef.current) ? 'true' : 'false';
    };

    const onPointerUp = (up: PointerEvent) => {
      if (up.pointerId !== pointerId) return;
      const wasStarted = started;
      cleanup();
      if (!wasStarted) return;
      const droppable = isCanvasDropPoint(up.clientX, up.clientY, stripRef.current);
      setDragging(null);
      setTimeout(() => { suppressClickRef.current = false; }, 0);
      if (droppable) dragOutCallbackRef.current?.(index, { x: up.clientX, y: up.clientY });
    };

    const onCancel = () => {
      const wasStarted = started;
      cleanup();
      if (!wasStarted) return;
      setDragging(null);
      setTimeout(() => { suppressClickRef.current = false; }, 0);
    };

    const onKeyDown = (keyEvent: KeyboardEvent) => {
      if (keyEvent.key !== 'Escape' || !started) return;
      keyEvent.preventDefault();
      keyEvent.stopPropagation();
      onCancel();
    };

    dragCleanupRef.current = cleanup;
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onCancel);
    window.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('blur', onCancel);
  }


  const buttons = variants.map((variant, index) => {
    const draggable = Boolean(onVariantDragOut && !variant.pending && variant.dragPreview);
    return <button key={variant.id} type="button"
      className={draggable ? 'nodrag nopan' : undefined}
      data-draggable={draggable || undefined}
      data-dragging={dragging?.index === index || undefined}
      style={{ zIndex: index + 1 }}
      aria-label={technique ? `第 ${index + 1} 版，共 ${variants.length} 版` : `Variant ${index + 1} of ${variants.length}`}
      aria-current={technique && index === activeVariant ? 'true' : undefined}
      aria-pressed={index === activeVariant}
      onPointerDown={draggable ? event => handleThumbnailPointerDown(event, index, variant) : undefined}
      onClick={() => {
        if (suppressClickRef.current) {
          suppressClickRef.current = false;
          return;
        }
        onVariantChange?.(index);
      }}>{variant.thumbnail}</button>;

  });
  // Group wrappers keep their keys when the selected version changes, so a
  // focused thumbnail and its layout animation survive switching between runs.
  let thumbnails: ReactNode = buttons;
  if (technique && variants.some(variant => variant.techniqueBatchId)) {
    const groups: { start: number; batch?: string; buttons: ReactNode[] }[] = [];
    for (const [index, variant] of variants.entries()) {
      let group = groups[groups.length - 1];
      if (!group || group.batch !== variant.techniqueBatchId) {
        group = { start: index, batch: variant.techniqueBatchId, buttons: [] };
        groups.push(group);
      }
      group.buttons.push(buttons[index]);
    }
    thumbnails = groups.map(group => {
      const active = !!group.batch && group.buttons.length > 1 &&
        group.start <= activeVariant && activeVariant < group.start + group.buttons.length;
      return <div key={variants[group.start].id} className="image-node-variant-thumbnails technique-history-group"
        role={active ? 'group' : undefined} aria-label={active ? `同批生成的 ${group.buttons.length} 个版本` : undefined}
        data-active={active || undefined}>{group.buttons}</div>;
    });
  }

  return <>
    <div ref={stripRef} className={technique ? 'image-node-variants nodrag nopan' : 'image-node-variants'} data-technique={technique || undefined} data-expanded={expanded}
      onPointerEnter={event => {
        if (event.pointerType !== 'touch' && window.matchMedia('(hover: hover) and (pointer: fine)').matches) setHovered(true);
      }}
      onPointerLeave={() => setHovered(false)}
      onFocusCapture={() => setFocused(true)}
      onBlurCapture={event => { if (!event.currentTarget.contains(event.relatedTarget)) setFocused(false); }}
      onKeyDown={event => {
        let index: number;
        if (event.key === 'ArrowLeft') index = (activeVariant - 1 + variants.length) % variants.length;
        else if (event.key === 'ArrowRight') index = (activeVariant + 1) % variants.length;
        else if (event.key === 'Home') index = 0;
        else if (event.key === 'End') index = variants.length - 1;
        else return;
        event.preventDefault();
        event.stopPropagation();
        onVariantChange?.(index);
      }}>
      <div className="image-node-variant-carousel" aria-label={technique ? "生成历史" : "Generation history carousel"} tabIndex={0}>
        <HistoryProjection layoutKey={`${expanded}:${activeVariant}:${variants.map(variant => variant.id).join(',')}`} beforeProjection={centerActive}>
          <button type="button" aria-label={technique ? "上一版" : "Previous variant"} tabIndex={-1} disabled={activeVariant <= 0} onClick={() => onVariantChange?.(activeVariant - 1)}><ImagePromptIcon name="chevron" /></button>
          <div ref={viewport} className={`image-node-variant-viewport${expanded ? ' nowheel' : ''}`} onWheel={event => {
            if (expanded && event.currentTarget.scrollWidth > event.currentTarget.clientWidth) {
              event.stopPropagation();
              if (event.deltaY && !event.deltaX) event.currentTarget.scrollLeft += event.deltaY;
            }
          }}>
            <div className="image-node-variant-thumbnails">{thumbnails}</div>
          </div>
          <button type="button" aria-label={technique ? "下一版" : "Next variant"} tabIndex={-1} disabled={activeVariant >= variants.length - 1} onClick={() => onVariantChange?.(activeVariant + 1)}><ImagePromptIcon name="chevron" /></button>
        </HistoryProjection>
      </div>
      <span>{activeVariant + 1}{technique ? ' / ' : ' of '}{variants.length}</span>
    </div>
    {dragging && createPortal(
      <div ref={ghostRef} className="image-node-variant-drag-ghost" aria-hidden="true"
        data-droppable={dragging.droppable ? 'true' : 'false'}
        style={{
          width: dragging.width,
          height: dragging.height,
          transform: `translate3d(${dragging.x - dragging.width / 2}px, ${dragging.y - dragging.height / 2}px, 0)`,
        }}>
        <div className="image-node-variant-drag-ghost-frame">
          <img src={dragging.preview.url} alt="" draggable={false} />
        </div>
        <span className="image-node-variant-drag-ghost-badge">
          <svg width="12" height="12" viewBox="0 0 12 12" fill="none" aria-hidden="true">
            <path d="M6 2.5V9.5M2.5 6H9.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
          </svg>
        </span>
      </div>,
      document.body,
    )}
  </>;
}
