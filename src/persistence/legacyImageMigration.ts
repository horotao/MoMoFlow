import { validTechniqueWire } from '../nodes/techniquePorts.ts';
import { isTechnique, type CanvasTechnique } from '../nodes/technique.ts';
import { actionInputs, isTextActionType, isImageActionType, isCanvasBatch } from '../nodes/types.ts';
import type { Edge } from '@xyflow/react';
import { isActionResultWire, isTextResultWire } from '../nodes/actionNode/shared/result.ts';
import { createsImageCycle, isAudioInputWire, isVideoInputWire, isImageWire, isCanvasWire } from '../nodes/connectionRules.ts';
import { migrateFileAnnotations } from '../nodes/annotationMigration.ts';
import { activeFileAsset, orderedAssets } from '../nodes/fileCollection.ts';
import { savedImagePrompt } from '../nodes/generationRecord.ts';
import { migrateImageModelGraph } from '../nodes/sunburstMigration.ts';
import { defaultSunburstSettings, imageSizeLabels, imageSizes, sunburstSizePreset } from '../nodes/sunburst.ts';
import { isTextNode, resolveTextValue } from '../nodes/textVariables.ts';
import { anchorCanvasImage } from '../nodes/canvasImageGeometry.ts';
import { isCanvasAction, type CanvasAction, isCanvasExport, isCanvasGroup, isCanvasRouter, type CanvasExport, type CanvasBatch, type CanvasRouter, isCanvasMediaNode, type CanvasMediaNode, isCanvasImageNode, isCanvasTextNode, isImportedCanvasImage, isFileNode, isImageGeneratorNode, type AppNode, type CanvasText, type CanvasImage, type FileAsset, type ImageGeneratorNode } from '../nodes/types.ts';

function validResult(edge: Edge, source?: AppNode, target?: AppNode) {
  if (!source || !target) return false;
  return isTextResultWire(edge) ? isTextActionType(source.type) && isCanvasTextNode(target)
    : isActionResultWire(edge) && isImageActionType(source.type) && isImportedCanvasImage(target);
}

export function hasLegacyImageGraph(nodes: AppNode[], edges: Edge[]) {
  const groups = new Set(nodes.filter(isCanvasGroup).map(node => node.id));
  return nodes.some(node => (!isTechnique(node) && !isCanvasAction(node) && !isCanvasBatch(node) && !isCanvasExport(node) && !isCanvasGroup(node) && !isCanvasRouter(node) && !isCanvasImageNode(node) && !isCanvasTextNode(node) && !isCanvasMediaNode(node))
    || (node.parentId && (isCanvasGroup(node) || !groups.has(node.parentId))) || 'exposed' in node.data)
    || edges.some(edge => !isCanvasWire(edge));
}

function positionOnCanvas(node: AppNode, nodes: Map<string, AppNode>) {
  const position = { ...node.position };
  const visited = new Set([node.id]);
  let current: AppNode | undefined = node;
  while (current) {
    const { position: relative, origin, measured, width, height, parentId } = current;
    if (current !== node) {
      position.x += relative.x;
      position.y += relative.y;
    }
    if (origin) {
      position.x -= origin[0] * (measured?.width ?? width ?? 0);
      position.y -= origin[1] * (measured?.height ?? height ?? 0);
    }
    if (!parentId || visited.has(parentId)) break;
    visited.add(parentId);
    current = nodes.get(parentId);
  }
  return position;
}

function modelData(node: ImageGeneratorNode, prompt: string): CanvasImage['data'] {
  const { data } = node;
  if (node.type === 'sunburst') {
    const settings = { ...defaultSunburstSettings, ...node.data };
    delete settings.exposed;
    const size = settings.size ?? 'auto';
    const preset = sunburstSizePreset(size);
    const index = preset ? imageSizes.indexOf(preset.ratio) : -1;
    const ratio = index >= 0 ? imageSizeLabels[index] : size.includes(':') ? size : 'auto';
    return { ...settings, imageInputs: 16, composer: { prompt, quantity: 1, ratio } };
  }
  const { label, locked, activeResultId, results, orderBy, annotations, outputMode, sourceSignature } = data;
  const modelId = node.type === 'seedream' ? 'seedream-5-5' : 'nano-banana-2-1';
  const selection: CanvasImage['data']['composer']['selection'] = { modelIds: [modelId], autoSelect: false, multiple: false };
  const settings: Record<string, string> = node.type === 'seedream'
    ? { resolution: node.data.resolution, background: node.data.background, outputFormat: node.data.outputFormat,
        nsfwCheck: String(node.data.nsfwCheck ?? false), watermark: String(node.data.watermark ?? false) }
    : { resolution: node.data.imageSize, outputFormat: node.data.outputFormat };
  return {
    ...defaultSunburstSettings, imageInputs: 16, label, locked, activeResultId, results, orderBy, annotations, outputMode, sourceSignature,
    composer: { prompt, quantity: 1, ratio: node.type === 'seedream' ? node.data.size ?? 'auto' : node.data.aspectRatio,
      selection, modelSettings: { [modelId]: settings } },
  };
}

// Earlier Split Text outputs used a full composer. Preserve any that now have
// authored prompts, model results or incoming references of their own.
function restoreSplitResults(nodes: AppNode[], edges: Edge[]) {
  if (!nodes.some(node => isCanvasTextNode(node) && !node.data.textSource && node.data.textHistory?.[0]?.model === 'split-text')) return nodes;
  const inputs = new Set(edges.filter(edge => !isTextResultWire(edge)).map(edge => edge.target));
  return nodes.map(node => {
    if (!isCanvasTextNode(node) || node.data.textSource || node.data.textComposer.prompt || inputs.has(node.id)
      || !node.data.textHistory?.length || !node.data.textHistory.every(item => item.model === 'split-text')) return node;
    return { ...node, data: { ...node.data, textSource: 'split' as const } };
  });
}

export function migrateLegacyImageGraph(savedNodes: AppNode[], edges: Edge[], hasAsset: (asset: FileAsset) => boolean = () => true): {
  nodes: AppNode[]; edges: Edge[];
} {
  const nodes = restoreSplitResults(savedNodes, edges);
  const groups = nodes.filter(isCanvasGroup).map(group => group.parentId ? { ...group, parentId: undefined } : group);
  const groupIds = new Set(groups.map(group => group.id));
  if (!hasLegacyImageGraph(nodes, edges)) {
    const blocks = nodes.filter(node => !isCanvasGroup(node));
    const byId = new Map(blocks.map(node => [node.id, node]));
    return { nodes: [...groups, ...blocks.map(anchorCanvasImage)], edges: edges.filter(edge => {
      const source = byId.get(edge.source), target = byId.get(edge.target);
      if (source?.type === 'technique' || target?.type === 'technique') return validTechniqueWire(edge, source, target);
      if (isActionResultWire(edge)) return validResult(edge, source, target);
      if (source && target && (isCanvasBatch(source) || isCanvasBatch(target) || isCanvasRouter(source) || isCanvasRouter(target))) return isCanvasWire(edge);
      if (source?.type === 'audio' || target?.type === 'audio') return source && target && (isAudioInputWire(edge, source, target) || isVideoInputWire(edge, source, target));
      return source && target && (source.type !== 'video' && target.type !== 'video' || isVideoInputWire(edge, source, target));
    }) };
  }
  const legacy = migrateImageModelGraph(nodes, edges);
  const graph = migrateFileAnnotations(legacy.nodes, legacy.edges);
  const sources = new Map(graph.nodes.map(node => [node.id, node]));
  const copiedPrompts = new Set<string>();
  const converted = new Map<string, CanvasTechnique | CanvasImage | CanvasText | CanvasMediaNode | CanvasRouter | CanvasAction | CanvasExport | CanvasBatch>();
  for (const node of graph.nodes) {
    if (isTechnique(node)) { converted.set(node.id, node); continue; }
    if (!isCanvasAction(node) && !isCanvasBatch(node) && !isCanvasExport(node) && !isCanvasTextNode(node) && !isCanvasMediaNode(node) && !isCanvasRouter(node)) continue;
    const flattened = node.parentId && !groupIds.has(node.parentId);
    converted.set(node.id, anchorCanvasImage(flattened
      ? { ...node, parentId: undefined, origin: undefined, position: positionOnCanvas(node, sources) }
      : node));
  }
  const add = (node: AppNode, data: CanvasImage['data']) => {
    converted.set(node.id, anchorCanvasImage({ id: node.id, type: 'sunburst', position: positionOnCanvas(node, sources), data }));
  };

  for (const node of graph.nodes) {
    if (isImageGeneratorNode(node)) {
      const input = graph.edges.find(edge => edge.target === node.id && edge.targetHandle === 'prompt');
      const source = input && sources.get(input.source);
      const prompt = source && isTextNode(source) && !isCanvasTextNode(source) ? resolveTextValue(source.id, graph.nodes, graph.edges) : undefined;
      if (prompt?.trim() && source) copiedPrompts.add(source.id);
      if (isCanvasImageNode(node)) {
        const data = prompt?.trim() ? { ...node.data, composer: { ...node.data.composer, prompt } } : node.data;
        if (node.parentId && !groupIds.has(node.parentId)) add(node, data);
        else converted.set(node.id, anchorCanvasImage(data === node.data ? node : { ...node, data }));
        continue;
      }
      const results = node.data.results?.filter(asset => asset.kind === 'image' && hasAsset(asset));
      const active = results?.find(asset => asset.id === node.data.activeResultId) ?? results?.[results.length - 1];
      const data = modelData(node, prompt?.trim() ? prompt : (active && savedImagePrompt(active)) ?? '');
      add(node, { ...data, results, activeResultId: active?.id });
      continue;
    }
    if (isFileNode(node)) {
      const results = orderedAssets(node.data).filter(asset => asset.kind === 'image' && hasAsset(asset));
      if (!results.length) continue;
      add(node, { ...defaultSunburstSettings, imageInputs: 16, label: node.data.label ?? results[0].name, locked: node.data.locked,
        composer: { prompt: '', quantity: 1, ratio: '1:1' }, results, activeResultId: activeFileAsset(node.data, results)?.id });
    }
  }

  for (const node of graph.nodes) {
    if (!isTextNode(node) || isCanvasTextNode(node) || copiedPrompts.has(node.id)) continue;
    const prompt = resolveTextValue(node.id, graph.nodes, graph.edges);
    if (!prompt.trim()) continue;
    add(node, { ...defaultSunburstSettings, imageInputs: 16, label: node.data.label, locked: node.data.locked,
      composer: { prompt, quantity: 1, ratio: '1:1' } });
  }

  const wires: Edge[] = [];
  // Keep a saved new-design wire ahead of any legacy wire that maps to the same slot.
  for (const edge of [...graph.edges.filter(isImageWire), ...graph.edges.filter(edge => !isImageWire(edge))]) {
    const source = sources.get(edge.source);
    const target = sources.get(edge.target);
    if (validTechniqueWire(edge, source, target)) { wires.push(edge); continue; }
    if (source && target && converted.has(source.id) && converted.has(target.id)
      && (validResult(edge, source, target)
        || (source.type === 'batch' || isCanvasBatch(target) || isCanvasRouter(source) || isCanvasRouter(target)) && isCanvasWire(edge) || isAudioInputWire(edge, source, target) || isVideoInputWire(edge, source, target) || (target.type === 'export' || isImageActionType(target.type) && actionInputs(target.type).includes(edge.targetHandle ?? '') || isCanvasTextNode(target)) && isCanvasImageNode(source) && isImageWire(edge)
        || isCanvasTextNode(source) && edge.sourceHandle === 'text'
          && ((isCanvasTextNode(target) || isTextActionType(target.type)) && edge.targetHandle === 'text' || isCanvasImageNode(target) && !isImportedCanvasImage(target) && edge.targetHandle === 'prompt'))) {
      if (!wires.some(item => item.target === edge.target && (item.source === edge.source || (target.type !== 'concat-text' && item.targetHandle === edge.targetHandle))) && !createsImageCycle(edge, wires)) wires.push(edge);
      continue;
    }
    if (!source || !target || !converted.has(source.id) || !converted.has(target.id) || !isImageGeneratorNode(target)) continue;
    if (!(isFileNode(source) ? edge.sourceHandle === 'file' : isImageGeneratorNode(source) && edge.sourceHandle === 'result')) continue;
    const wire = isCanvasImageNode(source) && isCanvasImageNode(target) ? edge
      : { id: edge.id, source: edge.source, target: edge.target, targetHandle: edge.targetHandle, sourceHandle: 'result' };
    if (!isImageWire(wire) || wires.some(item => item.target === wire.target
      && (item.targetHandle === wire.targetHandle || item.source === wire.source)) || createsImageCycle(wire, wires)) continue;
    wires.push(wire);
  }
  return { nodes: [...groups, ...graph.nodes.filter(node => !isCanvasGroup(node)).flatMap(node => converted.get(node.id) ?? [])], edges: wires };
}
