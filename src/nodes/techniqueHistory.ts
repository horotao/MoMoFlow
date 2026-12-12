import { candidates, internalTextSteps, type Slot } from '../components/technique/model.ts';
import { techniqueModelName } from '../components/technique/techniqueSummary.ts';
import type { TechniqueData } from './technique.ts';
import type { Value, bindings } from './techniqueRun.ts';
import { isCanvasImageNode, isCanvasTextNode, isImageGeneratorNode, type AppNode, type FileAsset } from './types.ts';
import { hasImageDimensions } from './canvasImageGeometry.ts';
import { textReferenceEdges } from './textReferences.ts';
import { isImageInputHandle } from './connectionRules.ts';
import { composerAspectRatio, composerModelId } from './imageComposerSettings.ts';
import { imageRunEstimates } from '../components/image-prompt-node/imagePromptModels.ts';

export type ViewItem = {
  id: string;
  name: string;
  kind?: Slot['kind'];
  value?: string;
  imageRatio?: string;
  model?: string;
  vision?: { instruction: string; imageIds: string[] };
  generation?: { id: string; startedAt: number; estimatedSeconds: number };
  state?: 'pending' | 'running' | 'failed' | 'skipped' | 'unavailable';
};
export type WorkflowView = {
  label: string;
  inputs: ViewItem[];
  internal: ViewItem[];
  outputs: ViewItem[];
  edges: { id: string; source: string; target: string }[];
};
export type TechniqueRun = {
  id: string;
  startedAt: number;
  status: 'running' | 'done' | 'failed';
  order: string[];
  done: number;
  view: WorkflowView;
};

function imageRatio(value?: Value) {
  if (typeof value === 'object' && value.kind === 'image' && hasImageDimensions(value))
    return `${value.width}:${value.height}`;
}

function requestedRatio(node?: AppNode) {
  return node && isCanvasImageNode(node) ? composerAspectRatio(node.data) : undefined;
}

// Keep only what was displayed, never an executable copy with its entire media history.
// Retain the wiring and names so editing a technique cannot change an earlier run.
export function exampleView(data: TechniqueData): WorkflowView {
  const { graph, label, inputs, outputs } = data;
  const textSteps = new Set(internalTextSteps(data));
  const { edges, content } = candidates(graph.nodes, graph.edges);
  const byId = new Map(graph.nodes.map(node => [node.id, node]));
  const exposed = new Set([...inputs, ...outputs].map(slot => slot.id));
  const item = ({ id, name, kind, presets }: Slot): ViewItem => {
    const value = presets[0];
    const node = byId.get(id);
    const asset = kind === 'image' && isImageGeneratorNode(node)
      ? node.data.results?.find(result => result.url === value) : undefined;
    const ratio = kind === 'image' ? imageRatio(asset) ?? requestedRatio(node) : undefined;
    return { id, name, kind, value, imageRatio: ratio };
  };
  return {
    label,
    edges: edges.map(({ id, source, target }) => ({ id, source, target })),
    inputs: inputs.map(item),
    outputs: outputs.map(slot => {
      const node = byId.get(slot.id);
      return { ...item(slot), model: node && techniqueModelName(node) };
    }),
    internal: graph.nodes.filter(node => !exposed.has(node.id)).map(node => {
      const slot = content.get(node.id);
      if (isCanvasTextNode(node) && textSteps.has(node)) {
        const imageIds = textReferenceEdges(node.id, edges)
          .filter(edge => isImageInputHandle(edge.targetHandle)).map(edge => edge.source);
        // Store IDs, so a run always resolves its own images after reload or a preset change.
        return {
          id: node.id,
          name: node.data.label || (imageIds.length ? '图像转文本' : '文本生成'),
          kind: 'text' as const,
          model: techniqueModelName(node),
          vision: imageIds.length ? { instruction: node.data.textComposer.prompt, imageIds } : undefined,
          value: !imageIds.length || node.data.text.trim() ? slot?.presets[0] : undefined,
        };
      }
      if (slot) return item(slot);
      const empty = { id: node.id, name: String(node.data.label || node.type) };
      return isCanvasImageNode(node)
        ? { ...empty, kind: 'image' as const, imageRatio: requestedRatio(node) }
        : empty;
    }),
  };
}

const content = (value?: Value) => typeof value === 'string' ? value : value?.url;
export function startRun(data: TechniqueData, inputs: ReturnType<typeof bindings>, order: string[]): TechniqueRun {
  const view = exampleView(data);
  const pending = new Set(order);
  const reset = (item: ViewItem): ViewItem => {
    if (!pending.has(item.id)) return item;
    const node = data.graph.nodes.find(n => n.id === item.id);
    return { ...item, value: undefined, imageRatio: requestedRatio(node), state: item.id === order[0] ? 'running' : 'pending' };
  };
  view.inputs = view.inputs.map(item => {
    const value = inputs.find(input => input.slot.id === item.id)?.value;
    return { ...item, value: content(value), imageRatio: imageRatio(value) };
  });
  view.internal = view.internal.map(reset);
  view.outputs = view.outputs.map(reset);
  return { id: crypto.randomUUID(), startedAt: Date.now(), status: 'running', done: 0, order, view };
}

function changeSteps(run: TechniqueRun, change: (item: ViewItem) => ViewItem) {
  const { view } = run;
  return { ...view, internal: view.internal.map(change), outputs: view.outputs.map(change) };
}

// Attach timing only to the live preview. Opening it midway resumes the canvas animation.
export function livePreview(data: TechniqueData, run: TechniqueRun, startedAt: number): TechniqueRun {
  const id = run.order[run.done];
  if (!id || run.status !== 'running') return run;
  const node = data.graph.nodes.find(n => n.id === id);
  const estimatedSeconds = node && isCanvasImageNode(node)
    ? imageRunEstimates[composerModelId(node.data)] ?? 25
    : node?.type === 'video' ? 120 : node?.type === 'audio' ? 90 : 20;
  const generation = { id: run.id + ':' + id, startedAt, estimatedSeconds };
  return { ...run, view: changeSteps(run, item => item.id === id ? { ...item, generation } : item) };
}

export function finishStep(run: TechniqueRun, result: Value): TechniqueRun {
  const done = run.done + 1;
  const view = changeSteps(run, item => {
    if (item.id === run.order[run.done]) {
      return {
        ...item,
        state: undefined,
        kind: typeof result === 'string' ? 'text' : result.kind,
        value: content(result),
        imageRatio: imageRatio(result) ?? item.imageRatio,
      };
    }
    return item.id === run.order[done] ? { ...item, state: 'running' } : item;
  });
  return { ...run, done, view, status: done === run.order.length ? 'done' : 'running' };
}

export function failRun(run: TechniqueRun): TechniqueRun {
  return { ...run, status: 'failed', view: changeSteps(run, item => item.state
    ? { ...item, state: item.state === 'running' ? 'failed' : 'skipped' } : item) };
}

// Pre-history projects have no reliable batch identity. Show the currently connected
// values as such, without inferring a run from independently selected result indexes.
export function canvasView(run: TechniqueRun, outputs: Map<string, Value>): WorkflowView {
  return changeSteps(run, item => {
    if (!item.state) return item;
    const result = outputs.get(item.id);
    const value = content(result);
    return { ...item, value, imageRatio: imageRatio(result), state: value ? undefined : 'unavailable' };
  });
}

export function mapRunMedia(run: TechniqueRun, map: (asset: FileAsset) => FileAsset): TechniqueRun {
  function visit(item: ViewItem) {
    const { kind, value, id, name } = item;
    if (!kind || kind === 'text' || !value) return item;
    const url = map({ id: run.id + '-' + id, kind, name, url: value }).url;
    return url === value ? item : { ...item, value: url };
  }
  return { ...run, view: { ...changeSteps(run, visit), inputs: run.view.inputs.map(visit) } };
}
