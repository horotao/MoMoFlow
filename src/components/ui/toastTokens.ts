export type ToastVariant = 'basic' | 'task' | 'announcement' | 'viewport';

export type ToastStatus =
  | 'plain'
  | 'neutral'
  | 'info'
  | 'success'
  | 'warning'
  | 'error'
  | 'loading'
  | 'target';

export type ToastLayout = 'inline' | 'stacked';

export type ToastPosition =
  | 'top-left'
  | 'top-center'
  | 'top-right'
  | 'bottom-left'
  | 'bottom-center'
  | 'bottom-right';

/**
 * Reusable design tokens for top notifications matching the FLORA motion spec.
 * CSS visual values live in `src/index.css` under `--toast-*`.
 */
export const TOAST_TOKENS = {
  queue: {
    topOffsetPx: 84,
    gapPx: 14,
    maxVisible: 5,
    defaultDurationMs: 4000,
    taskSuccessDurationMs: 2500,
    taskResultDurationMs: 5000,
  },
  motion: {
    enterMs: 350,
    exitMs: 150,
    viewportExitMs: 350,
    swipeExitMs: 200,
    progressFillMs: 500,
    easeStandard: [0.22, 1, 0.36, 1] as const,
    easeViewport: [0, 0, 0.58, 1] as const,
    taskInnerScale: 0.97,
    taskInnerBlurPx: 2,
    swipeDismissOffsetPx: 28,
    swipeDismissVelocityPx: 300,
  },
  cssVars: {
    topOffset: 'var(--toast-top-offset)',
    stackGap: 'var(--toast-stack-gap)',
    maxWidth: 'var(--toast-max-width)',
    minHeight: 'var(--toast-min-height)',
    radius: 'var(--toast-radius)',
    surface: 'var(--toast-surface)',
    border: 'var(--toast-border)',
    divider: 'var(--toast-divider)',
    blur: 'var(--toast-blur)',
    announcementBlur: 'var(--toast-announcement-blur)',
    shadow: 'var(--toast-shadow)',
    foreground: 'var(--toast-foreground)',
    muted: 'var(--toast-muted)',
    progressTrack: 'var(--toast-progress-track)',
    progressFill: 'var(--toast-progress-fill)',
  },
} as const;

export interface ToastMotionSpec {
  enterDurationSec: number;
  exitDurationSec: number;
  swipeExitDurationSec: number;
  ease: readonly [number, number, number, number];
  hasInnerBlurScale: boolean;
}

export function resolveToastMotion(variant: ToastVariant = 'basic'): ToastMotionSpec {
  const isViewport = variant === 'viewport';
  return {
    enterDurationSec: TOAST_TOKENS.motion.enterMs / 1000,
    exitDurationSec: (isViewport ? TOAST_TOKENS.motion.viewportExitMs : TOAST_TOKENS.motion.exitMs) / 1000,
    swipeExitDurationSec: TOAST_TOKENS.motion.swipeExitMs / 1000,
    ease: isViewport ? TOAST_TOKENS.motion.easeViewport : TOAST_TOKENS.motion.easeStandard,
    hasInnerBlurScale: variant === 'task',
  };
}

export function isIndependentToast(toast: { variant?: ToastVariant; independent?: boolean }): boolean {
  return Boolean(toast.independent || toast.variant === 'viewport');
}

export function shouldPauseToastOnHover(toast: {
  variant?: ToastVariant;
  independent?: boolean;
  progress?: number | 'indeterminate';
  pauseOnHover?: boolean;
}): boolean {
  if (typeof toast.pauseOnHover === 'boolean') return toast.pauseOnHover;
  if (isIndependentToast(toast)) return false;
  // Task completion results run on their own independent timer per FLORA spec.
  if (toast.variant === 'task' && toast.progress === undefined) return false;
  return true;
}

export function partitionToasts<T extends { variant?: ToastVariant; independent?: boolean }>(
  toasts: readonly T[],
  maxVisible: number = TOAST_TOKENS.queue.maxVisible,
): { independent: T[]; queued: T[] } {
  const independent: T[] = [];
  const queuedAll: T[] = [];
  for (const toast of toasts) {
    if (isIndependentToast(toast)) independent.push(toast);
    else queuedAll.push(toast);
  }
  const queued = maxVisible > 0 ? queuedAll.slice(-maxVisible) : [];
  return { independent, queued };
}

export function applyToastLimit<T extends { id: string; variant?: ToastVariant; independent?: boolean }>(
  toasts: readonly T[],
  limit?: number,
): T[] {
  if (limit === undefined) return [...toasts];
  if (limit <= 0) return toasts.filter(isIndependentToast);
  const queuedIds = new Set(
    toasts
      .filter((toast) => !isIndependentToast(toast))
      .slice(-limit)
      .map((toast) => toast.id),
  );
  return toasts.filter((toast) => isIndependentToast(toast) || queuedIds.has(toast.id));
}
