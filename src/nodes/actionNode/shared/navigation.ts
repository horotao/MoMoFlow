import type { Viewport, XYPosition } from '@xyflow/react';

export const focusMaxZoom = 8;

export function moveView(view: Viewport, from: XYPosition, to: XYPosition, factor: number, minZoom: number) {
  const zoom = Math.min(focusMaxZoom, Math.max(minZoom, view.zoom * factor));
  return {
    x: to.x - ((from.x - view.x) * zoom) / view.zoom,
    y: to.y - ((from.y - view.y) * zoom) / view.zoom,
    zoom,
  };
}

function gesture(points: Map<number, XYPosition>) {
  const [a, b] = points.values();
  return b
    ? { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, distance: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)) }
    : { ...a, distance: 1 };
}

// Let a primary press reach the brush or overlay transform handles. Space,
// the hand tool and a second touch still take precedence for navigation.
export function navigatePreview(
  root: HTMLElement,
  box: HTMLElement,
  get: () => Viewport,
  set: (view: Viewport) => void,
  minZoom: number
) {
  const points = new Map<number, XYPosition>();
  let space = false,
    panning = false;
  const ui =
    '[data-action-interactive],.action-inspector,.action-close,.action-run,.canvas-navigation,.canvas-sidebar-button[aria-pressed],.canvas-task-queue,.action-menu';
  const controller = new AbortController();
  const options = { capture: true, passive: false, signal: controller.signal };
  const local = (e: MouseEvent) => {
    const rect = root.getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  };
  const inside = (e: Event) =>
    e.target instanceof Element && root.contains(e.target) && !e.target.closest(ui);
  const stop = (e: Event) => {
    e.preventDefault();
    e.stopPropagation();
  };
  function cursor() {
    root.toggleAttribute('data-action-grab', space || panning);
    root.toggleAttribute('data-action-pan', panning);
  }
  window.addEventListener(
    'keydown',
    (e) => {
      if (
        e.code !== 'Space' ||
        (e.target instanceof Element && e.target.closest('[data-action-sortable]')) ||
        e.target instanceof HTMLInputElement ||
        (e.target instanceof HTMLButtonElement && e.target.matches(':focus-visible')) ||
        document.querySelector('.action-menu')
      )
        return;
      stop(e);
      space = true;
      cursor();
    },
    options
  );
  window.addEventListener(
    'keyup',
    (e) => {
      if (e.code === 'Space') {
        space = false;
        cursor();
      }
    },
    options
  );
  document.addEventListener(
    'wheel',
    (e) => {
      if (!inside(e)) return;
      stop(e);
      if (panning) return;
      const p = local(e),
        unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? root.clientHeight : 1;
      const pinch = e.ctrlKey || e.metaKey;
      if (!pinch && (e.shiftKey || e.deltaX)) {
        if (points.size) return;
        set(
          moveView(
            get(),
            p,
            {
              x: p.x - unit * (e.deltaX || (e.shiftKey ? e.deltaY : 0)),
              y: p.y - (e.shiftKey ? 0 : unit * e.deltaY),
            },
            1,
            minZoom
          )
        );
        const ring = box.querySelector<HTMLElement>('[data-action-cursor]');
        if (ring) ring.hidden = true;
      } else set(moveView(get(), p, p, Math.exp(-unit * e.deltaY * (pinch ? 0.01 : 0.002)), minZoom));
    },
    options
  );
  document.addEventListener(
    'pointerdown',
    (e) => {
      if (!inside(e)) return;
      points.set(e.pointerId, local(e));
      if (
        points.size === 1 &&
        e.button === 0 &&
        !space &&
        !root.classList.contains('canvas-tool-hand') &&
        e.target instanceof Element && box.contains(e.target) &&
        (e.target.matches('canvas[data-paint="true"]') || e.target.closest('[data-overlay-transform]'))
      )
        return;
      stop(e);
      panning = true;
      cursor();
      const ring = box.querySelector<HTMLElement>('[data-action-cursor]');
      if (ring) ring.hidden = true;
      for (const id of points.keys()) root.setPointerCapture(id);
    },
    options
  );
  document.addEventListener(
    'pointermove',
    (e) => {
      if (!points.has(e.pointerId)) return;
      if (!panning) return;
      const before = gesture(points);
      points.set(e.pointerId, local(e));
      stop(e);
      const after = gesture(points);
      set(moveView(get(), before, after, after.distance / before.distance, minZoom));
    },
    options
  );
  function end(e: PointerEvent) {
    if (!points.delete(e.pointerId)) return;
    if (panning) stop(e);
    if (!points.size) {
      panning = false;
      cursor();
    }
  }
  document.addEventListener('pointerup', end, options);
  document.addEventListener('pointercancel', end, options);
  for (const type of ['mousedown', 'click', 'dblclick', 'contextmenu']) {
    document.addEventListener(
      type,
      (e) => {
        if (inside(e)) stop(e);
      },
      options
    );
  }
  function clear() {
    points.clear();
    space = panning = false;
    cursor();
  }
  window.addEventListener('blur', clear, options);
  return () => {
    controller.abort();
    clear();
  };
}
