import { TechniqueNode } from '../components/technique/TechniqueNode';
import type { NodeTypes } from '@xyflow/react';
import { CanvasImageNode } from './CanvasImageNode';
import { CanvasTextNode } from './CanvasTextNode';
import { CanvasVideoNode } from './CanvasVideoNode';
import { CanvasAudioNode } from './CanvasAudioNode';
import { CanvasBatchNode } from './CanvasBatchNode';
import { ConcatTextNode } from './actionNode/concatText/ConcatTextNode';
import { SplitTextNode } from './actionNode/splitText/SplitTextNode';
import { ImageActionNode } from './actionNode/shared/ImageActionNode';
import { CanvasExportNode } from './CanvasExportNode';
import { CanvasRouterNode } from './CanvasRouterNode';
import { CanvasGroupNode } from './CanvasGroupNode';
import type { AppNode } from './types';

export const initialNodes: AppNode[] = [];
export const nodeTypes = { technique: TechniqueNode, sunburst: CanvasImageNode, text: CanvasTextNode, video: CanvasVideoNode, audio: CanvasAudioNode, batch: CanvasBatchNode, 'split-text': SplitTextNode, 'concat-text': ConcatTextNode, blur: ImageActionNode, 'color-grade': ImageActionNode, 'color-tint': ImageActionNode, 'shader-effect': ImageActionNode, 'image-filter': ImageActionNode, 'overlay-image': ImageActionNode, export: CanvasExportNode, router: CanvasRouterNode, 'canvas-group': CanvasGroupNode } satisfies NodeTypes;
