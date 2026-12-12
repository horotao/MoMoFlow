import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { assetResources, nodeAssetUrls, techniqueSourceAssetUrls } from '../nodes/assetResources';
import { sameWorkflowSnapshot } from './sameWorkflowSnapshot';
import { workflowSnapshot, WorkflowStorage, type Workflow } from './workflowStorage';

export type WorkflowSaveResult =
  | { state: 'failed'; message: string; retry: () => void }
  | { state: 'clean' };

export function useWorkflowPersistence(storage: WorkflowStorage, workflow: Workflow,
  onSaveResult?: (result: WorkflowSaveResult) => void) {
  const [status, setStatus] = useState('已保存到此浏览器');
  const snapshot = useMemo(() => workflowSnapshot(workflow), [workflow]);
  const [error, setError] = useState('');
  const latest = useRef({ workflow, snapshot });
  // Flow mounts only after storage.load(), so its first render is the baseline.
  // A pristine empty canvas also needs no write until its first real edit.
  const savedSnapshot = useRef(snapshot);
  const assetOwner = useRef(Symbol('pending canvas save'));
  const saving = useRef<Promise<boolean> | null>(null);
  const dirty = useRef(false);
  const failed = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout>>();

  const clearFailure = useCallback(() => {
    if (!failed.current) return;
    failed.current = false;
    onSaveResult?.({ state: 'clean' });
  }, [onSaveResult]);

  const flush = useCallback((): Promise<boolean> => {
    clearTimeout(timer.current);
    if (saving.current) return saving.current;
    if (sameWorkflowSnapshot(latest.current.snapshot, savedSnapshot.current)) {
      dirty.current = false;
      setError('');
      setStatus('已保存到此浏览器');
      clearFailure();
      return Promise.resolve(true);
    }
    dirty.current = true;
    setStatus('正在保存…');
    const pending = (async () => {
      let failure: Extract<WorkflowSaveResult, { state: 'failed' }> | undefined;
      try {
        while (!sameWorkflowSnapshot(latest.current.snapshot, savedSnapshot.current)) {
          const next = latest.current;
          await storage.save(next.workflow);
          // Advance only after commit. If undo or another edit happened during
          // the write, the loop persists that newer content before reporting saved.
          savedSnapshot.current = next.snapshot;
        }
        dirty.current = false;
        setError('');
        setStatus('已保存到此浏览器');
      } catch (cause) {
        const message = cause instanceof Error && cause.name === 'WorkflowConflictError' ? cause.message
          : cause instanceof Error && cause.name === 'QuotaExceededError'
          ? '浏览器存储空间不足，画布尚未保存。请释放空间后重试。'
          : '画布尚未保存，请重试并保持页面打开。';
        failed.current = true;
        setError(message);
        setStatus('保存失败');
        failure = { state: 'failed', message, retry: () => { void flush(); } };
      } finally { saving.current = null; }
      if (failure) {
        onSaveResult?.(failure);
        return false;
      }
      clearFailure();
      return true;
    })();
    saving.current = pending;
    return pending;
  }, [clearFailure, onSaveResult, storage]);

  useLayoutEffect(() => {
    const previous = latest.current.snapshot;
    latest.current = { workflow, snapshot };
    // Transient selection/measurement updates do not restart a pending save.
    if (sameWorkflowSnapshot(previous, snapshot)) return;
    clearTimeout(timer.current);
    dirty.current = Boolean(saving.current) || !sameWorkflowSnapshot(snapshot, savedSnapshot.current);
    if (!dirty.current) {
      setError('');
      setStatus('已保存到此浏览器');
      clearFailure();
    } else if (!saving.current) {
      setStatus('等待保存…');
      timer.current = setTimeout(() => { void flush(); }, 250);
    }
  }, [workflow, snapshot, clearFailure, flush]);

  useLayoutEffect(() => {
    assetResources.adopt(assetOwner.current, [
      ...nodeAssetUrls(workflow.nodes),
      ...techniqueSourceAssetUrls(workflow.techniqueSources),
    ]);
  }, [workflow.nodes, workflow.techniqueSources]);

  useLayoutEffect(() => {
    const owner = assetOwner.current;
    return () => { clearTimeout(timer.current); assetResources.release(owner); };
  }, []);

  useEffect(() => {
    const save = () => { if (dirty.current) void flush(); };
    const hidden = () => { if (document.visibilityState === 'hidden') save(); };
    const leaving = (event: BeforeUnloadEvent) => {
      if (!dirty.current) return;
      save();
      event.preventDefault();
      event.returnValue = '';
    };
    document.addEventListener('visibilitychange', hidden);
    window.addEventListener('pagehide', save);
    window.addEventListener('beforeunload', leaving);
    return () => {
      document.removeEventListener('visibilitychange', hidden);
      window.removeEventListener('pagehide', save);
      window.removeEventListener('beforeunload', leaving);
    };
  }, [flush]);

  return { status, error, flush, retry: () => { void flush(); } };
}
