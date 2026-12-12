import { describeFailure, type GenerationFailure, type GenerationKind } from './generationFailure.ts';
import type { PreviewTask } from './taskQueue';

type Notice = { id: string; failure: GenerationFailure };
type ImageNotice = Notice & Pick<PreviewTask, 'nodeId' | 'batchId' | 'batchBinding'>;
export type ComposerTask = {
  id: string;
  nodeId: string;
  label: string;
  createdAt: number;
  state: 'running' | 'done' | 'failed' | 'cancelled';
  failure?: GenerationFailure;
  cancel?: () => void;
  local?: boolean;
  progress?: number;
  technique?: boolean;
  queued?: boolean;
};

function replaces(task: PreviewTask, old: ImageNotice) {
  if (task.retryOf) return task.retryOf === old.id;
  if (task.nodeId !== old.nodeId || task.batchId === old.batchId) return false;
  const binding = task.batchBinding;
  return !binding || (old.batchBinding?.batch === binding.batch && old.batchBinding.item === binding.item);
}

// Keep composer runs out of the image workflow scheduler and canvas history.
export function createGenerationFeedback() {
  let tasks: ComposerTask[] = [];
  const notices = new Map<string, Notice>();
  const imageFailures = new Map<string, ImageNotice>();
  const listeners = new Set<() => void>();
  const publish = () => listeners.forEach(listener => listener());

  function record(task: ComposerTask) {
    tasks = [...tasks.filter(item => item.nodeId !== task.nodeId), task];
    if (task.failure) notices.set(task.nodeId, { id: task.id, failure: task.failure });
    else if (task.state === 'done') notices.delete(task.nodeId);
    publish();
  }

  function fail(nodeId: string, kind: GenerationKind, label: string, message: string) {
    record({ id: crypto.randomUUID(), nodeId, label, createdAt: Date.now(), state: 'failed',
      failure: describeFailure(kind, message) });
  }

  function begin(nodeId: string, kind: GenerationKind, label: string, signal: AbortSignal, cancel: () => void, options?: { local: boolean }) {
    const task = { id: crypto.randomUUID(), nodeId, label, createdAt: Date.now(), ...options };
    const previous = tasks.find(item => item.nodeId === nodeId && item.state === 'failed');
    record({ ...task, state: 'running', cancel });
    function finish(state: 'done' | 'failed' | 'cancelled', message = '') {
      signal.removeEventListener('abort', abort);
      if (!tasks.some(item => item.id === task.id && item.state === 'running')) return;
      if (state === 'cancelled' && previous) return record(previous);
      record({ ...task, state, failure: state === 'failed' ? describeFailure(kind, message) : undefined });
    }
    function abort() { finish('cancelled'); }
    signal.addEventListener('abort', abort, { once: true });
    if (signal.aborted) abort();
    return finish;
  }

  function syncImages(previous: PreviewTask[], next: PreviewTask[]) {
    const states = new Map(previous.map(task => [task.id, task.state]));
    for (const task of next) {
      if (states.get(task.id) === task.state) continue;
      const { id, nodeId, batchId, batchBinding, state } = task;
      if (state !== 'Failed' && state !== 'TimedOut' && state !== 'Done') continue;
      // A later run supersedes earlier failures for this input, never siblings in the same batch.
      for (const old of imageFailures.values()) {
        if (replaces(task, old)) imageFailures.delete(old.id);
      }
      tasks = tasks.filter(item => item.nodeId !== nodeId);
      if (state !== 'Done') {
        const failure = describeFailure('image', task.error || task.notice || '', state === 'TimedOut');
        imageFailures.set(id, { id, nodeId, batchId, batchBinding, failure });
      }
      const latest = [...imageFailures.values()].reverse().find(item => item.nodeId === nodeId);
      if (latest) notices.set(nodeId, latest);
      else notices.delete(nodeId);
      publish();
    }
  }

  return {
    begin, fail, syncImages,
    beginTechnique(nodeId: string, label: string, kind: GenerationKind, count: number, parent: AbortSignal) {
      tasks = tasks.filter(item => item.nodeId !== nodeId);
      notices.delete(nodeId);
      const jobs = Array.from({length: count}, (_, index) => {
        const controller = new AbortController();
        const cancel = () => controller.abort();
        const id = crypto.randomUUID();
        const task: ComposerTask = {id, nodeId, label: count > 1 ? label + ' · ' + (index + 1) + '/' + count : label,
          state: 'running', technique: true, queued: true, createdAt: Date.now(), cancel};
        tasks = [...tasks, task];
        function update(change: Partial<ComposerTask>) {
          tasks = tasks.map(item => item.id === id ? {...item, ...change} : item);
          publish();
        }
        let finished = false;
        function finish(state: 'done' | 'failed' | 'cancelled', message = '') {
          if (finished) return;
          finished = true;
          parent.removeEventListener('abort', cancel);
          const failure = state === 'failed' ? describeFailure(kind, message) : undefined;
          if (failure) notices.set(nodeId, {id, failure});
          update({state, queued: false, failure, cancel: undefined});
        }
        parent.addEventListener('abort', cancel, {once:true});
        controller.signal.addEventListener('abort', () => finish('cancelled'), {once:true});
        if (parent.aborted) cancel();
        let last = -1;
        return {signal: controller.signal, finish, progress(value: number) {
          if (!finished && value !== last) {
            last = value;
            update({queued:false, progress:value});
          }
        }};
      });
      publish();
      return jobs;
    },
    rejectRetry: (task: PreviewTask, message: string) => {
      const old = imageFailures.get(task.id);
      if (!old) return fail(task.nodeId, 'image', task.model, message);
      const notice = { ...old, id: crypto.randomUUID(), failure: describeFailure('image', message) };
      imageFailures.set(task.id, { ...notice, id: task.id });
      notices.set(task.nodeId, notice);
      tasks = [...tasks];
      publish();
    },
    notice: (id: string) => notices.get(id),
    imageFailure: (id: string, active: PreviewTask[]) => {
      const old = imageFailures.get(id);
      if (old && !active.some(task => replaces(task, old))) return old.failure;
    },
    getTasks: () => tasks,
    remove: (id?: string) => {
      tasks = tasks.filter(task => task.state === 'running' || (id && task.id !== id));
      publish();
    },
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
  };
}
