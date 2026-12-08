import type { Connection, Edge } from '@xyflow/react';
import { selectedImageResult } from './annotationGraph.ts';
import { textOutputValue } from './textGeneration.ts';
import { actionHeight, overlayHeight } from './actionNode/shared/geometry.ts';
import { canvasImageBaseSize, canvasImageSize, hasImageDimensions } from './canvasImageGeometry.ts';
import { composerAspectRatio } from './imageComposerSettings.ts';
import { imageInputHandles } from './connectionRules.ts';
import { batchSlots } from './batch.ts';
import { portChoices, type ConnectionChoice } from './connectionRecommendations.ts';
import { canvasOutputHandle, routedEdges } from './router.ts';
import { actionInputs, isCanvasTextNode, isImageActionType, isCanvasImageNode, isCanvasVideo, isVideoComposerNode, type AppNode } from './types.ts';
import { videoAudioHandles, videoImageHandles, videoInputHandles } from './videoComposer.ts';
import { videoCapabilities } from './apimartVideo.ts';

type SourceLink = Pick<Connection, 'source' | 'sourceHandle' | 'targetHandle'>;
type SelectionChoice = ConnectionChoice & { links: SourceLink[] };

function targetSlots(choice: ConnectionChoice) {
  if (isImageActionType(choice.itemId)) return actionInputs(choice.itemId);
  switch (choice.handleId) {
    case 'item-0': return batchSlots;
    case 'image-0': return choice.itemId === 'video' ? videoImageHandles.slice(0, videoCapabilities.seedance.imageMax) : imageInputHandles;
    case 'audio-0': return videoAudioHandles.slice(0, videoCapabilities.seedance.audioMax);
    case 'video-0': return videoInputHandles.slice(0, videoCapabilities.seedance.videoMax);
    default: return [choice.handleId];
  }
}

/** Only Concat Text accepts multiple selected outputs at the same input. */
export function selectionConnectionChoices(nodes: AppNode[], sourceIds: string[], edges: Edge[] = []): SelectionChoice[] {
  if (sourceIds.length < 2) return [];
  const byId = new Map(nodes.map(node => [node.id, node]));
  const sources = sourceIds.map(id => {
    const node = byId.get(id);
    const handleId = node?.type === 'batch' ? 'batch' : node?.type === 'router' ? 'out' : canvasOutputHandle(node) ?? null;
    return { id, handleId, choices: portChoices({ direction: 'source', handleId }, node, edges, nodes) };
  });
  if (sources.filter(source => source.handleId === 'batch').length > 1) return [];
  const result: SelectionChoice[] = [];
  for (const first of sources[0].choices) {
    if (first.itemId === 'batch' && sources.some(s => s.handleId !== sources[0].handleId)) continue;
    const occupied = new Set<string | null>();
    const links: SourceLink[] = [];
    for (const source of sources) {
      const choice = source.choices.find(item => item.itemId === first.itemId);
      const slot = choice && targetSlots(choice).find(handle => choice.itemId === 'concat-text' || !occupied.has(handle));
      if (!slot) break;
      occupied.add(slot);
      links.push({ source: source.id, sourceHandle: source.handleId, targetHandle: slot });
    }
    if (links.length === sources.length) result.push({ ...first, links });
  }
  return result;
}

/** New nodes use a top-center origin. Place their left midpoint on the loose wire
 * endpoint after the first usable reference has determined the rendered size. */
export function selectionTargetSize(node: AppNode, sources: AppNode[], nodes: AppNode[], edges: Edge[]) {
  if (node.type === 'concat-text') {
    const byId = new Map(nodes.map(n => [n.id, n]));
    const count = routedEdges(edges).filter(edge => {
      if (edge.target !== node.id) return false;
      const source = byId.get(edge.source);
      return source && isCanvasTextNode(source) && textOutputValue(source.data).trim();
    }).length;
    return { width: canvasImageBaseSize, height: actionHeight(count) };
  }
  if (node.type === 'overlay-image') return { width: canvasImageBaseSize, height: overlayHeight };
  if (isCanvasImageNode(node)) return canvasImageSize(composerAspectRatio(node.data));
  if (isVideoComposerNode(node)) {
    const image = sources.filter(isCanvasImageNode).map(selectedImageResult).find(Boolean);
    const reference = image ?? sources.filter(isCanvasVideo).find(source => source.data.asset)?.data.asset;
    return canvasImageSize(node.data.videoComposer?.ratio ?? '16:9', reference && hasImageDimensions(reference) ? reference : undefined);
  }
  return canvasImageSize('1:1');
}
