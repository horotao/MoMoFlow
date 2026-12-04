export const OPEN_MODAL_SELECTOR =
  'dialog[open], [role="dialog"]:not([hidden]):not([aria-hidden="true"]):not([data-state="closed"]), [role="alertdialog"]:not([hidden]):not([aria-hidden="true"]):not([data-state="closed"])';

export const OPEN_OVERLAY_SELECTOR =
  `${OPEN_MODAL_SELECTOR}, [role="menu"]:not([hidden]):not([aria-hidden="true"]):not([data-state="closed"]), [role="listbox"]:not([hidden]):not([aria-hidden="true"]):not([data-state="closed"])`;

export const OVERLAY_CONTAINER_SELECTOR = 'dialog[open], [role="dialog"], [role="alertdialog"], [role="menu"], [role="listbox"]';

type QueryRoot = Pick<ParentNode, 'querySelector'>;
type FocusTarget = {
  isConnected?: boolean;
  tagName?: string;
  focus?: (options?: FocusOptions) => void;
};

export function hasOpenCanvasModal(root: QueryRoot = document): boolean {
  return Boolean(root.querySelector(OPEN_MODAL_SELECTOR));
}

export function hasOpenCanvasOverlay(root: QueryRoot = document): boolean {
  return Boolean(root.querySelector(OPEN_OVERLAY_SELECTOR));
}

export function isInsideCanvasOverlay(target: EventTarget | null): boolean {
  return typeof Element !== 'undefined' && target instanceof Element && Boolean(target.closest(OVERLAY_CONTAINER_SELECTOR));
}

function isRestorableFocusTarget(target: FocusTarget | null | undefined): target is FocusTarget & { focus: (options?: FocusOptions) => void } {
  if (!target || typeof target.focus !== 'function') return false;
  if (target.isConnected === false) return false;
  const tag = target.tagName?.toUpperCase();
  if (tag === 'BODY' || tag === 'HTML') return false;
  return true;
}

/** Restore focus to the previous interactive control, skipping disconnected or document.body fallbacks. */
export function restoreFocusSafely(previous: FocusTarget | null | undefined, fallback?: FocusTarget | null): boolean {
  if (isRestorableFocusTarget(previous)) {
    previous.focus({ preventScroll: true });
    return true;
  }
  if (fallback && typeof fallback.focus === 'function' && fallback.isConnected !== false) {
    fallback.focus({ preventScroll: true });
    return true;
  }
  return false;
}
