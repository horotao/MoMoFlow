import type { Edge } from '@xyflow/react';
import { selectedAudioAsset } from './audioPreview.ts';
import { selectedImageResult } from './annotationGraph.ts';
import { expectedSourceHandle } from './router.ts';
import { defaultSunburstSettings } from './sunburst.ts';
import { textOutputValue } from './textGeneration.ts';
import { isCanvasBatch, type AppNode, type BatchUpload, type CanvasBatch, type FileAsset } from './types.ts';

export const batchSlots = Array.from({ length: 100 }, (_, i) => `item-${i}`);
export type BatchKind = 'result' | 'text' | 'video' | 'audio';
export const batchLabels = { result: '图片', text: '文本', video: '视频', audio: '音频' };
export function isBatchKind(handle?: string | null): handle is BatchKind {
  return handle === 'result' || handle === 'text' || handle === 'video' || handle === 'audio';
}
export function uploadKind(item: BatchUpload): BatchKind {
  return 'text' in item ? 'text' : item.asset.kind === 'video' || item.asset.kind === 'audio' ? item.asset.kind : 'result';
}

export function batchKind(node: Pick<CanvasBatch, 'id' | 'data'>, edges: Edge[]) {
  const upload = node.data.uploads?.[0];
  if (upload) return uploadKind(upload);
  const handle = edges.find(e => e.target === node.id)?.sourceHandle
    ?? expectedSourceHandle(edges.find(e => e.source === node.id)?.targetHandle);
  return isBatchKind(handle) ? handle : undefined;
}

type Source<T extends AppNode = AppNode> = T extends AppNode ? Pick<T, 'id' | 'type' | 'data'> : never;
function sourceItem(id: string, source?: Source): BatchUpload | undefined {
  if (!source) return;
  if (source.type === 'text' && 'textComposer' in source.data && source.data.textComposer) {
    const text = textOutputValue({ ...source.data, textComposer: source.data.textComposer });
    if (text.trim()) return { id, text };
  }
  let asset: FileAsset | undefined;
  if (source.type === 'sunburst' && 'imageInputs' in source.data) asset = selectedImageResult({ data: source.data });
  if (source.type === 'video' && 'asset' in source.data) asset = source.data.asset;
  if (source.type === 'audio') asset = selectedAudioAsset(source.data);
  if (asset) return { id, asset };
}

export function batchEntries(node: Pick<CanvasBatch, 'id' | 'data'>, nodes: readonly Source[], edges: Edge[]) {
  const incoming = edges.filter(e => e.target === node.id).sort((a, b) => batchSlots.indexOf(a.targetHandle!) - batchSlots.indexOf(b.targetHandle!));
  const connected = incoming.map(edge => {
    const source = nodes.find(n => n.id === edge.source);
    const item = sourceItem(edge.id, source);
    const label = item && 'asset' in item ? item.asset.name : String(source?.data.label || '等待上游');
    return { id: edge.id, edge: edge.id, item, label };
  });
  const entries = [...connected, ...(node.data.uploads ?? []).map(item => ({ id: item.id, edge: undefined, item,
    label: 'asset' in item ? item.asset.name : item.text }))];
  const order = node.data.order;
  if (!order?.length) return entries;
  const rank = new Map(order.map((itemId, index) => [itemId, index]));
  return entries.map((entry, index) => ({ entry, index }))
    .sort((a, b) => (rank.get(a.entry.id) ?? Infinity) - (rank.get(b.entry.id) ?? Infinity) || a.index - b.index)
    .map(({ entry }) => entry);
}

export function reorderBatchIds(ids: readonly string[], itemId: string, target: 'top' | 'bottom') {
  const rest = ids.filter(id => id !== itemId);
  if (rest.length === ids.length) return [...ids];
  return target === 'top' ? [itemId, ...rest] : [...rest, itemId];
}

export function batchPromptText(entries: readonly { item?: BatchUpload }[]) {
  return entries.flatMap(entry => entry.item && 'text' in entry.item && entry.item.text.trim() ? [entry.item.text] : []).join('\n');
}

type Graph = { nodes: AppNode[]; edges: Edge[] };
export function consumerBatch(id: string, graph: Graph) {
  const wire = graph.edges.find(e => e.target === id && e.sourceHandle === 'batch');
  if (!wire) return;
  const node = graph.nodes.find(n => n.id === wire.source);
  if (isCanvasBatch(node)) return { wire, entries: batchEntries(node, graph.nodes, graph.edges) };
}

export type BatchBinding = { wire: string; batch: string; item: string };
export function batchBindings(id: string, graph: Graph): (BatchBinding | undefined)[] {
  const wires = graph.edges.filter(e => e.target === id && e.sourceHandle === 'batch');
  if (!wires.length) return [undefined];
  if (wires.length > 1) throw new Error('每个生成节点可接入一个 Batch。');
  const [wire] = wires;
  const batch = graph.nodes.find(n => n.id === wire.source);
  if (batch?.type !== 'batch') throw new Error('找不到已连接的 Batch。');
  const entries = batchEntries(batch, graph.nodes, graph.edges);
  if (!entries.length || entries.some(e => !e.item)) throw new Error('请先为 Batch 中的每一项提供内容。');
  return entries.map(entry => ({ wire: wire.id, batch: batch.id, item: entry.id }));
}

// Model adapters keep their ordinary single-source contract. The projected input
// is private to this run and never replaces a wire or node on the canvas.
export function batchGraph<T extends Graph>(graph: T, binding?: BatchBinding): T {
  if (!binding) return graph;
  const batch = graph.nodes.find(n => n.id === binding.batch);
  const wire = graph.edges.find(e => e.id === binding.wire && e.source === binding.batch);
  if (!isCanvasBatch(batch) || !wire) throw new Error('批次连线已变化，请重新运行。');
  const incoming = graph.edges.find(e => e.id === binding.item && e.target === batch.id);
  const item = incoming ? sourceItem(incoming.id, graph.nodes.find(n => n.id === incoming.source))
    : batch.data.uploads?.find(upload => upload.id === binding.item);
  if (!item) throw new Error('批次输入已变化，请重新运行。');
  const sourceHandle = uploadKind(item);
  const base = { id: `batch:${batch.id}:${item.id}`, position: { x: 0, y: 0 } };
  let source: AppNode;
  if ('text' in item) source = { ...base, type: 'text', data: { text: item.text, textComposer: {
    prompt: '', format: 'txt', quantity: 1, selection: { modelIds: [], multiple: false, autoSelect: false },
  } } };
  else if (sourceHandle === 'audio') source = { ...base, type: 'audio', data: { label: item.asset.name,
    activeAudioId: item.id, audioHistory: [{ id: item.id, createdAt: item.asset.createdAt ?? 0, model: 'imported', prompt: '', asset: item.asset }] } };
  else if (sourceHandle === 'video') source = { ...base, type: 'video', data: { label: item.asset.name, asset: item.asset } };
  else source = { ...base, type: 'sunburst', data: { ...defaultSunburstSettings, imageSource: 'imported', imageInputs: 16,
    composer: { prompt: '', quantity: 1, ratio: 'auto' }, results: [item.asset], activeResultId: item.asset.id } };
  return { ...graph, nodes: [...graph.nodes, source], edges: graph.edges.map(e => e === wire ? { ...e, source: source.id, sourceHandle } : e) };
}
