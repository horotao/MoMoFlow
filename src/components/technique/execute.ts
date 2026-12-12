import { WorkflowExecution } from '../../nodes/workflowExecution';
import { workflowIO } from '../useWorkflowExecution';
import { createModelTaskStore } from '../useModelTasks';
import { videoRunInput } from '../../nodes/videoRunInput';
import { generateApimartVideo } from '../../nodes/apimartVideoClient';
import { normalizeVideoComposer } from '../../nodes/apimartVideo';
import { generateSunoAudio } from '../../nodes/apimartAudioClient';
import { defaultSunoOptions } from '../../nodes/suno';
import { requestText } from '../../nodes/textGenerationClient';
import { textGenerationInput } from '../../nodes/textGeneration';
import { isCanvasAudio, isCanvasImageNode, isCanvasTextNode, isCanvasVideo } from '../../nodes/types';
import { assetResources, nodeAssetUrls } from '../../nodes/assetResources';
import { prepareTechnique, valueOf, type bindings, type TechniqueOutput } from '../../nodes/techniqueRun';
import { failRun, finishStep, startRun, type TechniqueRun } from '../../nodes/techniqueHistory';
import type { TechniqueData } from '../../nodes/technique';

// Only the final outputs enter the user's graph. Keep intermediate assets alive
// until every consumer has read them and the canvas has adopted its results.
export async function executeTechnique(
  data: TechniqueData,
  inputs: ReturnType<typeof bindings>,
  signal: AbortSignal,
  step: (run: TechniqueRun) => void,
  commit: (values: ReadonlyMap<string, TechniqueOutput>, run: TechniqueRun) => void | Promise<void>
) {
  const { graph, order } = prepareTechnique(data, inputs);
  let run = startRun(data, inputs, order);
  const original = nodeAssetUrls(graph.nodes);
  const release = assetResources.retain(original);
  const completed = new Map<string, TechniqueOutput>();
  const generated = new Set<string>();
  try {
    for (const id of order) {
      signal.throwIfAborted();
      step(run);
      const node = graph.nodes.find((n) => n.id === id)!;
      if (isCanvasImageNode(node)) {
        const store = createModelTaskStore();
        const engine = new WorkflowExecution(graph, store, {
          ...workflowIO,
          patch: (key, patch) => {
            const target = graph.nodes.find((n) => n.id === key);
            if (target) Object.assign(target.data, patch);
          },
        });
        const stop = () => engine.dispose();
        signal.addEventListener('abort', stop, { once: true });
        try {
          if (!(await engine.run([id], 1, undefined, { existingImagesOnly: true }))) {
            const task = store.getSnapshot().find((t) => t.error || t.notice);
            throw new Error(task?.error || task?.notice || '图片生成未完成。');
          }
        } finally {
          signal.removeEventListener('abort', stop);
          engine.dispose();
        }
      } else if (isCanvasTextNode(node)) {
        const request = textGenerationInput(id, graph.nodes, graph.edges);
        const result = await requestText(request, signal, () => {});
        if (!result.text.trim()) throw new Error('未收到文本结果。');
        if (data.outputs.some((slot) => slot.id === id))
          completed.set(id, { ...result, id: crypto.randomUUID(), prompt: request.prompt, createdAt: Date.now() });
        node.data.text = result.text;
        node.data.textHistory = [];
        node.data.activeTextResultId = undefined;
      } else if (isCanvasVideo(node) && node.data.videoComposer) {
        const config = normalizeVideoComposer(node.data.videoComposer);
        const p = videoRunInput(id, config, graph);
        node.data.asset = await generateApimartVideo(
          config,
          p.runPrompt,
          p.mentions,
          p.images,
          p.videos,
          p.audio,
          signal,
          () => {}
        );
        node.data.lastFrame = undefined;
      } else if (isCanvasAudio(node)) {
        const edge = graph.edges.find((e) => e.target === id && e.targetHandle === 'prompt');
        const prompt = edge ? valueOf(graph.nodes.find((n) => n.id === edge.source)) : node.data.audioComposer?.prompt;
        if (typeof prompt !== 'string' || !prompt.trim()) throw new Error('请填写音乐描述。');
        node.data.audioHistory = [];
        await generateSunoAudio(
          prompt,
          node.data.audioComposer?.suno ?? defaultSunoOptions,
          signal,
          () => {},
          () => {},
          (result) => {
            generated.add(result.asset.url);
            node.data.audioHistory?.push(result);
            node.data.activeAudioId = result.id;
          }
        );
      }
      const slot = data.outputs.find((s) => s.id === id);
      const value = valueOf(node);
      if (!value) throw new Error('未收到“' + (slot?.name ?? node.data.label) + '”的结果。');
      if (slot && !completed.has(id)) completed.set(id, value);
      run = finishStep(run, value);
    }
    signal.throwIfAborted();
    step(run);
  } catch (error) {
    run = failRun(run);
    throw error;
  } finally {
    try {
      if (!signal.aborted) await commit(completed, run);
    } finally {
      for (const url of nodeAssetUrls(graph.nodes)) if (!original.has(url)) generated.add(url);
      assetResources.discard(generated);
      release();
    }
  }
}
