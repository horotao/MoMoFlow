import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { AnimatedToast, ToastInput } from './AnimatedToastStack';
import {
  applyToastLimit,
  isIndependentToast,
  shouldPauseToastOnHover,
  TOAST_TOKENS,
} from './toastTokens';

export interface UseAnimatedToastStackOptions {
  initialToasts?: ToastInput[];
  defaultDuration?: number;
  limit?: number;
}

type ToastTimer = {
  signature: string;
  remaining: number;
  deadline: number;
  timer: number | null;
  pauseOnHover: boolean;
};

let idSeed = 0;

function resolveDefaultDuration(input: ToastInput, defaultDuration: number): number {
  if (input.duration !== undefined) return input.duration;
  if (isIndependentToast(input)) return 0;
  if (input.variant === 'task' && input.progress !== undefined) return 0;
  return defaultDuration;
}

function createToast(input: ToastInput, defaultDuration: number): AnimatedToast {
  const independent = isIndependentToast(input);
  return {
    dismissible: !independent,
    ...input,
    duration: resolveDefaultDuration(input, defaultDuration),
    id: input.id ?? `toast-${Date.now()}-${idSeed++}`,
    createdAt: Date.now(),
  };
}

export function useAnimatedToastStack({
  initialToasts = [],
  defaultDuration = TOAST_TOKENS.queue.defaultDurationMs,
  limit,
}: UseAnimatedToastStackOptions = {}) {
  const toastTimers = useRef<Map<string, ToastTimer>>(new Map());
  const hold = useRef({ hovered: false, hidden: false });
  const [toasts, setToasts] = useState<AnimatedToast[]>(() =>
    applyToastLimit(
      initialToasts.map((toast) => createToast(toast, defaultDuration)),
      limit,
    ),
  );

  const dismissToast = useCallback((id: string) => {
    setToasts((current) => current.filter((toast) => toast.id !== id));
  }, []);

  const dismissByPrefix = useCallback((prefix: string) => {
    setToasts((current) => current.filter((toast) => !toast.id.startsWith(prefix)));
  }, []);

  const clearToasts = useCallback(() => {
    setToasts([]);
  }, []);

  const showToast = useCallback(
    (input: ToastInput) => {
      const toast = createToast(input, defaultDuration);
      setToasts((current) => {
        const next = [...current.filter((item) => item.id !== toast.id), toast];
        return applyToastLimit(next, limit);
      });
      return toast.id;
    },
    [defaultDuration, limit],
  );

  const updateToast = useCallback((id: string, patch: Partial<ToastInput>) => {
    setToasts((current) =>
      current.map((toast) => {
        if (toast.id !== id) return toast;
        const merged: AnimatedToast = {
          ...toast,
          ...patch,
          id,
          createdAt: patch.duration === undefined ? toast.createdAt : Date.now(),
        };
        return merged;
      }),
    );
  }, []);

  const runTimer = useCallback(
    (id: string, entry: ToastTimer) => {
      entry.deadline = Date.now() + entry.remaining;
      entry.timer = window.setTimeout(() => {
        toastTimers.current.delete(id);
        dismissToast(id);
      }, entry.remaining);
    },
    [dismissToast],
  );

  const stopTimers = useCallback((mode: 'hover' | 'hidden') => {
    toastTimers.current.forEach((entry) => {
      if (mode === 'hover' && !entry.pauseOnHover) return;
      if (entry.timer === null) return;
      window.clearTimeout(entry.timer);
      entry.timer = null;
      entry.remaining = Math.max(entry.deadline - Date.now(), 0);
    });
  }, []);

  const startTimers = useCallback(() => {
    if (hold.current.hidden) return;
    toastTimers.current.forEach((entry, id) => {
      if (entry.timer !== null) return;
      if (hold.current.hovered && entry.pauseOnHover) return;
      runTimer(id, entry);
    });
  }, [runTimer]);

  useEffect(() => {
    const activeIds = new Set(toasts.map((toast) => toast.id));

    toastTimers.current.forEach((entry, id) => {
      if (!activeIds.has(id)) {
        if (entry.timer !== null) window.clearTimeout(entry.timer);
        toastTimers.current.delete(id);
      }
    });

    toasts.forEach((toast) => {
      const duration = toast.duration ?? defaultDuration;
      const existing = toastTimers.current.get(toast.id);

      if (duration <= 0) {
        if (existing) {
          if (existing.timer !== null) window.clearTimeout(existing.timer);
          toastTimers.current.delete(toast.id);
        }
        return;
      }

      const createdAt = toast.createdAt ?? Date.now();
      const pauseOnHover = shouldPauseToastOnHover(toast);
      const signature = `${createdAt}:${duration}:${pauseOnHover}`;

      if (existing?.signature === signature) {
        return;
      }

      if (existing?.timer !== null && existing?.timer !== undefined) {
        window.clearTimeout(existing.timer);
      }

      const entry: ToastTimer = {
        signature,
        remaining: Math.max(duration - (Date.now() - createdAt), 0),
        deadline: 0,
        timer: null,
        pauseOnHover,
      };
      toastTimers.current.set(toast.id, entry);

      if (!hold.current.hidden && (!hold.current.hovered || !pauseOnHover)) {
        runTimer(toast.id, entry);
      }
    });
  }, [defaultDuration, runTimer, toasts]);

  useEffect(() => {
    const onVisibility = () => {
      hold.current.hidden = document.hidden;
      if (document.hidden) stopTimers('hidden');
      else startTimers();
    };
    hold.current.hidden = document.hidden;
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, [stopTimers, startTimers]);

  useEffect(() => {
    const timers = toastTimers.current;
    return () => {
      timers.forEach((entry) => {
        if (entry.timer !== null) window.clearTimeout(entry.timer);
      });
      timers.clear();
    };
  }, []);

  const pause = useCallback(() => {
    hold.current.hovered = true;
    stopTimers('hover');
  }, [stopTimers]);

  const resume = useCallback(() => {
    hold.current.hovered = false;
    startTimers();
  }, [startTimers]);

  return useMemo(
    () => ({
      toasts,
      showToast,
      updateToast,
      dismissToast,
      dismissByPrefix,
      clearToasts,
      setToasts,
      pause,
      resume,
    }),
    [
      clearToasts,
      dismissByPrefix,
      dismissToast,
      pause,
      resume,
      showToast,
      toasts,
      updateToast,
    ],
  );
}
