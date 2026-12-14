import type { Edge } from '@xyflow/react';
import { addNodeEntries } from '../components/add-node-menu/addNodeEntries.ts';
import { libraryNodeFactories } from '../components/libraryCatalog.ts';
import { actionHeight, overlayHeight } from './actionNode/shared/geometry.ts';
import { referenceRatioSettings } from './imageReferenceRatio.ts';
import { nanoBanana3ExtModel, nanoBananaMaxImages } from './nanoBanana.ts';
import { defaultSunburstSettings } from './sunburst.ts';
import type { UpscaleRequest, UpscaleResolution } from './imageUpscale';
import { canvasImageBaseSize, canvasImageSize } from './canvasImageGeometry.ts';
import { isImageActionType, type CanvasImage, type CanvasImageAction } from './types.ts';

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
