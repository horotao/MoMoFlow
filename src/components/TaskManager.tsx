import { LessonRunContext, useLessonFraction } from './nodecademy/lessonRun';
import { useContext, memo, useState, useSyncExternalStore } from 'react';
import { clearFinishedTasks, isActiveTask, modelTaskLabel, type PreviewTask, type TaskState } from '../nodes/taskQueue';
import { startCanvasComposerRun } from '../nodes/canvasComposerRun';
import { requestCanvasRun } from '../nodes/selectionGeneration';
import { TaskQueue, type QueueTask } from './TaskQueue';
import { useModelTaskStore, useModelTasks } from './useModelTasks';

const queueStates: Record<TaskState, QueueTask['state']> = {
  Queued: 'queued', Running: 'running', Done: 'done',
  Failed: 'failed', TimedOut: 'timeout', Cancelled: 'cancelled',
};

type Props = {
  onFocus: (id: string) => void;
  onRetry: (task: PreviewTask) => void;
};

export const TaskManager = memo(function TaskManager({ onFocus, onRetry }: Props) {
  const lesson = useContext(LessonRunContext);
  const fraction = useLessonFraction(lesson);
  const images = useModelTasks();
  const store = useModelTaskStore();
  const { feedback } = store;
  const composers = useSyncExternalStore(feedback.subscribe, feedback.getTasks);
  const [expanded, setExpanded] = useState(false);
  const rows: (QueueTask & { nodeId: string; createdAt: number })[] = [];
  const activeImages = images.filter(isActiveTask);
  for (const task of images) {
    const failure = feedback.imageFailure(task.id, activeImages);
    if (!failure && (task.state === 'Failed' || task.state === 'TimedOut')) continue;
    rows.push({ id: task.id, nodeId: task.nodeId, createdAt: task.createdAt, label: modelTaskLabel(task),
      detail: task.model, progress: task.progress, state: queueStates[task.state], notice: task.notice, error: task.error, failure });
  }
  for (const task of composers) {
    if (activeImages.some(image => image.nodeId === task.nodeId)) continue;
    rows.push({ ...task, state: task.queued ? 'queued' : task.state, progress: task.state === 'done' ? 100 : task.progress ?? 0,
      notice: task.state === 'running' && !task.technique ? '运行中' : undefined });
  }
  if (lesson?.generation) rows.push({ id: lesson.id, nodeId: lesson.id, label: lesson.label, createdAt: lesson.generation.startedAt,
    progress: fraction * 100, state: 'running' });
  rows.reverse().sort((a, b) => b.createdAt - a.createdAt);
  function cancel(id: string) {
    if (lesson?.id === id) return lesson.cancel();
    const composer = composers.find(item => item.id === id);
    if (composer) return composer.cancel?.();
    store.update(all => all.map(task => task.id === id && isActiveTask(task)
      ? { ...task, state: 'Cancelled', notice: undefined } : task));
  }
  function retry(id: string) {
    const image = images.find(item => item.id === id);
    if (image && !isActiveTask(image)) return onRetry(image);
    const composer = composers.find(item => item.id === id);
    if (composer && composer.state !== 'running') {
      if (composer.technique) startCanvasComposerRun('technique', composer.nodeId, 1);
      else requestCanvasRun([composer.nodeId]);
    }
  }
  return <div className="canvas-task-queue nodrag nopan nowheel" onKeyDown={event => event.stopPropagation()}>
    <TaskQueue tasks={rows} expanded={expanded} onExpandedChange={setExpanded}
      canClear={clearFinishedTasks(images).length < images.length || composers.some(task => task.state !== 'running')}
      onClear={() => { store.update(clearFinishedTasks); feedback.remove(); }}
      onCancel={cancel}
      onRemove={id => {
        store.update(all => all.filter(task => task.id !== id || isActiveTask(task)));
        feedback.remove(id);
      }}
      onFocus={id => { const task = rows.find(item => item.id === id); if (task) onFocus(task.nodeId); }}
      onRetry={retry} />
  </div>;
});
