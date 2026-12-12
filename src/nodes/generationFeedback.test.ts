import test from 'node:test';
import assert from 'node:assert/strict';
import { createGenerationFeedback } from './generationFeedback.ts';
import { describeFailure } from './generationFailure.ts';
import type { PreviewTask } from './taskQueue.ts';

test('failure copy preserves provider instructions, identifiers and partial text results', () => {
  const failure = describeFailure('audio', '请求超时。请先核对任务编号 abc。');
  assert.equal(failure.title, '请求超时');
  assert.equal(failure.advice, '请先核对任务编号 abc。');
  assert.equal(describeFailure('image', 'content_policy_violation').title, '内容被拦截');
  assert.equal(describeFailure('video', 'unknown abc').reason, 'unknown abc');
  assert.equal(describeFailure('text', '1 份成功，1 份失败。\n第 2 份：超时').reason, '第 2 份：超时');
});

test('cancel restores a failure, clearing only removes the row, and stale completions cannot overwrite success', () => {
  const feedback = createGenerationFeedback();
  const controller = new AbortController();
  feedback.fail('node', 'video', 'model', '失败');
  const previous = feedback.notice('node');
  const finish = feedback.begin('node', 'video', 'model', controller.signal, () => controller.abort());
  feedback.getTasks()[0].cancel?.();
  assert.equal(feedback.getTasks()[0].state, 'failed');
  feedback.remove();
  assert.equal(feedback.getTasks().length, 0);
  assert.deepEqual(feedback.notice('node'), previous);
  feedback.begin('node', 'video', 'model', new AbortController().signal, () => {})('done');
  finish('failed', 'late response');
  assert.equal(feedback.notice('node'), undefined);
});

test('image retry replaces only its own failure and cancellation restores the count', () => {
  const feedback = createGenerationFeedback();
  const first: PreviewTask = { id: 'a', nodeId: 'node', batchId: 'batch', model: 'model',
    state: 'Failed', error: 'first', createdAt: 0, started: 0, progress: 0 };
  const second = { ...first, id: 'b', error: 'second' };
  const retry: PreviewTask = { ...first, id: 'c', batchId: 'retry', retryOf: 'a', state: 'Running' };
  feedback.syncImages([], [first, second]);
  assert.equal(feedback.imageFailure('a', [retry]), undefined);
  assert.equal(feedback.imageFailure('b', [retry])?.reason, 'second');
  feedback.syncImages([retry], [{ ...retry, state: 'Cancelled' }]);
  assert.equal(feedback.imageFailure('a', [])?.reason, 'first');
  feedback.rejectRetry(first, '输入已变化');
  assert.equal(feedback.imageFailure('a', [])?.reason, '输入已变化');
  feedback.syncImages([retry], [{ ...retry, state: 'Done' }]);
  assert.equal(feedback.imageFailure('a', []), undefined);
  assert.equal(feedback.notice('node')?.failure.reason, 'second');
  feedback.syncImages([], [{ ...first, id: 'd', batchId: 'fresh', state: 'Done' }]);
  assert.equal(feedback.notice('node'), undefined);
});

test('technique repetitions have separate queue rows, cancellation and progress', () => {
  const feedback = createGenerationFeedback(), parent = new AbortController();
  const jobs = feedback.beginTechnique('tech', '示例', 'image', 3, parent.signal);
  jobs[0].progress(30);
  feedback.getTasks()[1].cancel?.();
  assert.equal(feedback.getTasks()[0].progress, 30);
  assert.equal(feedback.getTasks()[2].queued, true);
  assert.ok(jobs[1].signal.aborted && !jobs[0].signal.aborted);
  jobs[0].finish('done');
  parent.abort();
  assert.deepEqual(feedback.getTasks().map(task => task.state), ['done', 'cancelled', 'cancelled']);
});
