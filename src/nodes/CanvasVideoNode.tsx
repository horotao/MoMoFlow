import { useModelTaskStore } from '../components/useModelTasks';
import { useBatchReference } from './useBatchReference';
import { batchBindings, batchGraph } from './batch';
import type { CanvasBatch } from './types';
import { routedEdges } from './router.ts';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Handle, Position, useEdges, useNodesData, useReactFlow, useStore, useUpdateNodeInternals, type NodeProps } from '@xyflow/react';
import { nodeNoticeId, useCanvasNotifications } from '../components/CanvasNotificationsContext';
import { Video } from 'lucide-react';
import { ImagePromptNode } from '../components/image-prompt-node/ImagePromptNode';
import { ImagePromptIcon } from '../components/image-prompt-node/ImagePromptIcon';
import { InputPortRing } from '../components/image-prompt-node/InputPortRing';
import { ImportedMediaToolbar } from '../components/image-prompt-node/ImportedMediaToolbar';
import { selectedAudioAsset } from './audioPreview';
import { assetResources } from './assetResources';
import { canvasImageSize, hasImageDimensions } from './canvasImageGeometry';
import { CanvasVideoPlayer } from './CanvasVideoPlayer';
import { CanvasVideoToolbar } from './CanvasVideoToolbar';
import { CanvasVideoInspector } from './CanvasVideoInspector';
import { useCanvasMentions } from './CanvasMentionContext';
import { readCanvasVideo } from './importCanvasVideo';
import { downloadAsset, measureAsset } from './fileMedia';
import { composerRunEvent, type ComposerRunRequest } from './canvasComposerRun';
import { textOutputValue } from './textGeneration';
import { activeVideoFrameHandles, acceptsVideoAudio, videoAudioHandles, defaultVideoComposer, videoFrameHandles, videoImageHandles, videoInputHandles, videoModelDisplay } from './videoComposer';
import { generateApimartVideo, videoStopNotice } from './apimartVideoClient';
import { normalizeVideoComposer, videoCapabilities, videoGenerationCredits, videoOptions } from './apimartVideo';
import { selectedImageResult } from './annotationGraph';
import { usePublishNodeGeneration } from './visibleCanvasText';
import { isCanvasAudio, isCanvasTextNode, isCanvasVideo, isImageGeneratorNode, isNodeLocked, type AppNode, type CanvasAudio, type CanvasImage, type CanvasText, type CanvasVideo, type FileAsset, type VideoComposer } from './types';

function videoRunInput(id: string, config: VideoComposer, graph: { nodes: AppNode[]; edges: import('@xyflow/react').Edge[] }) {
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
  if (useFrames && liveEdges.some(edge => videoImageHandles.includes(edge.targetHandle ?? '') || videoInputHandles.includes(edge.targetHandle ?? ''))) {
    throw new Error(`首尾帧模式只接收帧图片。请断开普通参考素材，或切换到${config.model === 'happywan' ? '「文本或参考素材」' : config.model === 'magi' ? '「参考素材」' : ' Auto'}。`);
  }
  if (useFrames) {
    if (config.model === 'happywan') {
      const required = activeVideoFrameHandles(config);
      if (!required.every(handle => liveEdges.some(edge => edge.targetHandle === handle))
        || liveEdges.some(edge => videoFrameHandles.some(handle => handle === edge.targetHandle) && !required.includes(edge.targetHandle ?? ''))) {
        throw new Error('请按所选生成模式连接对应的帧图片。');
      }
    } else if (config.model === 'magi') {
      if (!liveEdges.some(edge => edge.targetHandle === 'first-frame')) throw new Error('请连接首帧图片，尾帧可选。');
    } else if (!videoFrameHandles.every(handle => liveEdges.some(edge => edge.targetHandle === handle))) {
      throw new Error('请分别连接首帧和尾帧图片。');
    }
  }
  if (config.model === 'happywan' && !useFrames && liveEdges.some(edge => videoFrameHandles.some(handle => handle === edge.targetHandle))) {
    throw new Error('请断开帧图片，再连接参考素材。');
  }
  const images = inputs([...videoFrameHandles, ...videoImageHandles], node => isImageGeneratorNode(node) ? selectedImageResult(node) : undefined);
  const videos = inputs(videoInputHandles, node => isCanvasVideo(node) ? node.data.asset : undefined).map(ref => ref.asset);
  const audio = inputs(videoAudioHandles, node => isCanvasAudio(node) ? selectedAudioAsset(node.data) : undefined).map(ref => ref.asset);
  return { runPrompt, mentions: textEdge ? undefined : config.mentions, images, videos, audio };
}

function inputSlots(handles: string[], occupied: Set<string | null | undefined>, enabled: boolean, limit = handles.length) {
  const free = handles.slice(0, limit).find(handle => !occupied.has(handle));
  return handles.filter(handle => handle === free || occupied.has(handle)).map(handle =>
    <Handle key={handle} type="target" position={Position.Left} id={handle}
      isConnectable={enabled && handle === free} style={{ pointerEvents: handle === free ? undefined : 'none' }} />);
}

export function CanvasVideoNode({ id, data, selected, isConnectable }: NodeProps<CanvasVideo>) {
  const batchReference = useBatchReference(id);
  const { getNodes, getNode, getEdges, updateNodeData, setNodes, setEdges } = useReactFlow<AppNode>();
  const hideToolbar = useStore(state => state.userSelectionActive || state.nodes.filter(node => node.selected).length > 1
    || (!selected && state.transform[2] <= .14));
  const canvas = useStore(state => state.domNode);
  const input = useRef<HTMLInputElement>(null);
  const player = useRef<HTMLDivElement>(null);
  const pendingUrls = useRef<string[]>([]);
  const submittedTask = useRef<string>();
  const job = useRef<AbortController>();
  const [generation, setGeneration] = useState<{ id: number; startedAt: number; estimatedSeconds: number; ratio: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const { feedback } = useModelTaskStore();
  const { show: showNotice, dismiss: dismissNotice } = useCanvasNotifications();
  const videoNoticeKey = `${id}:video`;
  const [controlsHost, setControlsHost] = useState<HTMLDivElement | null>(null);
  const { asset, label, locked } = data;
  const composer = normalizeVideoComposer(data.videoComposer ?? defaultVideoComposer);
  const cap = videoCapabilities[composer.model];
  const imported = Boolean(asset && !data.videoComposer);
  const model = videoModelDisplay(composer);
  const edges = routedEdges(useEdges());
  const incoming = useMemo(() => edges.filter(edge => edge.target === id), [edges, id]);
  const occupied = new Set(incoming.map(edge => edge.targetHandle));
  const sourceIds = useMemo(() => incoming.map(edge => edge.source), [incoming]);
  const sources = useNodesData<CanvasBatch | CanvasAudio | CanvasImage | CanvasText | CanvasVideo>(sourceIds);
  const promptEdge = incoming.find(edge => edge.targetHandle === 'prompt');
  const promptSource = sources.find(source => source.id === promptEdge?.source);
  const prompt = promptEdge ? promptSource?.type === 'batch' ? (batchReference?.prompt ?? '') : promptSource?.type === 'text' ? textOutputValue(promptSource.data) : '' : composer.prompt;
  const mentions = useCanvasMentions(id);
  const frameMode = videoOptions(composer).imageMode === 'first-last';
  const options = videoOptions(composer);
  const dedicatedFrames = frameMode && (composer.model === 'happywan' || composer.model === 'magi');
  const magiFrames = composer.model === 'magi' && frameMode;
  const audioEnabled = !imported && acceptsVideoAudio(composer);
  const mediaInputs = [...videoFrameHandles, ...videoImageHandles, ...videoInputHandles, ...videoAudioHandles].flatMap(handle => {
    const edge = incoming.find(edge => edge.targetHandle === handle);
    if (!edge) return [];
    const source = sources.find(node => node.id === edge.source);
    const kind: 'audio' | 'video' | 'image' = videoAudioHandles.includes(handle) ? 'audio' : videoInputHandles.includes(handle) ? 'video' : 'image';
    const asset = source?.type === 'sunburst' ? selectedImageResult(source) : source?.type === 'video' ? source.data.asset : source?.type === 'audio' ? selectedAudioAsset(source.data) : undefined;
    const name = kind === 'audio' ? asset?.name ?? source?.data.label ?? 'Audio' : kind === 'image' ? asset?.name || source?.data.label || '上游 Image' : source?.data.label || 'Video';
    let videoImageRole: 'First' | 'Last' | 'Ref' | undefined;
    if (frameMode && kind === 'image') {
      videoImageRole = handle === 'first-frame' ? 'First' : handle === 'last-frame' ? 'Last' : 'Ref';
    }
    return [{ id: edge.id, kind, asset, url: asset?.url, name, videoImageRole }];
  });
  const estimatedCredits = useStore(state => {
    if (!selected || imported) return;
    const graph = { nodes: state.nodes as AppNode[], edges: routedEdges(state.edges) };
    try {
      let total = 0;
      for (const binding of batchBindings(id, graph)) {
        const plan = videoRunInput(id, composer, batchGraph(graph, binding));
        const credits = videoGenerationCredits(composer, plan.images.length, plan.videos.map(asset => asset.duration));
        if (credits === undefined) return;
        total += credits;
      }
      return total;
    } catch { return undefined; } // Connected batch or reference assets may still be loading.
  });
  const references = promptEdge ? [{ id: promptEdge.id, kind: 'text' as const, name: promptSource?.data.label || '上游 Text' }, ...mediaInputs] : mediaInputs;
  const followsInputRatio = composer.model === 'happywan' ? options.mode === 'edit' || options.mode === 'extend' : composer.model === 'magi' ? magiFrames : mediaInputs.some(input => input.kind !== 'audio');
  const reference = followsInputRatio
    ? mediaInputs.find(input => input.asset && (magiFrames ? input.videoImageRole === 'First' : input.kind !== 'audio'))?.asset
    : undefined;
  const [measured, setMeasured] = useState<FileAsset>();
  useEffect(() => {
    if (reference?.kind !== 'image' || hasImageDimensions(reference)) return;
    let current = true;
    void measureAsset(reference).then(image => { if (current && hasImageDimensions(image)) setMeasured(image); });
    return () => { current = false; };
  }, [reference]);
  const dimensions = reference && (hasImageDimensions(reference) ? reference : measured?.url === reference.url ? measured : undefined);
  const nextRatio = dimensions ? `${dimensions.width}:${dimensions.height}` : magiFrames ? '16:9' : composer.ratio;
  const size = canvasImageSize(generation?.ratio ?? nextRatio, !generation && !dimensions && asset && hasImageDimensions(asset) ? asset : undefined);
  const internals = useUpdateNodeInternals();
  useLayoutEffect(() => internals(id), [id, internals, size.width, size.height, incoming, imported, frameMode, audioEnabled, composer.model]);
  usePublishNodeGeneration(id, Boolean(generation));
  useLayoutEffect(() => {
    pendingUrls.current = pendingUrls.current.filter(url => url !== asset?.url && url !== data.lastFrame?.url);
  }, [asset?.url, data.lastFrame?.url]);
  useLayoutEffect(() => () => {
    job.current?.abort();
    job.current = undefined;
    assetResources.discard(pendingUrls.current);
  }, []);
  const cancel = useCallback(() => {
    if (!job.current) return;
    job.current.abort();
    job.current = undefined;
    const taskId = submittedTask.current;
    submittedTask.current = undefined;
    setGeneration(null);
    showNotice({
      kind: 'node-notice',
      key: videoNoticeKey,
      status: 'warning',
      title: '已停止视频等待',
      description: taskId ? `${videoStopNotice} 任务编号：${taskId}` : '如请求可能已发出，请先检查 APIMart 请求记录。',
    });
  }, [showNotice, videoNoticeKey]);
  useLayoutEffect(() => { if (locked) cancel(); }, [locked, cancel]);
  const runner = useRef(run);
  useLayoutEffect(() => { runner.current = run; });
  useEffect(() => {
    const start = (event: Event) => {
      const detail = (event as CustomEvent<ComposerRunRequest>).detail;
      if (detail.id === id) detail.completion = runner.current();
    };
    window.addEventListener(composerRunEvent.video, start);
    return () => window.removeEventListener(composerRunEvent.video, start);
  }, [id]);

  const pictureCount = mediaInputs.filter(ref => ref.kind === 'image').length;
  const videoCount = mediaInputs.filter(ref => ref.kind === 'video').length;
  const audioCount = mediaInputs.filter(ref => ref.kind === 'audio').length;
  const klingFirstFrame = composer.model === 'kling' && pictureCount === 1 && !videoCount;

  async function run() {
    const nodeAtStart = getNode(id);
    if (!isCanvasVideo(nodeAtStart) || isNodeLocked(nodeAtStart) || imported || busy || job.current) return false;
    const config = normalizeVideoComposer(nodeAtStart.data.videoComposer ?? defaultVideoComposer);
    const controller = new AbortController();
    job.current = controller;
    submittedTask.current = undefined;
    const finishTask = feedback.begin(id, 'video', model.label, controller.signal, cancel);
    dismissNotice(nodeNoticeId(videoNoticeKey));
    const startedAt = Date.now();
    setGeneration({ id: startedAt, startedAt, estimatedSeconds: 120, ratio: nextRatio });
    try {
      const graph = { nodes: getNodes(), edges: routedEdges(getEdges()) };
      const bindings = batchBindings(id, graph);
      const plans = bindings.map(binding => videoRunInput(id, config, batchGraph(graph, binding)));
      const release = assetResources.retain(plans.flatMap(p => [...p.images.map(ref => ref.asset), ...p.videos, ...p.audio].map(a => a.url)));
      const accepted = new Set([nodeAtStart.data.asset?.id]);
      try {
        for (const plan of plans) {
          controller.signal.throwIfAborted();
          submittedTask.current = undefined;
          const result = await generateApimartVideo(config, plan.runPrompt, plan.mentions, plan.images, plan.videos, plan.audio,
            controller.signal, taskId => { submittedTask.current = taskId; });
          const node = getNode(id);
          if (controller.signal.aborted || !isCanvasVideo(node) || node.data.locked || !accepted.has(node.data.asset?.id) || input.current?.closest('[inert]')) {
            assetResources.discard([result.url]);
            return false;
          }
          accepted.add(result.id);
          pendingUrls.current.push(result.url);
          updateNodeData(id, current => {
            if (!isCanvasVideo(current)) return {};
            const history = current.data.batchVideos ?? (current.data.asset ? [current.data.asset] : []);
            return { asset: result, lastFrame: undefined, videoComposer: current.data.videoComposer ?? config,
              ...(bindings[0] || current.data.batchVideos ? { batchVideos: [...history, result] } : {}),
              label: current.data.label === 'Video' ? result.name.replace(/\.(mp4|mov)$/i, '') : current.data.label };
          });
        }
      } finally { release(); }
      finishTask('done');
      return true;
    } catch (cause) {
      if (!controller.signal.aborted) finishTask('failed', cause instanceof Error ? cause.message : '视频生成失败。');
      return false;
    } finally {
      finishTask('cancelled');
      if (job.current === controller) { job.current = undefined; submittedTask.current = undefined; setGeneration(null); }
    }
  }
  async function replace(file: File, picker: HTMLInputElement) {
    setBusy(true);
    dismissNotice(nodeNoticeId(videoNoticeKey));
    try {
      const replacement = await readCanvasVideo(file);
      const node = getNode(id);
      if (input.current !== picker || picker.closest('[inert]') || !isCanvasVideo(node) || node.data.locked
        || node.data.asset?.id !== asset?.id) {
        assetResources.discard([replacement.url]);
        return;
      }
      pendingUrls.current = [replacement.url];
      const asImport = imported || !asset && !getEdges().some(edge => edge.target === id) && !node.data.videoComposer?.prompt;
      updateNodeData(id, { asset: replacement, batchVideos: node.data.batchVideos?.map(item => item.id === asset?.id ? replacement : item), lastFrame: undefined, videoComposer: asImport ? undefined : node.data.videoComposer ?? composer,
        label: asImport && (!asset || node.data.label === asset.name) ? replacement.name : node.data.label });
    } catch (cause) {
      if (input.current === picker) {
        showNotice({
          kind: 'node-notice',
          key: videoNoticeKey,
          title: '读取视频失败',
          description: cause instanceof Error ? cause.message : '无法读取视频。',
        });
      }
    } finally {
      if (input.current === picker) setBusy(false);
    }
  }
  function saveVideoMetadata(width: number, height: number, duration: number) {
    const node = getNode(id);
    if (!isCanvasVideo(node) || !node.data.asset || node.data.asset.id !== asset?.id) return;
    const current = node.data.asset;
    if (current.width === width && current.height === height && current.duration === duration) return;
    updateNodeData(id, { asset: { ...current, width, height, duration } });
  }
  const onReplace = () => input.current?.click();
  const onDownload = () => {
    if (asset) {
      void downloadAsset(asset).catch(() =>
        showNotice({ kind: 'node-download', description: '视频下载失败，请重试。', isImage: false }),
      );
    }
  };
  const onFullscreen = () => {
    void player.current?.requestFullscreen().catch(() =>
      showNotice({ kind: 'node-notice', key: videoNoticeKey, title: '无法进入全屏播放', description: '当前浏览器阻止了全屏播放请求。' }),
    );
  };
  const edit = (change: Partial<VideoComposer>) => {
    const node = getNode(id);
    if (!isCanvasVideo(node) || node.data.locked || job.current || busy) return;
    const current = normalizeVideoComposer(node.data.videoComposer ?? defaultVideoComposer);
    const next = normalizeVideoComposer({ ...current, ...change });
    if (acceptsVideoAudio(current) && !acceptsVideoAudio(next) && audioCount) {
      setEdges(edges => edges.filter(edge => edge.target !== id || !videoAudioHandles.includes(edge.targetHandle ?? '')));
    }
    updateNodeData(id, { videoComposer: next });
  };
  const connectable = isConnectable && !locked;
  const imageInputCount = frameMode ? mediaInputs.filter(ref => ref.videoImageRole === 'Ref').length : pictureCount;
  return <div className="canvas-image-mount" style={size}>
    <ImagePromptNode batchReference={batchReference} kind="video" assetKind={imported ? 'video' : undefined} className={imported ? 'canvas-imported-video' : 'canvas-generated-video'}
      title={label} selected={selected} locked={locked} modelLabel={model.label} modelBrand={model.brand}
      onTitleChange={value => { if (!isNodeLocked(getNode(id))) updateNodeData(id, { label: value }); }}
      onSelectedChange={value => {
        if (value !== selected) setNodes(nodes => nodes.map(node => node.id === id
          ? { ...node, selected: value } : value ? { ...node, selected: false } : node));
      }}
      prompt={prompt} promptReadOnly={Boolean(promptEdge)} suggestion="Dust particles in a sunbeam"
      onPromptChange={prompt => edit({ prompt })} promptMentions={promptEdge ? [] : composer.mentions}
      mentionCandidates={mentions.candidates} onMentionEdit={promptEdge ? undefined : mentions.onEdit}
      onGenerate={run} canGenerateWithoutPrompt={klingFirstFrame || composer.model === 'happywan' && mediaInputs.length > 0} onCancelGeneration={cancel} generation={generation} playbackSlot={setControlsHost}
      playbackBelowActions={size.height >= size.width}
      textInput={!imported && <button type="button" className="image-node-input" disabled={locked} aria-label="Prompt input" data-connection-port="text" data-connected={Boolean(promptEdge) || undefined}>
        <span className="image-node-port-label"><ImagePromptIcon name="text" />Prompt</span><InputPortRing />
        <Handle type="target" id="prompt" position={Position.Left} isConnectable={connectable} /></button>}
      frameInputs={frameMode && videoFrameHandles.map((handle, i) => {
        if (composer.model === 'happywan' && !occupied.has(handle) && !activeVideoFrameHandles(composer).includes(handle)) return null;
        const label = i === 0 ? 'First frame' : 'Last frame';
        return <button key={handle} type="button" aria-label={label} className="image-node-input" data-connection-port={handle}
          data-connected={occupied.has(handle) || undefined} disabled={locked}>
          <span className="image-node-port-label"><span className="image-node-port-icon image-node-port-icon-image" aria-hidden="true" />{label}</span>
          <InputPortRing /><Handle type="target" position={Position.Left} id={handle} isConnectable={connectable} />
        </button>;
      })}
      videoInput={!imported && (!dedicatedFrames || videoCount > 0) && <button type="button" className="image-node-input" disabled={locked} aria-label="Video input" data-connection-port="video" data-connected={videoCount > 0 || undefined}>
        <span className="image-node-port-label"><Video size={12} />Video <span className="image-node-port-count">{videoCount}/{cap.videoMax}</span></span>
        <InputPortRing />{inputSlots(videoInputHandles, occupied, connectable && !dedicatedFrames, cap.videoMax)}</button>}
      audioInput={audioEnabled && <button type="button" className="image-node-input" disabled={locked} aria-label="Audio input"
        data-connection-port="audio" data-connected={audioCount > 0 || undefined}>
        <span className="image-node-port-label"><ImagePromptIcon name="audio" />Audio <span className="image-node-port-count">{audioCount}/{cap.audioMax}</span></span>
        <InputPortRing />{inputSlots(videoAudioHandles, occupied, connectable, cap.audioMax)}</button>}
      imageInputCount={imageInputCount} imageInputLimit={dedicatedFrames && !imageInputCount ? 0 : cap.imageMax}
      references={references}
      onRemoveReference={edgeId => { if (!locked) setEdges(edges => edges.filter(edge => edge.id !== edgeId)); }}
      outputConnected={edges.some(edge => edge.source === id)} handles={{ image: <>{!frameMode && videoFrameHandles.filter(handle => occupied.has(handle)).map(handle =>
        <Handle key={handle} type="target" position={Position.Left} id={handle} isConnectable={false} style={{ pointerEvents: 'none' }} />)}
        {inputSlots(videoImageHandles, occupied, connectable && !dedicatedFrames && (frameMode || pictureCount < cap.imageMax), cap.imageMax)}</>,
        output: <Handle type="source" position={Position.Right} id="video" isConnectable={connectable} /> }}
      variants={data.batchVideos?.map((video, i) => ({ id: video.id, thumbnail: <span>{i + 1}</span> }))}
      activeVariant={data.batchVideos?.findIndex(video => video.id === asset?.id)}
      onVariantChange={index => {
        const next = data.batchVideos?.[index];
        if (next && !locked && !job.current) updateNodeData(id, { asset: next });
      }}
      result={asset && <CanvasVideoPlayer key={asset.id} asset={asset} playerRef={player} onMetadata={saveVideoMetadata} onDownload={onDownload} controlsHost={imported ? undefined : controlsHost} />}
      toolbar={hideToolbar ? null : imported ? <ImportedMediaToolbar kind="video" className="nodrag nopan" replaceDisabled={busy || locked}
        onReplace={onReplace} onDownload={onDownload} onPreview={onFullscreen} /> :
        <CanvasVideoToolbar composer={composer} locked={Boolean(locked)} running={Boolean(generation) || busy} hasResult={Boolean(asset)} followsInputRatio={followsInputRatio}
          onEdit={edit} onLock={() => updateNodeData(id, { locked: !locked })} onReplace={onReplace} onDownload={onDownload} onFullscreen={onFullscreen} />}
    />
    {selected && !hideToolbar && canvas && createPortal(<CanvasVideoInspector estimatedCredits={estimatedCredits} data={data} composer={imported ? undefined : composer} followsInputRatio={followsInputRatio} onEdit={edit} busy={Boolean(generation) || busy} />, canvas)}
    <input hidden type="file" ref={input} accept="video/mp4,.mp4" aria-label="选择 MP4 文件" onChange={event => {
      const picker = event.currentTarget, file = picker.files?.[0];
      picker.value = '';
      if (file && !locked && !busy && !job.current) void replace(file, picker);
    }} />
  </div>;
}
