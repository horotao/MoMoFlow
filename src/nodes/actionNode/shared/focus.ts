import { useReactFlow, useStore, useStoreApi, type Viewport } from '@xyflow/react';
import { useCallback, useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { focusMaxZoom, navigatePreview } from './navigation';
import { hasOpenCanvasOverlay } from '../../../components/modalGuards';

// Reopening during the return animation must preserve the original camera.
const previous = new WeakMap<HTMLElement, { saved: Viewport; maxZoom: number }>();

export function useActionPreview({ id, selected, locked, ready, isConnectable }: {
  id: string; selected: boolean; locked: boolean; ready: boolean; isConnectable: boolean;
}) {
  const { setNodes } = useReactFlow();
  const single = useStore(state => selected && !state.nodes.some(n => n.selected && n.id !== id));
  const preview = useRef<HTMLDivElement>(null);
  const [editing, setEditing] = useState(false);
  const active = editing && single && ready && !locked;
  const close = useCallback(() => setEditing(false), []);
  usePreviewFocus(active, preview, close);
  useLayoutEffect(() => { if (!active) close(); }, [active, close]);
  function open() {
    if (!ready || locked || !isConnectable) return;
    if (!single) setNodes(nodes => nodes.map(n => ({ ...n, selected: n.id === id })));
    setEditing(true);
  }
  return { id, selected, locked, single, ready, active, preview, open, close };
}

function usePreviewFocus(active: boolean, preview: RefObject<HTMLElement>, close: () => void) {
  const store = useStoreApi();
  const { getViewport, setViewport } = useReactFlow();
  useLayoutEffect(() => {
    const box = preview.current;
    const root = box?.closest<HTMLElement>('.react-flow');
    const inspector = root?.querySelector<HTMLElement>('.action-inspector');
    if (!active || !box || !root || !inspector) return;
    const { setMaxZoom } = store.getState();
    const original = previous.get(root) ?? { saved: getViewport(), maxZoom: store.getState().maxZoom };
    previous.set(root, original);
    const { saved, maxZoom } = original;
    const style = getComputedStyle(box);
    const duration = matchMedia('(prefers-reduced-motion: reduce)').matches
      ? 0
      : parseFloat(style.getPropertyValue('--action-focus-ms'));
    const metric = (key: string) => parseFloat(style.getPropertyValue('--action-focus-' + key));
    const interpolate =
      style.getPropertyValue('--action-focus-interpolate').trim() === 'smooth' ? 'smooth' : 'linear';
    const gap = metric('gap');
    const session = crypto.randomUUID();
    root.dataset.actionFocus = session;
    setMaxZoom(focusMaxZoom);
    box.focus({ preventScroll: true });
    function fit() {
      if (!box || !root || !inspector) return;
      const area = root.getBoundingClientRect(),
        rect = box.getBoundingClientRect(),
        current = getViewport();
      const left = metric('left'),
        right = inspector.getBoundingClientRect().left - area.left - gap;
      const width = Math.max(metric('min-width'), right - left),
        height = Math.max(metric('min-height'), area.height - 2 * gap - metric('reserve'));
      const zoom = Math.min(
        focusMaxZoom,
        (current.zoom * width) / rect.width,
        (current.zoom * height) / rect.height
      );
      const x = (rect.left + rect.width / 2 - area.left - current.x) / current.zoom;
      const y = (rect.top + rect.height / 2 - area.top - current.y) / current.zoom;
      void setViewport(
        { x: left + width / 2 - x * zoom, y: area.height / 2 + metric('offset') - y * zoom, zoom },
        { duration, interpolate }
      );
    }
    fit();
    const detach = navigatePreview(
      root,
      box,
      getViewport,
      (view) => void setViewport(view),
      store.getState().minZoom
    );
    function key(event: KeyboardEvent) {
      if (
        hasOpenCanvasOverlay() ||
        event.isComposing ||
        (event.key === 'Escape' && event.target instanceof Element && event.target.closest('[data-action-sortable][data-dragging]')) ||
        (event.target instanceof HTMLInputElement && event.target.type === 'number')
      )
        return;
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        close();
      }
      if (['Delete', 'Backspace'].includes(event.key) && !(event.target instanceof HTMLInputElement))
        event.stopPropagation();
    }
    window.addEventListener('keydown', key, true);
    window.addEventListener('resize', fit);
    return () => {
      detach();
      window.removeEventListener('keydown', key, true);
      window.removeEventListener('resize', fit);
      box.focus({ preventScroll: true });
      // D3 does not resolve an interrupted transition. Release the temporary
      // zoom limit even when a new pan interrupts the return animation.
      const release = () => {
        if (root.dataset.actionFocus !== session) return;
        previous.delete(root);
        delete root.dataset.actionFocus;
        setMaxZoom(maxZoom);
      };
      const fallback = window.setTimeout(release, duration + 150);
      void setViewport(saved, { duration, interpolate }).finally(() => {
        clearTimeout(fallback);
        release();
      });
    };
  }, [active, preview, close, store, getViewport, setViewport]);
}
