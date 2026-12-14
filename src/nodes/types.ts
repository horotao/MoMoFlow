import type { CanvasTechnique } from './technique.ts';
import type { ColorTag } from './colorTags';
import type { TextBilling, TextUsage } from './textPricing';
import type { AnnotationHistory, InteractiveEditData } from './interactiveEdit';
import type { GenerationRecord, OutputPolicy } from './executionGraph';
import type { SeedreamSettings } from './seedream';
import type { NanoBananaModel, NanoBananaSettings } from './nanoBanana';
import type { Node, BuiltInNode } from '@xyflow/react';
import type { SunburstParameter, SunburstProvider, SunburstSettings } from './sunburst';
import type { JSONContent } from '@tiptap/core';

export type TextDisplayMode = 'source-value' | 'value' | 'source';
export type TextReasoningEffort = 'low' | 'medium' | 'high' | 'xhigh' | 'max';
export interface PromptMention { nodeId: string; from: number; to: number }
export interface TextComposerData {
  mentions?: PromptMention[];
  prompt: string; format: 'txt' | 'md'; quantity: number; reasoningEffort?: TextReasoningEffort; webSearch?: boolean;
  selection: { modelIds: string[]; autoSelect: boolean; multiple: boolean };
}
export interface TextCitation { url: string; title: string; startIndex: number; endIndex: number }
export interface TextGenerationResult {
  techniqueBatchId?: string;
  id: string; text: string; prompt: string; model: string; responseId: string; createdAt: number; reasoningEffort?: TextReasoningEffort; webSearch?: boolean; citations?: TextCitation[]; usage?: TextUsage; billing?: TextBilling;
}
export type TextNode = Node<{ lessonPreset?: boolean; text: string; textSource?: 'split' | 'concat'; splitAutoOffsetY?: number; colorTags?: ColorTag[]; textComposer?: TextComposerData; textGeneration?: { model: string; responseId: string; createdAt: number }; textHistory?: TextGenerationResult[]; activeTextResultId?: string; label?: string; locked?: boolean; content?: JSONContent; variableCount?: number; displayMode?: TextDisplayMode }, 'text'>;
export type CanvasText = TextNode & { data: { textComposer: TextComposerData } };
export const isCanvasTextNode = (node: AppNode): node is CanvasText => node.type === 'text' && 'textComposer' in node.data && Boolean(node.data.textComposer);
export type FileAsset = {
  techniqueBatchId?: string;
  taskCredits?: number;
  // APIMart's grid task and one-based position, independent of the local queue ID.
  midjourney?: import('./midjourney').MidjourneySource;
  id: string; name: string; url: string; kind: 'image' | 'video' | 'audio' | '3d'; size?: number; width?: number; height?: number;
  mimeType?: string; duration?: number; createdAt?: number;
  // Preserve gray-mask semantics through pass-through nodes and saved snapshots.
  maskMode?: 'luminance';
  contentHash?: string; generation?: GenerationRecord;
  // Keep the original pixels so reopening Crop can expand beyond the last crop.
  crop?: { source: Omit<FileAsset, 'crop'>; rect: ImageCropRect };
};
export interface ImageCropRect { x: number; y: number; width: number; height: number }
export interface ImageInpaintInput { mode?: 'outpaint'; image: FileAsset; mask: FileAsset }
export type FileNode = Node<{ label?: string; locked?: boolean; asset?: FileAsset; assets?: FileAsset[]; activeAssetId?: string; viewMode?: 'single' | 'all'; orderBy?: 'date' | 'name'; annotations?: AnnotationHistory[] }, 'file'>;
export const isFileNode = (node: AppNode | undefined): node is FileNode => node?.type === 'file';
type ImageResults = { results?: FileAsset[]; activeResultId?: string; orderBy?: 'date' | 'name'; annotations?: AnnotationHistory[] };
export interface ImageComposerData {
  mentions?: PromptMention[];
  prompt: string;
  quantity: number;
  ratio: string;
  followReferenceRatio?: boolean;
  selection?: import('../components/image-prompt-node/imagePromptModels').ImagePromptModelSelection;
  modelSettings?: Record<string, Record<string, string>>;
}
export type SunburstNode = Node<SunburstSettings & OutputPolicy & ImageResults & { elementEdits?: import('./elementEditImages').ElementBoxEdit[]; lessonPreset?: { width: number; height: number }; colorTags?: ColorTag[]; composer?: ImageComposerData; imageSource?: 'imported'; inpaint?: ImageInpaintInput; provider?: SunburstProvider; variant?: 'Sunburst' | 'Flare'; label?: string; locked?: boolean; imageInputs: number; exposed?: SunburstParameter[] }, 'sunburst'>;
export const isSunburstNode = (node: AppNode): node is SunburstNode => node.type === 'sunburst';
export type CanvasImage = SunburstNode & { data: { composer: ImageComposerData } };
export const isCanvasImageNode = (node: AppNode): node is CanvasImage => isSunburstNode(node) && Boolean(node.data.composer);
export const isImportedCanvasImage = (node: AppNode) => isCanvasImageNode(node) && node.data.imageSource === 'imported';
export type NanoBananaNode = Node<NanoBananaSettings & OutputPolicy & ImageResults & { elementEdits?: import('./elementEditImages').ElementBoxEdit[]; model?: NanoBananaModel; label?: string; locked?: boolean; imageInputs: number; exposed?: (keyof NanoBananaSettings)[] }, 'nano-banana'>;
export type SeedreamNode = Node<SeedreamSettings & OutputPolicy & ImageResults & { label?: string; locked?: boolean; imageInputs: number; exposed?: (keyof SeedreamSettings)[] }, 'seedream'>;
export const isSeedreamNode = (node: AppNode): node is SeedreamNode => node.type === 'seedream';
export type ImageGeneratorNode = SunburstNode | NanoBananaNode | SeedreamNode;
export const isNanoBananaNode = (node: AppNode): node is NanoBananaNode => node.type === 'nano-banana';
export const isImageGeneratorNode = (node: AppNode | undefined): node is ImageGeneratorNode => Boolean(node && (isSeedreamNode(node) || isSunburstNode(node) || isNanoBananaNode(node)));
export type InteractiveEditNode = Node<InteractiveEditData, 'interactive-edit'>;
export const isInteractiveEditNode = (node: AppNode | undefined): node is InteractiveEditNode => node?.type === 'interactive-edit';

export type VideoModelId = 'seedance' | 'kling' | 'minimax' | 'magi' | 'happywan';
export interface VideoComposer {
  prompt: string; mentions?: PromptMention[];
  model: VideoModelId; ratio: string; seconds: number;
  modelOptions?: Partial<Record<VideoModelId, import('./apimartVideo').VideoOptions>>;
  selection?: { modelIds: VideoModelId[]; autoSelect: boolean; multiple: boolean };
}
export type CanvasVideo = Node<{ videoComposer?: VideoComposer; label: string; locked?: boolean; colorTags?: ColorTag[]; asset?: FileAsset; batchVideos?: FileAsset[]; lastFrame?: FileAsset }, 'video'>;
export const isCanvasVideo = (node?: AppNode): node is CanvasVideo => node?.type === 'video';
export const isVideoComposerNode = (node?: AppNode): node is CanvasVideo => isCanvasVideo(node) && Boolean(node.data.videoComposer || !node.data.asset);
export type CanvasAudio = Node<{ label: string; locked?: boolean; colorTags?: ColorTag[];
  audioComposer?: import('./audioComposer').AudioComposer;
  audioHistory?: import('./audioComposer').AudioResult[]; activeAudioId?: string;
}, 'audio'>;
export const isCanvasAudio = (node?: AppNode): node is CanvasAudio => node?.type === 'audio';
export type CanvasMediaNode = CanvasVideo | CanvasAudio;
export const isCanvasMediaNode = (node: AppNode): node is CanvasMediaNode => node.type === 'video' || node.type === 'audio';

export type BatchUpload = { id: string; text: string } | { id: string; asset: FileAsset };
export type CanvasBatch = Node<{ label: string; locked?: boolean; uploads?: BatchUpload[]; order?: string[] }, 'batch'>;

export const isCanvasBatch = (node?: AppNode): node is CanvasBatch => node?.type === 'batch';

export type CanvasSplitText = Node<import('./actionNode/splitText/settings').SplitData, 'split-text'>;
export type CanvasConcatText = Node<import('./actionNode/concatText/settings').ConcatData, 'concat-text'>;
export type CanvasTextAction = CanvasSplitText | CanvasConcatText;
export const isTextActionType = (type?: string): type is CanvasTextAction['type'] => type === 'split-text' || type === 'concat-text';
export type CanvasAction = CanvasImageAction | CanvasTextAction;
export const isActionType = (type?: string): type is CanvasAction['type'] => isTextActionType(type) || isImageActionType(type);
export const isCanvasAction = (node?: AppNode): node is CanvasAction =>
  (!!node && isTextActionType(node.type) && 'settings' in node.data) || isCanvasImageAction(node);
export type CanvasImageAction = CanvasBlur | CanvasGrade | CanvasTint | CanvasShader | CanvasFilter | CanvasOverlay;
export type CanvasOverlay = Node<import('./actionNode/overlayImage/settings').OverlayData, 'overlay-image'>;
export const actionInputs = (type?: string) => type === 'overlay-image' ? ['image-0', 'image-1'] : ['image-0'];
export const isImageActionType = (type?: string): type is CanvasImageAction['type'] => type === 'blur' || type === 'color-grade' || type === 'color-tint' || type === 'shader-effect' || type === 'image-filter' || type === 'overlay-image';
export type CanvasShader = Node<import('./actionNode/shaderEffect/settings').ShaderData, 'shader-effect'>;
export type CanvasFilter = Node<import('./actionNode/imageFilter/settings').FilterData, 'image-filter'>;
export const isCanvasShader = (node?: AppNode): node is CanvasShader => node?.type === 'shader-effect' && 'settings' in node.data;
export const isCanvasFilter = (node?: AppNode): node is CanvasFilter => node?.type === 'image-filter' && 'settings' in node.data;
export type CanvasTint = Node<import('./actionNode/colorTint/settings').TintData, 'color-tint'>;
export const isCanvasTint = (node?: AppNode): node is CanvasTint => node?.type === 'color-tint' && 'settings' in node.data;
export type CanvasGrade = Node<import('./actionNode/colorGrade/settings').GradeData, 'color-grade'>;
export const isCanvasGrade = (node?: AppNode): node is CanvasGrade => node?.type === 'color-grade' && 'settings' in node.data;
export type CanvasBlur = Node<import('./actionNode/blur/settings').BlurData, 'blur'>;
export const isCanvasBlur = (node?: AppNode): node is CanvasBlur => node?.type === 'blur' && 'settings' in node.data && Array.isArray(node.data.strokes);
export const isCanvasImageAction = (node?: AppNode): node is CanvasImageAction => isCanvasBlur(node) || isCanvasGrade(node) || isCanvasTint(node) || isCanvasShader(node) || isCanvasFilter(node) || (node?.type === 'overlay-image' && 'settings' in node.data);
export type CanvasExport = Node<{ label: string; locked?: boolean; naming?: import('./exportNames').ExportNaming }, 'export'>;
export const isCanvasExport = (node?: AppNode): node is CanvasExport => node?.type === 'export';
export type CanvasRouter = Node<{ label: string; labelEdited?: boolean; locked?: boolean }, 'router'>;
export const isCanvasRouter = (node?: AppNode): node is CanvasRouter => node?.type === 'router';

export type CanvasGroup = Node<{ label: string; color?: string; locked?: boolean }, 'canvas-group'>;
export const isCanvasGroup = (node: AppNode | undefined): node is CanvasGroup => node?.type === 'canvas-group';

export type AppNode = CanvasTechnique | ImageGeneratorNode | TextNode | FileNode | InteractiveEditNode | CanvasGroup | CanvasBatch | CanvasAction | CanvasExport | CanvasRouter | CanvasMediaNode | BuiltInNode;

export const isNodeLocked = (node: AppNode | undefined): boolean => Boolean(node && 'locked' in node.data && node.data.locked);
