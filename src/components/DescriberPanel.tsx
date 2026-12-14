import { useWorkflowExecution } from './useWorkflowExecution';
import { useCanvasImageUpscale } from '../nodes/useCanvasImageUpscale';
import { ExecutionProblem, isModelNode } from '../nodes/executionGraph';
import { apimartExtMarkupError } from '../nodes/sunburst';
import { composerModelId } from '../nodes/imageComposerSettings';
import { klingImageModel } from '../nodes/klingImage';
import { midjourneyVariationEvent, type MidjourneyVariationChoice } from '../nodes/midjourney';
import { buildMidjourneyVariation, revealImageOutput } from '../nodes/imageQuickActions';
import { useCallback, useEffect } from 'react';
import { flushSync } from 'react-dom';
import { useReactFlow, useStoreApi } from '@xyflow/react';
import { TaskManager } from './TaskManager';
import { useModelTaskStore } from './useModelTasks';
import type { PreviewTask } from '../nodes/taskQueue';
import { isCanvasImageNode, isCanvasTextNode, isNodeLocked, isSunburstNode } from '../nodes/types';
import type { AppNode } from '../nodes/types';
import { imageModelBranches } from '../nodes/imageModelBranches';
import { startCanvasComposerRun } from '../nodes/canvasComposerRun';
import { canvasRunSelectionEvent, generationNodes, maxSelectionGenerationNodes, runGenerationSelection, selectedGenerationNodes } from '../nodes/selectionGeneration';
import { useCanvasNotifications } from './CanvasNotificationsContext';

function executionErrorDetails(error: unknown) {
  const reason = error instanceof ExecutionProblem ? error.reason : error instanceof Error ? error.message : undefined;
  const unsupportedMarkup = reason === apimartExtMarkupError;
  return {
    reason, unsupportedMarkup,
    description: unsupportedMarkup
      ? 'APIMart 的 GPT Image 2.6 EXT 无法读取标注。请改用标准版或 OpenAI 官方渠道。'
      : reason || '未能获取具体原因，请重试。',
  };
}

export function DescriberPanel({ onImageGenerated }: { onImageGenerated?: (prompt: string) => Promise<void> }) {
  const flow = useReactFlow<AppNode>();
  const canvas = useStoreApi();
  const { setNodes, setEdges, getNodes, getEdges, getNode, getNodesBounds, setCenter } = flow;
  const taskStore = useModelTaskStore();
  const execution = useWorkflowExecution(onImageGenerated);
  const { show: showNotice, dismissByPrefix } = useCanvasNotifications();
  const clearSelectionErrors = useCallback(() => dismissByPrefix('selection-run:'), [dismissByPrefix]);
  const focusNode = useCallback((id: string) => {
    if (!getNodes().some(node => node.id === id)) return;
    const { x, y, width, height } = getNodesBounds([id]);
    setNodes(nodes => nodes.map(node => ({ ...node, selected: node.id === id })));
    void setCenter(x + width / 2, y + height / 2, { zoom: .8, duration: 300 });
  }, [getNodes, getNodesBounds, setNodes, setCenter]);
  const reportError = useCallback((id: string, error: unknown, source: 'model' | 'selection') => {
    const node = getNode(id);
    const { reason, unsupportedMarkup, description } = executionErrorDetails(error);
    const inline = node && isCanvasImageNode(node) && !taskStore.getSnapshot().some(task =>
      task.nodeId === id && (task.state === 'Running' || task.state === 'Queued'));
    if (inline) taskStore.feedback.fail(id, 'image', node.data.label || 'Image', description);
    if (unsupportedMarkup) showNotice({ kind: 'model-markup', description });
    else if (source === 'model') showNotice({ kind: 'model-run', description });
    else if (!inline) showNotice({ kind: 'selection-run', key: reason ?? '', description });
  }, [getNode, taskStore, showNotice]);
  const { retry: retryUpscale, toolbar: upscaleToolbar } = useCanvasImageUpscale(execution, reportError);
  const runImage = useCallback((ids: string[], existingImagesOnly = false) => {
    const node = ids.length === 1 ? getNode(ids[0]) : undefined;
    const quantity = (node && isSunburstNode(node) ? node.data.composer?.quantity : undefined) ?? taskStore.getRuns();
    const branches = node && isCanvasImageNode(node) && isModelNode(node) && !isNodeLocked(node)
      ? imageModelBranches(node, getNodes(), getEdges(), id => getNodesBounds([id])) : undefined;
    if (!node || !branches) return execution.current?.run(ids, quantity, undefined, { existingImagesOnly });
    return execution.current?.run(ids, quantity, undefined, {
      existingImagesOnly,
      additions: {
        sourceId: node.id, graph: branches,
        publish: () => flushSync(() => {
          setNodes(current => [...current, ...branches.nodes]);
          setEdges(current => [...current, ...branches.edges]);
        }),
      },
    });
  }, [execution, getNode, getNodes, getEdges, getNodesBounds, setNodes, setEdges, taskStore]);
  useEffect(() => {
    const run = (event: Event) => {
      const detail = (event as CustomEvent<string | string[]>).detail;
      const ids = Array.isArray(detail) ? detail : [detail];
      try {
        void runImage(ids);
        clearSelectionErrors();
      } catch (error) {
        reportError(ids[0], error, 'model');
        if (error instanceof ExecutionProblem) focusNode(getNode(error.nodeId) ? error.nodeId : ids[0]);
      }
    };
    window.addEventListener('describer-run', run);
    window.addEventListener('sunburst-run', run);
    return () => { window.removeEventListener('describer-run', run); window.removeEventListener('sunburst-run', run); };
  }, [getNode, runImage, focusNode, reportError, clearSelectionErrors]);
  useEffect(() => {
    const vary = (event: Event) => {
      const choice = (event as CustomEvent<MidjourneyVariationChoice>).detail;
      const source = flow.getNode(choice.sourceNodeId);
      if (!execution.current || !source || !isCanvasImageNode(source) || isNodeLocked(source)
        || (source.parentId && isNodeLocked(flow.getNode(source.parentId)))) return;
      try {
        const occupied = flow.getNodes().filter(node => !node.hidden && node.type !== 'canvas-group')
          .map(node => flow.getNodesBounds([node.id]));
        const { node, edge, variation, position, size } = buildMidjourneyVariation(source, choice, flow.getNodesBounds([source.id]), occupied);
        void execution.current.run([node.id], 1, undefined, {
          variation,
          additions: {
            sourceId: source.id, graph: { nodes: [node], edges: [edge] },
            publish: () => flushSync(() => {
              flow.setNodes(nodes => [...nodes.map(item => item.selected ? { ...item, selected: false } : item), node]);
              flow.setEdges(edges => [...edges, edge]);
            }),
          },
        });
        const root = canvas.getState().domNode;
        root?.focus({ preventScroll: true });
        if (root) revealImageOutput(flow, root, position.x, size.width);
        clearSelectionErrors();
      } catch (error) {
        showNotice({ kind: 'model-run', description: executionErrorDetails(error).description });
      }
    };
    window.addEventListener(midjourneyVariationEvent, vary);
    return () => window.removeEventListener(midjourneyVariationEvent, vary);
  }, [execution, flow, canvas, clearSelectionErrors, showNotice]);
  useEffect(() => {
    const selectedRuns = new Map<string, Promise<boolean>>();
    let disposed = false;
    const runSelection = (event: Event) => {
      const ids = (event as CustomEvent<string[] | undefined>).detail;
      const nodes = getNodes();
      const targets = ids ? generationNodes(nodes.filter(node => ids.includes(node.id))) : selectedGenerationNodes(nodes);
      if (!targets.length || targets.length > maxSelectionGenerationNodes) return;
      if (targets.every(node => selectedRuns.has(node.id))) return;
      clearSelectionErrors();
      void runGenerationSelection(targets.map(node => node.id), getEdges(), async id => {
        const node = getNode(id);
        if (disposed || !node || node.hidden || isNodeLocked(node)) return false;
        try {
          if (isCanvasTextNode(node)) return Boolean(await startCanvasComposerRun('text', id));
          if (node.type === 'technique' || node.type === 'video' || node.type === 'audio') return Boolean(await startCanvasComposerRun(node.type, id));
          if (!isModelNode(node)) return false;
          return Boolean(await runImage([id], true));
        } catch (error) {
          reportError(id, error, 'selection');
          return false;
        }
      }, selectedRuns);
    };
    window.addEventListener(canvasRunSelectionEvent, runSelection);
    return () => {
      disposed = true;
      window.removeEventListener(canvasRunSelectionEvent, runSelection);
    };
  }, [getNodes, getEdges, getNode, runImage, clearSelectionErrors, reportError]);
  const retryTask = useCallback((task: PreviewTask) => {
    const node = getNodes().find((item) => item.id === task.nodeId);
    if (!node || !isModelNode(node) || node.data.locked) return;
    if (task.upscale) return retryUpscale(task);
    try {
      const count = !task.midjourneyVariation && isCanvasImageNode(node) && composerModelId(node.data) === klingImageModel
        ? task.klingImageRequest?.count ?? node.data.composer.quantity : 1;
      void execution.current?.run([task.nodeId], count, task.seedreamGroup?.imageId, {
        variation: task.midjourneyVariation, retry: { taskId: task.id, batchBinding: task.batchBinding },
      });
      clearSelectionErrors();
    } catch (error) {
      const { description, unsupportedMarkup } = executionErrorDetails(error);
      if (isCanvasImageNode(node)) taskStore.feedback.rejectRetry(task, description);
      showNotice({ kind: unsupportedMarkup ? 'model-markup' : 'model-retry', description });
    }
  }, [getNodes, execution, clearSelectionErrors, taskStore, showNotice, retryUpscale]);
  return <><TaskManager onRetry={retryTask} onFocus={focusNode} />{upscaleToolbar}</>;
}
