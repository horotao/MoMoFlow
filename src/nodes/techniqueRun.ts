import { duplicateNodes } from './duplicateNodes.ts';
import { composerModelId } from './imageComposerSettings.ts';
import { imageComposerEstimate, sumImageEstimates, type ImageEstimate } from './imageComposerPricing.ts';
import type { Edge, Rect } from '@xyflow/react';
import { libraryNodeFactories as create } from '../components/libraryCatalog.ts';
import type { Slot } from '../components/technique/model.ts';
import { selectedImageResult } from './annotationGraph.ts';
import { selectedAudioAsset } from './audioPreview.ts';
import { canvasImageSize } from './canvasImageGeometry.ts';
import { createImportedCanvasImage } from './importCanvasImage.ts';
import { createImportedVideo } from './importCanvasVideo.ts';
import { routedEdges } from './router.ts';
import type { CanvasTechnique, TechniqueData } from './technique.ts';
import { inputPort, outputPort, resultAnchor } from './techniquePorts.ts';
import { completeTextResult, textHistory, textOutputValue } from './textGeneration.ts';
import {
  isCanvasImageNode,
  isCanvasTextNode,
  isCanvasVideo,
  isCanvasAudio,
  isImportedCanvasImage,
  type AppNode,
  type FileAsset,
  type TextGenerationResult,
} from './types.ts';

export type Value = FileAsset | string;
export function valueOf(node?: AppNode): Value | undefined {
  if (!node) return;
  if (isCanvasTextNode(node)) {
    const v = textOutputValue(node.data);
    return v.trim() ? v : undefined;
  }
  if (isCanvasImageNode(node)) return selectedImageResult(node);
  if (isCanvasVideo(node)) return node.data.asset;
  if (isCanvasAudio(node)) return selectedAudioAsset(node.data);
}
export function bindings(node: Pick<CanvasTechnique, 'id' | 'data'>, nodes: AppNode[], edges: Edge[]) {
  const routed = routedEdges(edges);
  return node.data.inputs.map((slot) => {
    const wire = edges.find((e) => e.target === node.id && e.targetHandle === inputPort(slot));
    const source = routed.find((e) => e.target === node.id && e.targetHandle === inputPort(slot))?.source;
    const value = valueOf(nodes.find((n) => n.id === source));
    return { slot, wire, value: (typeof value === 'string' ? 'text' : value?.kind) === slot.kind ? value : undefined };
  });
}
export function material(slot: Slot, value?: Value): AppNode {
  const p = { x: 0, y: 0 };
  if (slot.kind === '3d') throw new Error('画布暂不支持三维模型输入。');
  if (value === undefined) {
    const node = create[slot.kind](p);
    node.data.label = slot.name;
    return node;
  }
  if (typeof value === 'string') {
    const node = create.text(p);
    node.data.label = slot.name;
    node.data.textComposer.prompt = value;
    return node;
  }
  const asset = { ...value, name: slot.name };
  if (asset.kind === 'image') return createImportedCanvasImage(asset, p);
  if (asset.kind === 'video') return createImportedVideo(asset, p);
  const node = create.audio(p);
  node.data.label = slot.name;
  node.data.audioHistory = [{ id: asset.id, createdAt: Date.now(), model: '', prompt: '', asset }];
  node.data.activeAudioId = asset.id;
  return node;
}
export function prepareTechnique(data: TechniqueData, inputs: ReturnType<typeof bindings>) {
  const graph = structuredClone(data.graph);
  const affected = new Set<string>();
  for (const { slot, value, wire } of inputs) {
    if (value === undefined && (!slot.optional || wire)) throw new Error('请先提供“' + slot.name + '”。');
    const id = slot.promptFor ?? slot.id;
    const node = graph.nodes.find((n) => n.id === id);
    if (!node) throw new Error('技法缺少输入节点“' + slot.name + '”。');
    if (slot.promptFor) {
      const prompt = typeof value === 'string' ? value : '';
      if (isCanvasImageNode(node)) node.data.composer.prompt = prompt;
      else if (isCanvasVideo(node) && node.data.videoComposer) node.data.videoComposer.prompt = prompt;
      else if (isCanvasAudio(node) && node.data.audioComposer) node.data.audioComposer.prompt = prompt;
      affected.add(id);
    } else {
      for (const edge of graph.edges) if (edge.source === id) affected.add(edge.target);
      graph.nodes = graph.nodes.filter((n) => n.id !== id);
      if (value !== undefined) graph.nodes.push({ ...material(slot, value), id, selected: false });
      else graph.edges = graph.edges.filter((e) => e.source !== id);
    }
  }
  graph.edges = routedEdges(graph.edges);
  for (const id of affected) for (const edge of data.graph.edges) if (edge.source === id) affected.add(edge.target);
  // Validate every affected step before the first paid call. A stored example must never stand in for a failed step.
  const order: string[] = [];
  const visiting = new Set<string>();
  function visit(id: string) {
    if (!affected.has(id) || order.includes(id)) return;
    if (visiting.has(id)) throw new Error('技法内存在循环连接。');
    visiting.add(id);
    for (const edge of graph.edges) if (edge.target === id) visit(edge.source);
    const n = graph.nodes.find((n) => n.id === id);
    if (
      !n ||
      !(
        (isCanvasImageNode(n) && !isImportedCanvasImage(n)) ||
        (isCanvasTextNode(n) && !n.data.textSource) ||
        (isCanvasVideo(n) && n.data.videoComposer) ||
        isCanvasAudio(n)
      )
    )
      throw new Error('暂不支持自动执行“' + (n?.data.label ?? id) + '”，可拆分后运行。');
    // The preview keeps the example. A scheduled text step starts without a
    // selected answer and must finish before any dependent image step runs.
    if (isCanvasTextNode(n)) {
      n.data.text = '';
      delete n.data.textHistory;
      delete n.data.activeTextResultId;
      delete n.data.textGeneration;
    }
    order.push(id);
    visiting.delete(id);
  }
  for (const slot of data.outputs) {
    visit(slot.id);
    if (!order.includes(slot.id)) throw new Error('输出未连接到输入。');
  }
  return { graph, order };
}
const outputGap = 92;

function itemSize(node: AppNode) {
  const value = valueOf(node);
  return canvasImageSize('auto', typeof value === 'object' ? value : undefined);
}

function overlaps(a: Rect, b: Rect) {
  return a.x < b.x + b.width + 32 && a.x + a.width + 32 > b.x && a.y < b.y + b.height + 32 && a.y + a.height + 32 > b.y;
}

export function placeInput(node: AppNode, anchor: Rect, occupied: Rect[]) {
  const size = itemSize(node);
  const rect = { ...size, x: anchor.x - 96 - size.width, y: anchor.y + (anchor.height - size.height) / 2 };
  for (const other of [...occupied].sort((a, b) => a.y - b.y)) {
    if (overlaps(rect, other)) rect.y = other.y + other.height + 96;
  }
  return { ...node, position: { x: rect.x + size.width / 2, y: rect.y } };
}

export type TechniqueOutput = Value | TextGenerationResult;
function newResult(slot: Slot, value: TechniqueOutput): AppNode {
  if (typeof value === 'object' && 'responseId' in value) {
    const result = create.text({ x: 0, y: 0 });
    Object.assign(result.data, completeTextResult(result.data, value), { label: slot.name });
    return { ...result, selected: false };
  }
  return { ...material(slot, value), selected: false };
}

function appendVersion(node: AppNode, value: TechniqueOutput, select: boolean): AppNode | undefined {
  if (typeof value === 'string') return;
  if ('responseId' in value) {
    if (!isCanvasTextNode(node)) return;
    return {
      ...node,
      data: {
        ...node.data,
        ...(select ? completeTextResult(node.data, value) : { textHistory: [...textHistory(node.data), value] }),
      },
    };
  }
  // Cached provider responses can refer to the same asset on successive runs.
  // Each occurrence still needs an independently selectable history entry.
  const asset = { ...value, id: crypto.randomUUID(), name: node.data.label || value.name };
  if (isCanvasImageNode(node) && value.kind === 'image') {
    return {
      ...node,
      data: {
        ...node.data,
        results: [...(node.data.results ?? []), asset],
        activeResultId: select ? asset.id : (selectedImageResult(node)?.id ?? asset.id),
      },
    };
  }
  if (isCanvasVideo(node) && value.kind === 'video') {
    const history = node.data.batchVideos ?? (node.data.asset ? [node.data.asset] : []);
    return {
      ...node,
      data: { ...node.data, ...(select ? { asset, lastFrame: undefined } : {}), batchVideos: [...history, asset] },
    };
  }
  if (isCanvasAudio(node) && value.kind === 'audio') {
    const entry = { id: asset.id, createdAt: Date.now(), model: '', prompt: '', asset };
    return {
      ...node,
      data: {
        ...node.data,
        audioHistory: [...(node.data.audioHistory ?? []), entry],
        activeAudioId: select ? entry.id : (node.data.activeAudioId ?? node.data.audioHistory?.[0]?.id ?? entry.id),
      },
    };
  }
}

export function outputTargets(node: Pick<CanvasTechnique, 'id' | 'data'>, nodes: AppNode[], edges: Edge[]) {
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const targets = new Map<string, AppNode>();
  // Older versions made a separate result on every run. Continue the most
  // recent connected one and leave all earlier nodes and downstream wires intact.
  for (const edge of edges) {
    if (edge.source !== node.id) continue;
    const slot = node.data.outputs.find(
      (s) => outputPort(s) === edge.sourceHandle && resultAnchor(s) === edge.targetHandle
    );
    const result = byId.get(edge.target);
    if (slot && result) targets.set(slot.id, result);
  }
  return targets;
}

export function resultColumn(
  node: CanvasTechnique,
  values: ReadonlyMap<string, TechniqueOutput>,
  anchor: Rect,
  occupied: Rect[],
  targets: ReadonlyMap<string, AppNode> = new Map(),
  bounds?: (id: string) => Rect,
  batch?: { id?: string; presented: ReadonlySet<string> }
) {
  const updates = new Map<string, AppNode>();
  const additions = new Map<string, AppNode>();
  for (const slot of node.data.outputs) {
    const output = values.get(slot.id);
    if (!output) continue;
    const value = typeof output === 'object' ? { ...output, techniqueBatchId: batch?.id } : output;
    const old = targets.get(slot.id);
    const updated = old && appendVersion(old, value, !batch?.presented.has(old.id));
    if (updated) updates.set(updated.id, updated);
    else additions.set(slot.id, newResult(slot, value));
  }
  const nodes: AppNode[] = [],
    edges: Edge[] = [];
  if (!additions.size) return { nodes, edges, updates };

  // Reserve missing slots after partial failures. Use the nearest surviving
  // sibling as the alignment reference when recreating a deleted result.
  const rows = node.data.outputs.map((slot) => {
    const old = targets.get(slot.id);
    const rect = old && bounds?.(old.id);
    const item = additions.get(slot.id);
    return { slot, rect, item, size: rect ?? (item ? itemSize(item) : { width: 384, height: 384 }) };
  });
  const height = rows.reduce((h, r) => h + r.size.height + outputGap, -outputGap);
  const width = Math.max(...rows.map((r) => r.size.width));
  let x = anchor.x + anchor.width + 160;
  const y = anchor.y + 192 - height / 2;
  if (!targets.size) {
    // Keep the column centered beside the technique even if other work is in the way.
    for (const other of [...occupied].sort((a, b) => a.x - b.x)) {
      if (overlaps({ x, y, width, height }, other)) x = Math.max(x + width, other.x + other.width + 32);
    }
  }
  const tops: number[] = [];
  let top = y;
  for (const row of rows) {
    tops.push(top);
    top += row.size.height + outputGap;
  }
  const taken = [...occupied];
  for (const [index, { slot, item, size }] of rows.entries()) {
    if (item) {
      const sibling = rows.reduce(
        (best, r, i) => (r.rect && (best < 0 || Math.abs(i - index) < Math.abs(best - index)) ? i : best),
        -1
      );
      const ref = rows[sibling]?.rect;
      const rect = { ...size, x: ref?.x ?? x, y: ref ? ref.y + tops[index] - tops[sibling] : tops[index] };
      for (const other of [...taken].sort((a, b) => a.y - b.y)) {
        if (overlaps(rect, other)) rect.y = other.y + other.height + outputGap;
      }
      taken.push(rect);
      nodes.push({ ...item, position: { x: rect.x + size.width / 2, y: rect.y } });
      edges.push({
        id: crypto.randomUUID(),
        source: node.id,
        target: item.id,
        sourceHandle: outputPort(slot),
        targetHandle: resultAnchor(slot),
        deletable: false,
      });
    }
  }
  return { nodes, edges, updates };
}

// Use the same estimate as the image inspector. Do not quote a partial total
// for workflows containing metered text, audio or video steps.
export function estimateTechniqueCost(data: TechniqueData, inputs: ReturnType<typeof bindings>) {
  try {
    const { graph, order } = prepareTechnique(data, inputs);
    const estimates: ImageEstimate[] = [];
    for (const id of order) {
      const n = graph.nodes.find((n) => n.id === id);
      if (!n || !isCanvasImageNode(n)) return;
      const edges = graph.edges.filter((e) => e.target === id);
      const source = edges.find((e) => e.targetHandle === 'prompt')?.source;
      const prompt = source ? valueOf(graph.nodes.find((n) => n.id === source)) : n.data.composer.prompt;
      if (typeof prompt !== 'string') return;
      const selection = { modelIds: [composerModelId(n.data)], autoSelect: false, multiple: false };
      const cost = imageComposerEstimate(
        { ...n.data, composer: { ...n.data.composer, quantity: 1, selection } },
        [prompt],
        edges.filter((e) => e.targetHandle?.startsWith('image-')).length
      );
      if (cost === undefined) return;
      estimates.push(cost);
    }
    return sumImageEstimates(estimates);
  } catch {
    return;
  }
}

// Reuse connected canvas sources when opening the recipe for editing. Only
// rewrite copied IDs, since a live source can itself be the original example.
export function unpackTechnique(id: string, data: TechniqueData, edges: Edge[]) {
  const graph = data.graph;
  const copies = duplicateNodes(
    graph.nodes,
    graph.edges,
    graph.nodes.map((n) => n.id),
    undefined,
    'command'
  );
  const sources = new Map<string, Edge>();
  for (const slot of data.inputs) {
    const wire = edges.find((e) => e.target === id && e.targetHandle === inputPort(slot));
    if (!wire) continue;
    const target = copies.ids.get(slot.promptFor ?? slot.id);
    if (!target) continue;
    if (slot.promptFor) {
      copies.edges.push({
        id: crypto.randomUUID(),
        source: wire.source,
        sourceHandle: wire.sourceHandle,
        target,
        targetHandle: 'prompt',
        selected: false,
        data: undefined,
      });
    } else sources.set(target, wire);
  }
  for (const edge of copies.edges) {
    const wire = sources.get(edge.source);
    if (wire) {
      edge.source = wire.source;
      edge.sourceHandle = wire.sourceHandle;
    }
  }
  const nodes = copies.nodes.filter((n) => !sources.has(n.id));
  for (const n of nodes) {
    const composer = isCanvasTextNode(n)
      ? n.data.textComposer
      : isCanvasImageNode(n)
        ? n.data.composer
        : isCanvasVideo(n)
          ? n.data.videoComposer
          : undefined;
    for (const mention of composer?.mentions ?? [])
      mention.nodeId = sources.get(mention.nodeId)?.source ?? mention.nodeId;
  }
  return { nodes, edges: copies.edges };
}
