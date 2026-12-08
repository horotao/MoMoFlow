import { routedEdges } from './router.ts';
import type { Edge } from '@xyflow/react';
import { isVideoFrameHandle, activeVideoFrameHandles, videoImageHandles, defaultVideoComposer } from './videoComposer.ts';
import { isVideoComposerNode } from './types.ts';
import { videoCapabilities, videoModelId, videoOptions } from './apimartVideo.ts';
import { canConnect, imageInputHandles, isImageInputHandle } from './connectionRules.ts';
import { isCanvasImageNode, isCanvasTextNode, isNodeLocked, type AppNode, type PromptMention } from './types.ts';
import { selectedImageResult } from './annotationGraph.ts';
import { connectImageReferenceRatio } from './imageReferenceRatio.ts';
import { validPromptMentions } from './promptMentionText.ts';
export { validPromptMentions } from './promptMentionText.ts';

export interface MentionEdit { prompt: string; mentions: PromptMention[] }
export type MentionSources = string | readonly string[];
export interface MentionCandidate { id: string; name: string; url?: string; connected: boolean; disabled?: string }

function mentionHandles(target?: AppNode): readonly string[] {
  if (!isVideoComposerNode(target)) return imageInputHandles;
  const composer = target.data.videoComposer ?? defaultVideoComposer;
  return videoOptions(composer).imageMode === 'first-last' ? activeVideoFrameHandles(composer) : videoImageHandles.slice(0, videoCapabilities[videoModelId(composer)].imageMax);
}
export function isMentionTargetHandle(target: AppNode | undefined, handle?: string | null): boolean {
  return isImageInputHandle(handle) || (isVideoComposerNode(target) && (isVideoFrameHandle(handle) || videoImageHandles.includes(handle ?? '')));
}

export function mentionCandidates(target: string, nodes: AppNode[], edges: Edge[]): MentionCandidate[] {
  const targetNode = nodes.find(node => node.id === target);
  const occupied = routedEdges(edges).filter(edge => edge.target === target && isMentionTargetHandle(targetNode, edge.targetHandle));
  const handles = mentionHandles(targetNode);
  const handle = handles.find(handle => !occupied.some(edge => edge.targetHandle === handle));
  // Nodes are appended when added to this canvas. File completion dates do
  // not describe that order, and newly created empty Images belong first too.
  return nodes.filter(isCanvasImageNode).filter(node => node.id !== target).reverse().map(node => {
    const asset = selectedImageResult(node);
    const connected = occupied.some(edge => edge.source === node.id);
    const disabled = isNodeLocked(node) ? '节点已锁定' : !connected && !handle ? `最多连接 ${handles.length} 张图片`
      : !connected && !canConnect({ source: node.id, target, sourceHandle: 'result', targetHandle: handle! }, nodes, edges) ? '无法连接：会形成环路或目标已锁定' : undefined;
    return { id: node.id, name: node.data.label || asset?.name || 'Image', url: asset?.url, connected, disabled };
  });
}

/** A mention and its real model input are committed together by the canvas owner. */
export function editPromptMentions(id: string, edit: MentionEdit, nodes: AppNode[], edges: Edge[], sourceId?: MentionSources, edgeId = '') {
  const target = nodes.find(node => node.id === id);
  if (!target || isNodeLocked(target) || !(isCanvasTextNode(target) || isCanvasImageNode(target) || isVideoComposerNode(target))) return;
  if (!isCanvasTextNode(target) && edges.some(edge => edge.target === id && edge.targetHandle === 'prompt')) return;
  const mentions = validPromptMentions(edit.prompt, edit.mentions);
  const previous = isCanvasTextNode(target) ? target.data.textComposer.mentions : isCanvasImageNode(target) ? target.data.composer.mentions : target.data.videoComposer?.mentions;
  const removed = new Set((previous ?? []).filter(old => !mentions.some(item => item.nodeId === old.nodeId)).map(item => item.nodeId));
  let nextEdges = edges.filter(edge => !(edge.target === id && edge.data?.mention && removed.has(edge.source)));
  const addedEdges: Edge[] = [];
  const sources = [...new Set(typeof sourceId === 'string' ? [sourceId] : sourceId ?? [])];
  for (const source of sources) {
    const candidate = mentionCandidates(id, nodes, nextEdges).find(item => item.id === source);
    if (!candidate || candidate.disabled) return;
    if (!candidate.connected) {
      const handle = mentionHandles(target).find(handle => !nextEdges.some(edge => edge.target === id && edge.targetHandle === handle))!;
      const added: Edge = { id: addedEdges.length ? `${edgeId}-${addedEdges.length}` : edgeId, source, target: id, sourceHandle: 'result', targetHandle: handle, type: 'default', data: { mention: true } };
      addedEdges.push(added);
      nextEdges = [...nextEdges, added];
    }
  }
  // Deleting the last capsule removes only a wire originally created by @.
  // Wires manually connected before mentioning keep their independent lifetime.
  let nextNodes = nodes.map(node => {
    if (node.id !== id) return node;
    if (isCanvasTextNode(node)) return { ...node, data: { ...node.data, textComposer: { ...node.data.textComposer, prompt: edit.prompt, mentions } } };
    if (isVideoComposerNode(node)) return { ...node, data: { ...node.data, videoComposer: { ...defaultVideoComposer, ...node.data.videoComposer, prompt: edit.prompt, mentions } } };
    if (isCanvasImageNode(node)) return { ...node, data: { ...node.data, composer: { ...node.data.composer, prompt: edit.prompt, mentions } } };
    return node;
  });
  if (addedEdges.length) nextNodes = connectImageReferenceRatio(nextNodes, edges, nextEdges, id);
  return { nodes: nextNodes, edges: nextEdges, added: addedEdges[0], addedEdges };
}


// A relay can lose or switch its source while the final wire stays on the canvas.
export function pruneChangedInputMentions(nodes: AppNode[], before: Edge[], after: Edge[]) {
  const nodesById = new Map(nodes.map(node => [node.id, node]));
  const current = new Map<string, Set<string>>();
  for (const edge of routedEdges(after)) {
    if (!isMentionTargetHandle(nodesById.get(edge.target), edge.targetHandle)) continue;
    const sources = current.get(edge.target) ?? new Set<string>();
    sources.add(edge.source);
    current.set(edge.target, sources);
  }
  const removed = routedEdges(before).filter(edge =>
    isMentionTargetHandle(nodesById.get(edge.target), edge.targetHandle) && !current.get(edge.target)?.has(edge.source));
  return pruneDisconnectedMentions(nodes, removed);
}

/** Removing an input also removes its capsules, in the same undo snapshot. */
export function pruneDisconnectedMentions(nodes: AppNode[], removed: readonly Edge[]): AppNode[] {
  if (!removed.length) return nodes;
  return nodes.map(node => {
    const sources = new Set(removed.filter(edge => edge.target === node.id && isMentionTargetHandle(node, edge.targetHandle)).map(edge => edge.source));
    const composer = isCanvasTextNode(node) ? node.data.textComposer : isCanvasImageNode(node) ? node.data.composer : isVideoComposerNode(node) ? node.data.videoComposer : undefined;
    if (!composer || !composer.mentions?.some(item => sources.has(item.nodeId))) return node;
    let prompt = '', offset = 0;
    const mentions: PromptMention[] = [];
    for (const item of validPromptMentions(composer.prompt, composer.mentions)) {
      prompt += composer.prompt.slice(offset, item.from);
      if (!sources.has(item.nodeId)) {
        const from = prompt.length;
        prompt += composer.prompt.slice(item.from, item.to);
        mentions.push({ ...item, from, to: prompt.length });
      }
      offset = item.to;
    }
    prompt += composer.prompt.slice(offset);
    if (isVideoComposerNode(node)) return { ...node, data: { ...node.data, videoComposer: { ...defaultVideoComposer, ...node.data.videoComposer, prompt, mentions } } };
    if (isCanvasTextNode(node)) return { ...node, data: { ...node.data, textComposer: { ...node.data.textComposer, prompt, mentions } } };
    if (isCanvasImageNode(node)) return { ...node, data: { ...node.data, composer: { ...node.data.composer, prompt, mentions } } };
    return node;
  });
}
