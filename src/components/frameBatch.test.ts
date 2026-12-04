import test from 'node:test';
import assert from 'node:assert/strict';
import { createFrameBatch } from './frameBatch.ts';

function fixture() {
  let id = 0;
  const frames = new Map<number, (now: number) => void>();
  const microtasks: (() => void)[] = [];
  const schedule = createFrameBatch({
    request: callback => { frames.set(++id, callback); return id; },
    cancel: handle => { frames.delete(handle); },
    microtask: callback => { microtasks.push(callback); },
    now: () => 10,
  });
  const frame = (now = 16) => {
    const callbacks = [...frames.values()];
    frames.clear();
    callbacks.forEach(callback => callback(now));
  };
  const microtask = () => { microtasks.splice(0).forEach(callback => callback()); };
  return { schedule, frames, microtasks, frame, microtask };
}

test('all wire measurements precede writes, with one animation frame and timestamp', () => {
  const { schedule, frames, frame } = fixture();
  const events: string[] = [];
  for (const id of ['a', 'b', 'c']) schedule(now => {
    events.push(`read ${id} ${now}`);
    return () => { events.push(`write ${id}`); };
  });
  assert.equal(frames.size, 1);
  frame(32);
  assert.deepEqual(events, ['read a 32', 'read b 32', 'read c 32', 'write a', 'write b', 'write c']);
  assert.equal(frames.size, 0);
});

test('a commit flushes the batch before paint and cancels its redundant animation frame', () => {
  const { schedule, frames, microtasks, frame, microtask } = fixture();
  const events: string[] = [];
  schedule(() => { events.push('read animation'); return () => { events.push('write animation'); }; });
  schedule(() => { events.push('read commit'); return () => { events.push('write commit'); }; }, true);
  schedule(() => { events.push('read commit 2'); return () => { events.push('write commit 2'); }; }, true);
  assert.equal(microtasks.length, 1);
  microtask();
  assert.deepEqual(events, ['read animation', 'read commit', 'read commit 2', 'write animation', 'write commit', 'write commit 2']);
  assert.equal(frames.size, 0);
  frame();
  assert.equal(events.length, 6);
});

test('unmounted or replaced wires cannot measure or write stale geometry', () => {
  const { schedule, frames, frame, microtask } = fixture();
  const events: string[] = [];
  const cancel = schedule(() => { throw new Error('cancelled frame'); });
  cancel();
  assert.equal(frames.size, 0);
  const cancelCommit = schedule(() => { throw new Error('cancelled commit'); }, true);
  cancelCommit();
  microtask();
  const cancelDuringRead = schedule(() => {
    events.push('read');
    return () => { events.push('stale write'); };
  });
  schedule(() => { cancelDuringRead(); return () => { events.push('current write'); }; });
  frame();
  assert.deepEqual(events, ['read', 'current write']);
});

test('ongoing sweep and port animations schedule the next frame without a loop in the current flush', () => {
  const { schedule, frames, frame } = fixture();
  const timestamps: number[] = [];
  let cancelNext: (() => void) | undefined;
  const read = (now: number) => () => {
    timestamps.push(now);
    cancelNext = schedule(read);
  };
  schedule(read);
  frame(16);
  assert.deepEqual(timestamps, [16]);
  assert.equal(frames.size, 1);
  frame(32);
  assert.deepEqual(timestamps, [16, 32]);
  cancelNext?.();
  assert.equal(frames.size, 0);
});

test('viewport measurements are shared within a frame and refreshed on the next frame', () => {
  const { schedule, frame } = fixture();
  const canvasA = {}, canvasB = {};
  let measurements = 0;
  const values: number[] = [];
  const queue = (key: object) => schedule((_now, readOnce) => {
    const value = readOnce(key, () => ++measurements);
    return () => { values.push(value); };
  });
  queue(canvasA); queue(canvasA); queue(canvasB);
  frame();
  assert.deepEqual(values, [1, 1, 2]);
  queue(canvasA);
  frame();
  assert.deepEqual(values, [1, 1, 2, 3]);
});
