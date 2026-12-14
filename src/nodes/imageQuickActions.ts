import type { Edge, ReactFlowInstance } from '@xyflow/react';
import { addNodeEntries } from '../components/add-node-menu/addNodeEntries.ts';
import { libraryNodeFactories } from '../components/libraryCatalog.ts';
import { actionHeight, overlayHeight } from './actionNode/shared/geometry.ts';
import { selectedImageResult } from './annotationGraph.ts';
import { savedImagePrompt } from './generationRecord.ts';
import { midjourneyModel, midjourneySource, midjourneyVariationLabels, type MidjourneyVariationChoice } from './midjourney.ts';
import { imageInputHandles } from './connectionRules.ts';
import { referenceRatioSettings } from './imageReferenceRatio.ts';
import { nanoBanana3ExtModel, nanoBananaMaxImages } from './nanoBanana.ts';
import { defaultSunburstSettings } from './sunburst.ts';
import type { UpscaleRequest, UpscaleResolution } from './imageUpscale';
import { canvasImageBaseSize, canvasImageSize } from './canvasImageGeometry.ts';
import { isImageActionType, type AppNode, type CanvasImage, type CanvasImageAction } from './types.ts';

export type ImageActionNodeType = CanvasImageAction['type'];
export type QuickImageActionType = 'color-grade' | 'image-filter' | 'blur';

export interface ImageActionMenuItem {
  type: ImageActionNodeType;
  label: string;
  description: string;
  dualInput: boolean;
}

const quickActionTypes: readonly QuickImageActionType[] = ['color-grade', 'image-filter', 'blur'];
const quickActionSet = new Set<ImageActionNodeType>(quickActionTypes);

const allImageActions: readonly ImageActionMenuItem[] = addNodeEntries
  .filter((entry): entry is typeof entry & { type: ImageActionNodeType } => isImageActionType(entry.type))
  .map(entry => ({
    type: entry.type,
    label: entry.label,
    description: entry.description,
    dualInput: entry.type === 'overlay-image',
  }));

const actionByType = new Map(allImageActions.map(item => [item.type, item]));

export const quickImageActions: readonly ImageActionMenuItem[] = quickActionTypes.map(type => actionByType.get(type)!);

export const moreImageActions: readonly ImageActionMenuItem[] = allImageActions.filter(item => !quickActionSet.has(item.type));

export function filterImageActions(items: readonly ImageActionMenuItem[], query: string): ImageActionMenuItem[] {
  const term = query.trim().toLowerCase();
  if (!term) return [...items];
  return items.filter(item => `${item.type} ${item.type.replace('-', ' ')} ${item.label} ${item.description}`.toLowerCase().includes(term));
}

export type NodeRect = { x: number; y: number; width: number; height: number };

const outputGap = 64;
const obstacleMargin = 32;

export function placeQuickImageAction(
  source: NodeRect,
  occupied: readonly NodeRect[],
  type: ImageActionNodeType = 'color-grade',
): { x: number; y: number } {
  return placeImageOutput(source, occupied, {
    width: canvasImageBaseSize,
    height: type === 'overlay-image' ? overlayHeight : actionHeight(1),
  });
}

export function placeImageOutput(source: NodeRect, occupied: readonly NodeRect[], { width, height }: Pick<NodeRect, 'width' | 'height'>) {
  let x = source.x + source.width + outputGap;
  const y = source.y;
  for (const other of [...occupied].sort((a, b) => a.x - b.x)) {
    if (y < other.y + other.height && y + height > other.y && x < other.x + other.width + obstacleMargin && x + width + obstacleMargin > other.x) {
      x = other.x + other.width + outputGap;
    }
  }
  return { x, y };
}

// Keep the current zoom and only pan if the new preview would be obscured.
export function revealImageOutput(flow: ReactFlowInstance<AppNode>, canvas: HTMLElement, x: number, width: number) {
  const viewport = flow.getViewport();
  const bounds = canvas.getBoundingClientRect();
  const inspector = canvas.querySelector('.image-inspector')?.getBoundingClientRect();
  const right = (inspector?.left ?? bounds.right) - bounds.left - 24;
  const left = x * viewport.zoom + viewport.x;
  const shift = Math.min(left - 80, left + width * viewport.zoom - right);
  if (shift > 0) void flow.setViewport({ ...viewport, x: viewport.x - shift }, {
    duration: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 220, interpolate: 'linear',
  });
}

export function buildMidjourneyVariation(source: CanvasImage, choice: MidjourneyVariationChoice, bounds: NodeRect, occupied: readonly NodeRect[]) {
  const asset = selectedImageResult(source);
  const grid = midjourneySource(asset);
  if (source.id !== choice.sourceNodeId || !asset || asset.id !== choice.sourceId || !grid) {
    throw new Error('Midjourney 原图已变化，请重新选择。');
  }
  const prompt = savedImagePrompt(asset);
  const size = canvasImageSize('auto', asset);
  const position = placeImageOutput(bounds, occupied, size);
  const node: CanvasImage = {
    id: crypto.randomUUID(), type: 'sunburst', origin: [.5, 0], selected: true,
    position: { x: position.x + size.width / 2, y: position.y },
    data: {
      ...defaultSunburstSettings, label: midjourneyVariationLabels[choice.strength], provider: 'apimart', imageInputs: imageInputHandles.length,
      composer: {
        prompt: prompt ?? '', quantity: 1, ratio: '1:1', followReferenceRatio: true,
        selection: { modelIds: [midjourneyModel], multiple: false, autoSelect: false },
        modelSettings: { midjourney: { ...source.data.composer.modelSettings?.midjourney } },
      },
    },
  };
  // Match the chosen image once. Browsing the source later must not resize this branch.
  Object.assign(node.data, referenceRatioSettings(node.data, asset));
  delete node.data.composer.followReferenceRatio;
  const edge: Edge = { id: crypto.randomUUID(), source: source.id, sourceHandle: 'result', target: node.id, targetHandle: 'image-0' };
  const variation = { ...choice, taskId: grid.taskId, index: grid.index, width: asset.width, height: asset.height, prompt };
  return { node, edge, variation, position, size };
}

export function createUpscaleNode(position: CanvasImage['position'], dimensions: Pick<UpscaleRequest, 'width' | 'height'>, resolution: UpscaleResolution): CanvasImage {
  const node: CanvasImage = {
    id: crypto.randomUUID(), type: 'sunburst', origin: [.5, 0], selected: true,
    position: { x: position.x + canvasImageSize('auto', dimensions).width / 2, y: position.y },
    data: {
      ...defaultSunburstSettings, label: `放大图片 · ${resolution}`, provider: 'apimart', imageInputs: nanoBananaMaxImages,
      composer: {
        prompt: '', quantity: 1, ratio: 'auto',
        selection: { modelIds: ['nano-banana-3'], multiple: false, autoSelect: false },
        modelSettings: { 'nano-banana-3': { channel: nanoBanana3ExtModel, resolution } },
      },
    },
  };
  Object.assign(node.data, referenceRatioSettings(node.data, dimensions));
  return node;
}

export function buildQuickImageAction(
  sourceId: string,
  type: ImageActionNodeType,
  source: NodeRect,
  occupied: readonly NodeRect[],
): { node: CanvasImageAction; edge: Edge } {
  const position = placeQuickImageAction(source, occupied, type);
  const node = libraryNodeFactories[type](position);
  const edge: Edge = {
    id: crypto.randomUUID(),
    source: sourceId,
    target: node.id,
    sourceHandle: 'result',
    targetHandle: 'image-0',
  };
  return { node, edge };
}
