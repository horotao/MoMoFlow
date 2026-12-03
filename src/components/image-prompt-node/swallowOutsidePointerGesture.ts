// Prevent the remainder of an outside-dismiss pointer gesture (mousedown/mouseup/click)
// from reaching canvas nodes or controls after a menu/select closes on pointerdown.
export function swallowOutsidePointerGesture(originalEvent?: Event) {
  if (originalEvent) {
    originalEvent.preventDefault();
    originalEvent.stopPropagation();
  }
  const block = (event: Event) => {
    event.preventDefault();
    event.stopPropagation();
  };
  let cleaned = false;
  const cleanup = () => {
    if (cleaned) return;
    cleaned = true;
    window.removeEventListener('mousedown', block, true);
    window.removeEventListener('mouseup', block, true);
    window.removeEventListener('click', block, true);
    window.removeEventListener('pointerup', scheduleCleanup, true);
    window.removeEventListener('pointercancel', cleanup, true);
    window.removeEventListener('blur', cleanup);
  };
  const scheduleCleanup = () => {
    window.setTimeout(cleanup, 0);
  };
  window.addEventListener('mousedown', block, true);
  window.addEventListener('mouseup', block, true);
  window.addEventListener('click', block, true);
  window.addEventListener('pointerup', scheduleCleanup, { capture: true, once: true });
  window.addEventListener('pointercancel', cleanup, { capture: true, once: true });
  window.addEventListener('blur', cleanup, { once: true });
}
