import { isTechnique } from './technique.ts';
import { inputPort, techniqueWire } from './techniquePorts.ts';
import { isActionResultWire } from './actionNode/shared/result.ts';
import { actionInputs, isTextActionType, isActionType, isImageActionType, isCanvasBatch } from './types.ts';
import type { Connection, Edge } from '@xyflow/react';
import { nanoBananaMaxImages } from './nanoBanana.ts';
import { grokImageMaxReferences, grokImageModel } from './grokImage.ts';
import { batchKind, batchSlots, isBatchKind } from './batch.ts';
import { canvasOutputHandle, expectedSourceHandle, relayHandles, routerTypes } from './router.ts';
import { videoCapabilities, videoModelId, videoOptions } from './apimartVideo.ts';
import { activeVideoFrameHandles, acceptsVideoAudio, videoAudioHandles, defaultVideoComposer, isVideoFrameHandle, videoImageHandles, videoInputHandles } from './videoComposer.ts';
import { isCanvasVideo, isVideoComposerNode, isCanvasImageNode, isCanvasTextNode, isImportedCanvasImage, isNodeLocked, type AppNode } from './types.ts';

export const imageInputHandles = Array.from({ length: 16 }, (_, index) => `image-${index}`);
export const isImageInputHandle = (handle?: string | null) => !!handle && imageInputHandles.includes(handle);

export function imageInputLimit(models: readonly string[] = []) {
  if (models.includes(grokImageModel)) return grokImageMaxReferences;
  if (models.includes('nano-banana-3')) return nanoBananaMaxImages;
  return imageInputHandles.length;
}

export function isImageWire(connection: Pick<Edge, 'sourceHandle' | 'targetHandle'>) {
  return connection.sourceHandle === 'result' && isImageInputHandle(connection.targetHandle);
}
export function isCanvasWire(connection: Pick<Edge, 'sourceHandle' | 'targetHandle'>) {
  if (techniqueWire(connection) || isActionResultWire(connection)) return true;
  if (batchSlots.includes(connection.targetHandle ?? '')) return isBatchKind(connection.sourceHandle);
  if (connection.sourceHandle === 'batch') return isBatchKind(expectedSourceHandle(connection.targetHandle));
  if (connection.targetHandle === 'in') return connection.sourceHandle === 'out' || relayHandles.some(handle => handle === connection.sourceHandle);
  if (connection.sourceHandle === 'out') return Boolean(expectedSourceHandle(connection.targetHandle));
  return connection.sourceHandle === 'audio' && videoAudioHandles.includes(connection.targetHandle ?? '')
    || connection.sourceHandle === 'video' && videoInputHandles.includes(connection.targetHandle ?? '') || connection.sourceHandle === 'result' && isVideoFrameHandle(connection.targetHandle) || connection.sourceHandle === 'result' && videoImageHandles.includes(connection.targetHandle ?? '') || isImageWire(connection) || connection.sourceHandle === 'text' && (connection.targetHandle === 'text' || connection.targetHandle === 'prompt');
}

export function withoutReplacedInput(connection: Pick<Edge, 'target' | 'targetHandle'>, edges: Edge[], targetType?: AppNode['type']) {
  if (targetType === 'concat-text' && connection.targetHandle === 'text') return edges;
  return edges.filter(edge => edge.target !== connection.target || edge.targetHandle !== connection.targetHandle);
}

export function createsImageCycle(connection: Pick<Edge, 'source' | 'target'>, edges: Edge[]) {
  const pending = [connection.target];
  const visited = new Set<string>();
  while (pending.length) {
    const id = pending.pop()!;
    if (id === connection.source) return true;
    if (visited.has(id)) continue;
    visited.add(id);
    for (const edge of edges) if (edge.source === id) pending.push(edge.target);
  }
  return false;
}

export function isAudioInputWire(connection: Pick<Edge, 'sourceHandle' | 'targetHandle'>, source: AppNode, target: AppNode) {
  return target.type === 'audio' && isCanvasTextNode(source) && connection.sourceHandle === 'text' && connection.targetHandle === 'prompt';
}

export function isVideoInputWire(connection: Pick<Edge, 'sourceHandle' | 'targetHandle'>, source: AppNode, target: AppNode) {
  if (!isVideoComposerNode(target)) return false;
  return source.type === 'audio' && connection.sourceHandle === 'audio' && acceptsVideoAudio(target.data.videoComposer) && videoAudioHandles.includes(connection.targetHandle ?? '')
    || isCanvasTextNode(source) && connection.sourceHandle === 'text' && connection.targetHandle === 'prompt'
    || isCanvasImageNode(source) && connection.sourceHandle === 'result' && (videoImageHandles.includes(connection.targetHandle ?? '') || isVideoFrameHandle(connection.targetHandle))
    || isCanvasVideo(source) && connection.sourceHandle === 'video' && videoInputHandles.includes(connection.targetHandle ?? '');
}

export function canConnect(connection: Connection | Edge, nodes: AppNode[], edges: Edge[]): boolean {
  const source = nodes.find(node => node.id === connection.source);
  const target = nodes.find(node => node.id === connection.target);
  if (!source || !target || isImportedCanvasImage(target) || isNodeLocked(source) || isNodeLocked(target)) return false;
  if (isCanvasImageNode(target) && target.data.inpaint) return false;
  if (isCanvasImageNode(target) && isImageInputHandle(connection.targetHandle)) {
    const limit = imageInputLimit(target.data.composer?.selection?.modelIds);
    // Count occupied inputs, allowing replacement and gaps left by removed wires.
    if (edges.filter(edge => edge.target === target.id && isImageInputHandle(edge.targetHandle)
      && edge.targetHandle !== connection.targetHandle).length >= limit) return false;
  }
  if (isCanvasBatch(target)) {
    const kind = canvasOutputHandle(source);
    const required = batchKind(target, edges);
    return isBatchKind(kind) && connection.sourceHandle === kind && (!required || required === kind)
      && batchSlots.includes(connection.targetHandle ?? '') && !edges.some(e => e.target === target.id && (e.source === source.id || e.targetHandle === connection.targetHandle))
      && edges.filter(e => e.target === target.id).length + (target.data.uploads?.length ?? 0) < batchSlots.length && !createsImageCycle(connection, edges);
  }
  const batch = source.type === 'batch';
  const handle = batch ? batchKind(source, edges) ?? expectedSourceHandle(connection.targetHandle) : canvasOutputHandle(source);
  if (batch && target.type === 'technique') return false;
  if (batch && (!isBatchKind(handle) || target.type === 'router' || isActionType(target.type) || target.type === 'export'
    || withoutReplacedInput(connection, edges, target.type).some(e => e.target === target.id && e.sourceHandle === 'batch'))) return false;
  if (source.type === 'router' ? connection.sourceHandle !== 'out' : !handle || connection.sourceHandle !== (batch ? 'batch' : handle)) return false;
  const input = connection.targetHandle;
  if (target.type === 'router') {
    if (input !== 'in') return false;
  } else if (!acceptsInput(target, input)) return false;

  if (source.type === 'router' || target.type === 'router') {
    const remaining = withoutReplacedInput(connection, edges, target.type);
    const types = source.type === 'router' ? routerTypes(source.id, remaining) : new Set<string>([handle!]);
    if (target.type === 'router') routerTypes(target.id, remaining).forEach(type => types.add(type));
    else types.add(expectedSourceHandle(input)!);
    if (types.size > 1) return false;
  } else if (handle !== expectedSourceHandle(input)) return false;

  if (isVideoComposerNode(target) && expectedSourceHandle(input) === 'result') {
    const composer = target.data.videoComposer ?? defaultVideoComposer;
    const frameMode = videoOptions(composer).imageMode === 'first-last';
    if (isVideoFrameHandle(input) && !activeVideoFrameHandles(composer).includes(input ?? '')) return false;
    if (!frameMode && edges.filter(edge => edge.target === target.id && expectedSourceHandle(edge.targetHandle) === 'result'
      && edge.targetHandle !== input).length >= videoCapabilities[videoModelId(composer)].imageMax) return false;
  }
  if (edges.some(edge => edge.source === source.id && edge.target === target.id && (target.type !== 'technique' || edge.targetHandle === input))) return false;
  return !createsImageCycle(connection, withoutReplacedInput(connection, edges, target.type));
}

function acceptsInput(target: AppNode, input?: string | null) {
  if (isTechnique(target)) return target.data.inputs.some(slot => inputPort(slot) === input);
  if (isTextActionType(target.type)) return input === 'text';
  if (isImageActionType(target.type)) return actionInputs(target.type).includes(input ?? '');
  if (target.type === 'export') return isImageInputHandle(input);
  if (isCanvasTextNode(target)) return !target.data.textSource && (input === 'text' || isImageInputHandle(input));
  if (isCanvasImageNode(target)) return input === 'prompt' || isImageInputHandle(input);
  if (target.type === 'audio') return input === 'prompt';
  if (!isVideoComposerNode(target)) return false;
  if (input === 'prompt' || isVideoFrameHandle(input)) return true;
  const composer = target.data.videoComposer ?? defaultVideoComposer;
  const model = videoModelId(composer);
  if ((model === 'magi' || model === 'happywan') && videoOptions(composer).imageMode === 'first-last') return false;
  const cap = videoCapabilities[model];
  return videoImageHandles.slice(0, cap.imageMax).includes(input ?? '') || videoInputHandles.slice(0, cap.videoMax).includes(input ?? '')
    || acceptsVideoAudio(composer) && videoAudioHandles.slice(0, cap.audioMax).includes(input ?? '');
}
