import { wheelDuration, wheelRemainder } from './imagePromptMotion';

// Ease notches separately so another notch doesn't restart the previous one.
function bindImagePromptWheel(area: HTMLElement, paint: () => void) {
  let pending: { start: number; distance: number }[] = [];
  let target = 0;
  let lastTop = 0;
  let frame = 0;
  let preciseUntil = 0;

  function cancel() {
    cancelAnimationFrame(frame);
    frame = 0;
    pending = [];
    window.removeEventListener('pointerdown', cancel, true);
    window.removeEventListener('keydown', cancel, true);
  }

  function advance(now: number) {
    if (!area.isConnected || area.scrollTop !== lastTop) return cancel();
    let position = target;
    pending = pending.filter(({ start, distance }) => {
      if (now - start >= wheelDuration) return false;
      position -= distance * wheelRemainder(now - start);
      return true;
    });
    area.scrollTop = position;
    lastTop = area.scrollTop;
    paint();
    if (pending.length) frame = requestAnimationFrame(advance);
    else cancel();
  }

  function wheel(event: WheelEvent) {
    if (!event.cancelable || event.defaultPrevented || event.ctrlKey || event.metaKey ||
        event.shiftKey || !event.deltaY || Math.abs(event.deltaX) > Math.abs(event.deltaY)) return cancel();

    // Preserve native pixel gestures and their momentum, including diagonal input.
    const now = performance.now();
    if (event.deltaMode === WheelEvent.DOM_DELTA_PIXEL &&
        (now < preciseUntil || Math.abs(event.deltaY) < 12 || event.deltaX !== 0)) {
      preciseUntil = now + 100;
      return cancel();
    }
    const limit = area.scrollHeight - area.clientHeight;
    if (limit <= 0) return cancel();
    const unit = event.deltaMode === WheelEvent.DOM_DELTA_PAGE ? area.clientHeight
      : event.deltaMode === WheelEvent.DOM_DELTA_LINE ? parseFloat(getComputedStyle(area).lineHeight) || 16 : 1;
    const delta = event.deltaY * unit;
    event.preventDefault();
    if (!frame || area.scrollTop !== lastTop || (target - lastTop) * delta < 0) {
      cancel();
      target = lastTop = area.scrollTop;
    }
    const next = Math.max(0, Math.min(limit, target + delta));
    if (next === target) return;
    pending.push({ start: now, distance: next - target });
    target = next;
    if (!frame) {
      window.addEventListener('pointerdown', cancel, true);
      window.addEventListener('keydown', cancel, true);
      frame = requestAnimationFrame(advance);
    }
  }

  area.addEventListener('wheel', wheel, { passive: false });
  return () => {
    cancel();
    area.removeEventListener('wheel', wheel);
  };
}

export function bindScrollMotion(area: HTMLElement,
  start: () => { scroll: () => void; dispose: () => void }) {
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  let stop: (() => void) | undefined;
  function sync() {
    stop?.();
    stop = undefined;
    if (reduced.matches) return;
    const effect = start();
    const stopWheel = bindImagePromptWheel(area, effect.scroll);
    area.addEventListener('scroll', effect.scroll, { passive: true });
    stop = () => {
      stopWheel();
      area.removeEventListener('scroll', effect.scroll);
      effect.dispose();
    };
  }
  sync();
  reduced.addEventListener('change', sync);
  return () => {
    reduced.removeEventListener('change', sync);
    stop?.();
  };
}
