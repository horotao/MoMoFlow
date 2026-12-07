import { defaultRouterLabel, routerSize } from '../nodes/router.ts';
import { defaultAudioComposer } from '../nodes/audioComposer.ts';
import { defaultVideoComposer } from '../nodes/videoComposer.ts';
import { sunburstPreset } from './imageNodePresets.ts';
import { anchorCanvasImage, canvasImageSize } from '../nodes/canvasImageGeometry.ts';
import type { AddNodeType } from './add-node-menu/addNodeEntries.ts';
import type { SunburstNode, CanvasText, CanvasBatch, CanvasGrade, CanvasTint, CanvasShader, CanvasFilter, CanvasOverlay, CanvasSplitText, CanvasConcatText, CanvasBlur, CanvasExport, CanvasRouter, CanvasMediaNode, CanvasVideo, CanvasAudio } from '../nodes/types';

export type LibraryNode = SunburstNode | CanvasText | CanvasMediaNode | CanvasRouter | CanvasBatch | CanvasGrade | CanvasTint | CanvasShader | CanvasFilter | CanvasOverlay | CanvasSplitText | CanvasConcatText | CanvasBlur | CanvasExport;

export const libraryNodeFactories = {
  image: (position: { x: number; y: number }): SunburstNode => {
    const preset = sunburstPreset.newNodeData();
    return anchorCanvasImage<SunburstNode>({ id: crypto.randomUUID(), position, selected: true, type: 'sunburst', data: { ...preset } });
  },
  text: (position: { x: number; y: number }): CanvasText => anchorCanvasImage<CanvasText>({
    id: crypto.randomUUID(), type: 'text', position, selected: true,
    data: {
      text: '', label: 'Text',
      textComposer: {
        prompt: '', format: 'txt', quantity: 1, reasoningEffort: 'medium', webSearch: false,
        selection: { modelIds: ['gpt-6.2-sol'], autoSelect: false, multiple: false },
      },
    },
  }),
  video: (position: { x: number; y: number }): CanvasVideo => ({
    id: crypto.randomUUID(), type: 'video', origin: [.5, 0], selected: true,
    position: { x: position.x + canvasImageSize(defaultVideoComposer.ratio).width / 2, y: position.y },
    data: { label: 'Video', videoComposer: { ...defaultVideoComposer } },
  }),
  audio: (position: { x: number; y: number }): CanvasAudio => anchorCanvasImage<CanvasAudio>({
    id: crypto.randomUUID(), type: 'audio', position, selected: true,
    data: { label: 'Audio', audioComposer: { ...defaultAudioComposer } },
  }),
  batch: (position: { x: number; y: number }): CanvasBatch => anchorCanvasImage<CanvasBatch>({
    id: crypto.randomUUID(), type: 'batch', selected: true, position, data: { label: 'Batch' },
  }),
  router: (position: { x: number; y: number }): CanvasRouter => ({
    id: crypto.randomUUID(), type: 'router', origin: [.5, 0], selected: true,
    position: { x: position.x + routerSize.width / 2, y: position.y }, data: { label: defaultRouterLabel },
  }),
  'color-grade': (position: { x: number; y: number }): CanvasGrade => anchorCanvasImage<CanvasGrade>({
    id: crypto.randomUUID(), type: 'color-grade', selected: true, position, data: { label: 'Color Grade Image', settings: {} },
  }),
  'color-tint': (position: { x: number; y: number }): CanvasTint => anchorCanvasImage<CanvasTint>({
    id: crypto.randomUUID(), type: 'color-tint', selected: true, position, data: { label: 'Color Tint Image', settings: {} },
  }),
  'shader-effect': (position: { x: number; y: number }): CanvasShader => anchorCanvasImage<CanvasShader>({
    id: crypto.randomUUID(), type: 'shader-effect', selected: true, position, data: { label: 'Shader Effect', settings: {} },
  }),
  'image-filter': (position: { x: number; y: number }): CanvasFilter => anchorCanvasImage<CanvasFilter>({
    id: crypto.randomUUID(), type: 'image-filter', selected: true, position, data: { label: 'Image Filter', settings: {} },
  }),
  'overlay-image': (position: { x: number; y: number }): CanvasOverlay => anchorCanvasImage<CanvasOverlay>({
    id: crypto.randomUUID(), type: 'overlay-image', selected: true, position, data: { label: 'Overlay Image', settings: {} },
  }),
  'concat-text': (position: { x: number; y: number }): CanvasConcatText => anchorCanvasImage<CanvasConcatText>({
    id: crypto.randomUUID(), type: 'concat-text', selected: true, position, data: { label: 'Concat Text', settings: {} },
  }),
  'split-text': (position: { x: number; y: number }): CanvasSplitText => anchorCanvasImage<CanvasSplitText>({
    id: crypto.randomUUID(), type: 'split-text', selected: true, position, data: { label: 'Split Text', settings: {} },
  }),
  blur: (position: { x: number; y: number }): CanvasBlur => anchorCanvasImage<CanvasBlur>({
    id: crypto.randomUUID(), type: 'blur', selected: true, position, data: { label: 'Blur', settings: {}, strokes: [] },
  }),
  export: (position: { x: number; y: number }): CanvasExport => anchorCanvasImage<CanvasExport>({
    id: crypto.randomUUID(), type: 'export', selected: true, position, data: { label: '导出' },
  }),
} satisfies Record<AddNodeType, (position: { x: number; y: number }) => LibraryNode>;

export function createLibraryNode(id: 'color-grade', position: { x: number; y: number }): CanvasGrade;
export function createLibraryNode(id: 'color-tint', position: { x: number; y: number }): CanvasTint;
export function createLibraryNode(id: 'shader-effect', position: { x: number; y: number }): CanvasShader;
export function createLibraryNode(id: 'image-filter', position: { x: number; y: number }): CanvasFilter;
export function createLibraryNode(id: 'overlay-image', position: { x: number; y: number }): CanvasOverlay;
export function createLibraryNode(id: 'concat-text', position: { x: number; y: number }): CanvasConcatText;
export function createLibraryNode(id: 'split-text', position: { x: number; y: number }): CanvasSplitText;
export function createLibraryNode(id: 'blur', position: { x: number; y: number }): CanvasBlur;
export function createLibraryNode(id: 'batch', position: { x: number; y: number }): CanvasBatch;
export function createLibraryNode(id: 'export', position: { x: number; y: number }): CanvasExport;
export function createLibraryNode(id: 'router', position: { x: number; y: number }): CanvasRouter;
export function createLibraryNode(id: 'image', position: { x: number; y: number }): SunburstNode;
export function createLibraryNode(id: 'text', position: { x: number; y: number }): CanvasText;
export function createLibraryNode(id: 'video' | 'audio', position: { x: number; y: number }): CanvasMediaNode;
export function createLibraryNode(id: AddNodeType, position: { x: number; y: number }): LibraryNode;
export function createLibraryNode(id: string, position: { x: number; y: number }): LibraryNode | undefined;
export function createLibraryNode(id: string, position: { x: number; y: number }): LibraryNode | undefined {
  if (!Object.prototype.hasOwnProperty.call(libraryNodeFactories, id)) return undefined;
  return libraryNodeFactories[id as AddNodeType](position);
}
