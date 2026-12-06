import { useReactFlow, useStoreApi, type Viewport } from '@xyflow/react';
import { useLayoutEffect, type RefObject } from 'react';
import { focusMaxZoom, navigatePreview } from './navigation';
import { hasOpenCanvasOverlay } from '../../components/modalGuards';

// Reopening during the return animation must preserve the original camera.
const previous = new WeakMap<HTMLElement, { saved: Viewport; maxZoom: number }>();

export function usePreviewFocus(active: boolean, preview: RefObject<HTMLElement>, close: () => void) {
  const store = useStoreApi();
  const { getViewport, setViewport } = useReactFlow();
  useLayoutEffect(() => {
    const box = preview.current;
    const root = box?.closest<HTMLElement>('.react-flow');
    const inspector = root?.querySelector<HTMLElement>('.blur-inspector');
    if (!active || !box || !root || !inspector) return;
    const { setMaxZoom } = store.getState();
    const original = previous.get(root) ?? { saved: getViewport(), maxZoom: store.getState().maxZoom };
    previous.set(root, original);
    const { saved, maxZoom } = original;
    const style = getComputedStyle(box);
    const duration = matchMedia('(prefers-reduced-motion: reduce)').matches
      ? 0
      : parseFloat(style.getPropertyValue('--blur-focus-ms'));
    const metric = (key: string) => parseFloat(style.getPropertyValue('--blur-focus-' + key));
    const gap = metric('gap');
    const session = crypto.randomUUID();
    root.dataset.blurFocus = session;
    setMaxZoom(focusMaxZoom);
    box.focus({ preventScroll: true });
    function fit() {
      if (!box || !root || !inspector) return;
      const area = root.getBoundingClientRect(),
        rect = box.getBoundingClientRect(),
        current = getViewport();
      const left = metric('left'),
        right = inspector.getBoundingClientRect().left - area.left - gap;
      const width = Math.max(80, right - left),
        height = Math.max(60, area.height - 2 * gap - metric('reserve'));
      const zoom = Math.min(
        focusMaxZoom,
        (current.zoom * width) / rect.width,
        (current.zoom * height) / rect.height
      );
      root.style.setProperty('--blur-close-x', left + width / 2 + 'px');
      root.style.setProperty(
        '--blur-close-y',
        Math.max(48, area.height / 2 + metric('offset') - (rect.height * zoom) / current.zoom / 2 - 60) + 'px'
      );
      const x = (rect.left + rect.width / 2 - area.left - current.x) / current.zoom;
      const y = (rect.top + rect.height / 2 - area.top - current.y) / current.zoom;
      void setViewport(
        { x: left + width / 2 - x * zoom, y: area.height / 2 + metric('offset') - y * zoom, zoom },
        { duration, interpolate: 'linear' }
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
      root.style.removeProperty('--blur-close-x');
      root.style.removeProperty('--blur-close-y');
      window.removeEventListener('keydown', key, true);
      window.removeEventListener('resize', fit);
      box.focus({ preventScroll: true });
      // D3 does not resolve an interrupted transition. Release the temporary
      // zoom limit even when a new pan interrupts the return animation.
      const release = () => {
        if (root.dataset.blurFocus !== session) return;
        previous.delete(root);
        delete root.dataset.blurFocus;
        setMaxZoom(maxZoom);
      };
      const fallback = window.setTimeout(release, duration + 150);
      void setViewport(saved, { duration, interpolate: 'linear' }).finally(() => {
        clearTimeout(fallback);
        release();
      });
    };
  }, [active, preview, close, store, getViewport, setViewport]);
}
