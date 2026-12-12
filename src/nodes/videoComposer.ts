import type { VideoComposer } from './types';
import { normalizeVideoComposer, videoCapabilities, videoModelId, videoOptions } from './apimartVideo.ts';

export const videoModels = [
  { id: 'seedance', name: 'Seedance 2.5 Flash', brand: 'bytedance', description: '支持文生视频、多模态参考、首帧、首尾帧、视频编辑和延长，可生成最长 30 秒的 480p 或 720p 视频。' },
  { id: 'kling', name: 'Kling V4 Flash', brand: 'kling', description: '快手可灵 Kling 4.0 中更快、更具性价比的一档，用同一个模型 ID 完成文生视频、首帧图生视频、参考生视频、视频编辑与续写。每段视频 3～20 秒、720p，均带音轨。' },
  { id: 'minimax', name: 'MiniMax H3', brand: 'minimax', description: 'MiniMax H3 可生成最长 15 秒的 2K 视频，并带原生立体声音频。' },
  { id: 'happywan', name: 'HappyWan', brand: 'happywan', description: '支持文本、首尾帧、多模态参考、视频编辑和延长，可生成 2–45 秒的 480P、720P 或 1080P 视频。' },
  { id: 'magi', name: 'MAGI-2', brand: 'sand', description: 'Sand AI 视频模型，支持文生视频、首尾帧和图片、视频、音频参考，输出 4–30 秒的 1080p 视频。' },
] as const;
export const defaultVideoComposer: VideoComposer = { prompt: '', model: 'seedance', ratio: '16:9', seconds: 5 };
export const videoImageHandles = Array.from({ length: videoCapabilities.happywan.imageMax }, (_, i) => `image-${i}`);
export const videoFrameHandles = ['first-frame', 'last-frame'] as const;
export function usesDedicatedFrameInputs(composer: VideoComposer) {
  return videoModelId(composer) !== 'minimax' && videoOptions(composer).imageMode === 'first-last';
}

export function activeVideoFrameHandles(composer: VideoComposer): readonly string[] {
  const { mode, imageMode } = videoOptions(composer);
  if (imageMode !== 'first-last') return [];
  if (mode === 'first') return ['first-frame'];
  if (mode === 'last') return ['last-frame'];
  return videoFrameHandles;
}
export const isVideoFrameHandle = (handle?: string | null) => handle === 'first-frame' || handle === 'last-frame';
export const videoInputHandles = Array.from({ length: videoCapabilities.happywan.videoMax }, (_, i) => `video-${i}`);

export const videoAudioHandles = Array.from({ length: videoCapabilities.happywan.audioMax }, (_, i) => `audio-${i}`);

export function acceptsVideoAudio(composer = defaultVideoComposer) {
  const model = videoModelId(composer);
  if (model === 'happywan') {
    const options = videoOptions(composer, model);
    return options.imageMode !== 'first-last' && options.mode !== 'extend';
  }
  return (model === 'seedance' || model === 'magi') && videoOptions(composer, model).imageMode !== 'first-last';
}

export function videoModelDisplay(composer: VideoComposer) {
  const selection = normalizeVideoComposer(composer).selection!;
  const model = videoModels.find(item => item.id === selection.modelIds[0]) ?? videoModels[0];
  return { selection, label: model.name, brand: model.brand };
}
