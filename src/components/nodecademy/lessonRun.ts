import { createContext, useContext, useEffect, useState } from 'react';
export type LessonRun = {
  id: string; label: string; run: () => void; cancel: () => void; duration: number; text?: string;
  generation: { id: string; startedAt: number; estimatedSeconds: number } | null;
};
export const LessonRunContext = createContext<LessonRun | null>(null);
export function useLessonRun(id: string) {
  const current = useContext(LessonRunContext);
  return current?.id === id ? current : null;
}

// Only the queue and streaming text need ticks. The graph and wire geometry stay stationary.
export function useLessonFraction(run: LessonRun | null) {
  const start = run?.generation?.startedAt;
  const duration = run?.duration;
  const [now, setNow] = useState(0);
  useEffect(() => {
    if (!start) return;
    const timer = window.setInterval(() => setNow(Date.now()), 40);
    return () => clearInterval(timer);
  }, [start]);
  return start && duration ? Math.max(0, Math.min(1, (now - start) / duration)) : 0;
}
