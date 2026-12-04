export type ReadOnce = <T>(key: object, measure: () => T) => T;
type ReadFrame = (now: number, readOnce: ReadOnce) => () => void;
type Clock = {
  request: (callback: (now: number) => void) => number;
  cancel: (id: number) => void;
  microtask: (callback: () => void) => void;
  now: () => number;
};

// Measure every participant before any participant mutates the DOM. Layout
// effects use a microtask so their initial geometry still lands before paint.
export function createFrameBatch(clock: Clock) {
  const pending = new Set<{ read: ReadFrame; active: boolean }>();
  let frame: number | undefined;
  let microtaskPending = false;

  function flush(now: number) {
    if (frame !== undefined) clock.cancel(frame);
    frame = undefined;
    const jobs = [...pending];
    pending.clear();
    const measurements = new Map<object, unknown>();
    const readOnce: ReadOnce = (key, measure) => {
      if (!measurements.has(key)) measurements.set(key, measure());
      return measurements.get(key) as ReturnType<typeof measure>;
    };
    const writes = jobs.map(job => job.active ? job.read(now, readOnce) : undefined);
    jobs.forEach((job, i) => { if (job.active) writes[i]?.(); });
  }

  return (read: ReadFrame, beforePaint = false) => {
    const job = { read, active: true };
    pending.add(job);
    if (beforePaint && !microtaskPending) {
      microtaskPending = true;
      clock.microtask(() => {
        microtaskPending = false;
        flush(clock.now());
      });
    } else if (!microtaskPending && frame === undefined) {
      frame = clock.request(flush);
    }
    return () => {
      job.active = false;
      pending.delete(job);
      if (!pending.size && frame !== undefined) {
        clock.cancel(frame);
        frame = undefined;
      }
    };
  };
}

export const scheduleFrameBatch = createFrameBatch({
  request: callback => requestAnimationFrame(callback),
  cancel: id => cancelAnimationFrame(id),
  microtask: callback => queueMicrotask(callback),
  now: () => performance.now(),
});
