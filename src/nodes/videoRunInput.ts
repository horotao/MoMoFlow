import { selectedAudioAsset } from './audioPreview.ts';
import { textOutputValue } from './textGeneration.ts';
import { activeVideoFrameHandles, isVideoFrameHandle, videoAudioHandles, videoFrameHandles, videoImageHandles, videoInputHandles } from './videoComposer.ts';
import { requireVideoReferences, videoOptions } from './apimartVideo.ts';
import { selectedImageResult } from './annotationGraph.ts';
import { isCanvasAudio, isCanvasTextNode, isCanvasVideo, isImageGeneratorNode, type AppNode, type FileAsset, type VideoComposer } from './types.ts';

export function videoRunInput(id: string, config: VideoComposer, graph: { nodes: AppNode[]; edges: import('@xyflow/react').Edge[] }) {
  const liveEdges = graph.edges.filter(edge => edge.target === id);
  const textEdge = liveEdges.find(edge => edge.targetHandle === 'prompt');
  const upstream = textEdge ? graph.nodes.find(node => node.id === textEdge.source) : undefined;
  const runPrompt = textEdge ? upstream && isCanvasTextNode(upstream) ? textOutputValue(upstream.data) : '' : config.prompt;
  const inputs = (handles: string[], resolve: (node: AppNode | undefined) => FileAsset | undefined) => handles.flatMap(handle => {
    const edge = liveEdges.find(edge => edge.targetHandle === handle);
    if (!edge) return [];
    const asset = resolve(graph.nodes.find(node => node.id === edge.source));
    if (!asset) throw new Error('有连接的参考素材尚未就绪，请先生成或导入素材。');
    return [{ nodeId: edge.source, asset }];
  });
  const options = videoOptions(config);
  const useFrames = options.imageMode === 'first-last';
  const explicitMode = config.model === 'happywan' || config.model === 'seedance';
  if (useFrames) {
    if (liveEdges.some(({ targetHandle }) => videoImageHandles.includes(targetHandle ?? '') || videoInputHandles.includes(targetHandle ?? '') || videoAudioHandles.includes(targetHandle ?? ''))) {
      throw new Error('帧图片不能与普通参考素材混用。请断开参考素材或切换生成模式。');
    }
    if (explicitMode) {
      const required = activeVideoFrameHandles(config);
      if (!required.every(handle => liveEdges.some(edge => edge.targetHandle === handle))
        || liveEdges.some(edge => isVideoFrameHandle(edge.targetHandle) && !required.includes(edge.targetHandle ?? ''))) {
        throw new Error('请按所选生成模式连接对应的帧图片。');
      }
    } else if (config.model === 'magi') {
      if (!liveEdges.some(edge => edge.targetHandle === 'first-frame')) throw new Error('请连接首帧图片，尾帧可选。');
    } else if (!videoFrameHandles.every(handle => liveEdges.some(edge => edge.targetHandle === handle))) {
      throw new Error('请分别连接首帧和尾帧图片。');
    }
  }
  if (explicitMode && !useFrames && liveEdges.some(edge => isVideoFrameHandle(edge.targetHandle))) {
    throw new Error('请断开帧图片，再连接参考素材。');
  }
  const images = inputs([...videoFrameHandles, ...videoImageHandles], node => isImageGeneratorNode(node) ? selectedImageResult(node) : undefined);
  const videos = inputs(videoInputHandles, node => isCanvasVideo(node) ? node.data.asset : undefined).map(ref => ref.asset);
  const audio = inputs(videoAudioHandles, node => isCanvasAudio(node) ? selectedAudioAsset(node.data) : undefined).map(ref => ref.asset);
  requireVideoReferences(options.mode, images.length, videos.length, audio.length);
  return { runPrompt, mentions: textEdge ? undefined : config.mentions, images, videos, audio };
}
