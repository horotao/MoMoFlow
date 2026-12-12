import type { Edge } from '@xyflow/react';
import {
  isCanvasTextNode,
  isCanvasVideo,
  isCanvasAudio,
  isFileNode,
  isImageGeneratorNode,
  isImportedCanvasImage,
  type AppNode,
  type FileAsset,
} from '../../nodes/types.ts';
import { activeFileAsset } from '../../nodes/fileCollection.ts';
import { selectedImageResult } from '../../nodes/annotationGraph.ts';
import { resolveTextValue } from '../../nodes/textVariables.ts';
import { composerModelId } from '../../nodes/imageComposerSettings.ts';
import { videoFollowsInputRatio, videoModelId, videoOptions } from '../../nodes/apimartVideo.ts';
import { routedEdges } from '../../nodes/router.ts';
import type { TechniqueData } from '../../nodes/technique.ts';
import { enableTextOutputDefaults, outputModelFields } from './outputModels.ts';
import { grokImageModel } from '../../nodes/grokImage.ts';

export const kindName = { text: '文本', image: '图片', video: '视频', audio: '音频', '3d': '三维模型' };
export const depthMapId = 'depth-map';
export const normalMapId = 'normal-map';
export const isPerceptionMap = (id?: string) => id === normalMapId || id === depthMapId;
// Keep the stored switch key compatible with previously saved techniques.
export const settingName = (key: string) => key === '推理强度' ? '思考强度' : key;
export type Slot = {
  id: string;
  promptFor?: string;
  name: string;
  kind: FileAsset['kind'] | 'text';
  presets: string[];
  description: string;
  optional: boolean;
  placeholder: string;
  settings: string[];
  enabled: string[];
  textSettingsVersion?: 1;
};
export const initialListing = {
  name: '',
  description: '',
  cover: '',
  fill: true,
  coverOutput: '',
};
export type Listing = typeof initialListing;
export const validSlots = (items: Slot[]) => items.length > 0 && items.every((item) => item.name.trim());
export const ready = (listing: Listing) => Boolean(listing.name.trim());
export function outputParameters(node: AppNode) {
  if (isCanvasTextNode(node)) return ['推理强度', '联网搜索'];
  if (isCanvasVideo(node) && node.data.videoComposer) {
    const composer = node.data.videoComposer;
    if (videoModelId(composer) === 'seedance') {
      if (videoOptions(composer).mode === 'edit') return [];
      if (videoFollowsInputRatio(composer, false)) return ['时长'];
    }
    return ['宽高比', '时长'];
  }
  if (!isImageGeneratorNode(node) || isImportedCanvasImage(node)) return [];
  const model = node.type === 'sunburst' ? composerModelId(node.data) : node.type;
  if (model === grokImageModel) return ['宽高比'];
  if (model === 'nano-banana-3') return ['宽高比', '分辨率', '思考', '背景'];
  if (model.startsWith('gpt-image')) return ['宽高比', '分辨率', '质量', '背景', '输出格式'];
  if (model.startsWith('midjourney')) return ['宽高比', '风格化', '多样性', '怪异度'];
  return ['宽高比', '分辨率'];
}
function inlinePrompt(node: AppNode) {
  if (isImageGeneratorNode(node) && !isImportedCanvasImage(node)) {
    if (node.type === 'sunburst' && node.data.composer) return node.data.composer.prompt;
    return 'prompt' in node.data && typeof node.data.prompt === 'string' ? node.data.prompt : '';
  }
  if (isCanvasVideo(node)) return node.data.videoComposer?.prompt ?? '';
  if (isCanvasAudio(node)) return node.data.audioComposer?.prompt ?? '';
  return '';
}
function slot(id: string, name: string, kind: Slot['kind'], value: string): Slot {
  return {
    id,
    name: name.slice(0, 40),
    kind,
    presets: [value],
    description: '',
    optional: false,
    placeholder: '',
    settings: [],
    enabled: [],
  };
}
export function candidates(nodes: AppNode[], connections: Edge[]) {
  const routers = new Set(connections.filter((e) => e.sourceHandle === 'out').map((e) => e.source));
  const edges = routedEdges(connections).filter((e) => e.targetHandle !== 'in' || !routers.has(e.target));
  const inputs: Slot[] = [],
    outputs: Slot[] = [],
    content = new Map<string, Slot>();
  const ids = new Set(nodes.map((n) => n.id));
  const wiredInputs = new Set(edges.map((e) => e.target));
  const supplied = new Set(edges.filter((e) => e.targetHandle === 'prompt').map((e) => e.target));
  // Represent an embedded prompt as a separate source only in the builder graph.
  // This lets a single generator expose its prompt and return its own result.
  for (const node of nodes) {
    const prompt = inlinePrompt(node);
    if (!prompt.trim() || supplied.has(node.id)) continue;
    let id = 'prompt:' + node.id;
    while (ids.has(id)) id += '-';
    ids.add(id);
    const label = node.data.label || (isCanvasVideo(node) ? '视频' : isCanvasAudio(node) ? '音频' : '图片');
    const item = { ...slot(id, label.slice(0, 36) + ' 提示词', 'text', prompt), promptFor: node.id };
    inputs.push(item);
    content.set(id, item);
    edges.push({ id: 'inline:' + id, source: id, target: node.id, targetHandle: 'prompt' });
  }
  const incoming = new Set(edges.map((e) => e.target)),
    outgoing = new Set(edges.map((e) => e.source));
  for (const node of nodes) {
    const asset = isFileNode(node)
      ? activeFileAsset(node.data)
      : isImageGeneratorNode(node)
      ? selectedImageResult(node)
      : isCanvasVideo(node)
      ? node.data.asset
      : isCanvasAudio(node)
      ? (node.data.audioHistory?.find((a) => a.id === node.data.activeAudioId) ?? node.data.audioHistory?.slice(-1)[0])
          ?.asset
      : undefined;
    const value = asset?.url || (node.type === 'text' ? resolveTextValue(node.id, nodes, edges) : '');
    if (!value.trim()) continue;
    const kind = asset?.kind ?? 'text';
    const item = slot(node.id, node.data.label || kindName[kind], kind, value);
    item.settings = [...outputModelFields(node), ...outputParameters(node)];
    content.set(node.id, item);
    const hasTextResult = isCanvasTextNode(node) && Boolean(node.data.text.trim());
    if ((!wiredInputs.has(node.id) || hasTextResult) && outgoing.has(node.id)) inputs.push(item);
    if (incoming.has(node.id) && (!outgoing.has(node.id) || hasTextResult)) {
      enableTextOutputDefaults(item, node);
      outputs.push(item);
    }
  }
  return { inputs, outputs, edges, content };
}
// A connected generator may expose its finished asset or its embedded prompt.
// Selecting one hides the other until the selection is removed.
export function availableInputs(graph: ReturnType<typeof candidates>, selected: Slot[]) {
  const owners = new Map(selected.map((i) => [i.promptFor ?? i.id, i.id]));
  return graph.inputs.filter((i) => {
    const chosen = owners.get(i.promptFor ?? i.id);
    return chosen === undefined || chosen === i.id;
  });
}
function reachableNodes(edges: Edge[], sources: Iterable<string>) {
  const children = new Map<string, string[]>();
  for (const { source, target } of edges) {
    const list = children.get(source) ?? [];
    list.push(target);
    children.set(source, list);
  }
  const reached = new Set(sources);
  for (const id of reached) for (const child of children.get(id) ?? []) reached.add(child);
  return reached;
}
export function reachableOutputs(graph: ReturnType<typeof candidates>, inputs: Slot[]) {
  const inputIds = new Set(inputs.map((i) => i.id));
  const reached = reachableNodes(graph.edges, inputIds);
  return graph.outputs.filter((o) => reached.has(o.id) && !inputIds.has(o.id));
}
// A packaged graph contains only output dependencies. Text outside the paths
// from its inputs supplies a fixed prompt or saved result, never a model call.
export function internalTextSteps({ graph, inputs, outputs }: TechniqueData) {
  const exposed = new Set([...inputs, ...outputs].map(slot => slot.id));
  const reached = reachableNodes(graph.edges, inputs.map(slot => slot.promptFor ?? slot.id));
  return graph.nodes.filter(isCanvasTextNode).filter(node =>
    !node.data.textSource && !exposed.has(node.id) && reached.has(node.id)
  );
}
// Validate only the branches included in the preview. Unrelated unfinished
// nodes elsewhere on the canvas must not block this technique.
export function graphError(graph: ReturnType<typeof candidates>, inputs: Slot[], outputs: Slot[], nodes: AppNode[]) {
  const available = new Set(reachableOutputs(graph, inputs).map((o) => o.id));
  if (outputs.some((o) => !available.has(o.id))) return '请选择与输入相连且已有结果的输出。';
  const parents = new Map<string, string[]>();
  for (const { source, target } of graph.edges) {
    const list = parents.get(target) ?? [];
    list.push(source);
    parents.set(target, list);
  }
  const known = new Set([...nodes.map((n) => n.id), ...graph.content.keys()]);
  const visiting = new Set<string>(),
    done = new Set<string>();
  function visit(id: string): string {
    if (done.has(id)) return '';
    if (visiting.has(id)) return '工作流中存在循环连接，请先断开循环。';
    if (!known.has(id)) return '工作流中有缺失的节点，请检查连接。';
    visiting.add(id);
    for (const parent of parents.get(id) ?? []) {
      const error = visit(parent);
      if (error) return error;
    }
    visiting.delete(id);
    done.add(id);
    return '';
  }
  for (const o of outputs) {
    const error = visit(o.id);
    if (error) return error;
  }
  const unused = inputs.find((i) => !done.has(i.id));
  return unused ? '输入“' + unused.name + '”未连接到所选输出，请选择对应的输出或移除此输入。' : '';
}
// Every affected consumer must still have a source when optional inputs are omitted.
export function canOmit(id: string, inputs: Slot[], edges: Edge[]) {
  const missing = new Set(inputs.filter((i) => i.optional).map((i) => i.id));
  missing.add(id);
  if (!edges.some((e) => e.source === id)) return false;
  return edges
    .filter((e) => e.source === id)
    .every((e) => edges.some((other) => other.target === e.target && !missing.has(other.source)));
}
export const guide = 'https://docs.flora.ai/nodes/technique-builder#step-2-define-inputs';
