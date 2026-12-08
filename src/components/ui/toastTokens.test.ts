import assert from 'node:assert/strict';
import test from 'node:test';
import {
  applyToastLimit,
  isIndependentToast,
  partitionToasts,
  resolveToastMotion,
  shouldPauseToastOnHover,
  TOAST_TOKENS,
} from './toastTokens.ts';

test('FLORA queue tokens match the expanded top-center specification', () => {
  assert.equal(TOAST_TOKENS.queue.topOffsetPx, 84);
  assert.equal(TOAST_TOKENS.queue.gapPx, 14);
  assert.equal(TOAST_TOKENS.queue.maxVisible, 5);
  assert.equal(TOAST_TOKENS.queue.defaultDurationMs, 4000);
  assert.equal(TOAST_TOKENS.motion.swipeExitMs, 200);
  assert.equal(TOAST_TOKENS.motion.progressFillMs, 500);
});

test('motion specs differentiate A/C, B inner blur-scale, and D viewport timing', () => {
  const basic = resolveToastMotion('basic');
  assert.equal(basic.enterDurationSec, 0.35);
  assert.equal(basic.exitDurationSec, 0.15);
  assert.deepEqual(basic.ease, [0.22, 1, 0.36, 1]);
  assert.equal(basic.hasInnerBlurScale, false);

  const task = resolveToastMotion('task');
  assert.equal(task.enterDurationSec, 0.35);
  assert.equal(task.exitDurationSec, 0.15);
  assert.deepEqual(task.ease, [0.22, 1, 0.36, 1]);
  assert.equal(task.hasInnerBlurScale, true);

  const announcement = resolveToastMotion('announcement');
  assert.equal(announcement.enterDurationSec, 0.35);
  assert.equal(announcement.exitDurationSec, 0.15);
  assert.deepEqual(announcement.ease, [0.22, 1, 0.36, 1]);
  assert.equal(announcement.hasInnerBlurScale, false);

  const viewport = resolveToastMotion('viewport');
  assert.equal(viewport.enterDurationSec, 0.35);
  assert.equal(viewport.exitDurationSec, 0.35);
  assert.deepEqual(viewport.ease, [0, 0, 0.58, 1]);
  assert.equal(viewport.hasInnerBlurScale, false);
});

test('independent viewport notices do not consume queue capacity and are not evicted', () => {
  const items = [
    { id: 'viewport-recovery', variant: 'viewport' as const },
    { id: 'q1', variant: 'basic' as const },
    { id: 'q2', variant: 'basic' as const },
    { id: 'q3', variant: 'task' as const },
    { id: 'q4', variant: 'announcement' as const },
    { id: 'q5', variant: 'basic' as const },
    { id: 'q6', variant: 'basic' as const },
  ];

  assert.equal(isIndependentToast(items[0]), true);
  assert.equal(isIndependentToast(items[1]), false);

  const limited = applyToastLimit(items, 5);
  assert.deepEqual(
    limited.map((item) => item.id),
    ['viewport-recovery', 'q2', 'q3', 'q4', 'q5', 'q6'],
  );

  const { independent, queued } = partitionToasts(items, 5);
  assert.deepEqual(
    independent.map((item) => item.id),
    ['viewport-recovery'],
  );
  assert.deepEqual(
    queued.map((item) => item.id),
    ['q2', 'q3', 'q4', 'q5', 'q6'],
  );
});

test('hover pause applies to regular queue toasts but exempts task results and viewport notices', () => {
  assert.equal(shouldPauseToastOnHover({ variant: 'basic' }), true);
  assert.equal(shouldPauseToastOnHover({ variant: 'announcement' }), true);
  assert.equal(shouldPauseToastOnHover({ variant: 'task', progress: 40 }), true);
  assert.equal(shouldPauseToastOnHover({ variant: 'task' }), false);
  assert.equal(shouldPauseToastOnHover({ variant: 'viewport' }), false);
  assert.equal(shouldPauseToastOnHover({ variant: 'task', pauseOnHover: true }), true);
  assert.equal(shouldPauseToastOnHover({ variant: 'basic', pauseOnHover: false }), false);
});
