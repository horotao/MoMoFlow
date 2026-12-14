import { useLessonRun } from '../components/nodecademy/lessonRun';
import { resultHandles } from './actionNode/shared/result';
import { useBatchReference } from './useBatchReference';
import type { CanvasBatch } from './types';
import { useNodeCommand } from './nodeCommands';
import { routedEdges } from './router.ts';
import { useCanvasImageReplacement } from './useCanvasImageReplacement';
import { useCanvasMentions } from './CanvasMentionContext';
import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState, type SyntheticEvent } from 'react';
import { Handle, Position, useNodesData, useReactFlow, useStore, useUpdateNodeInternals, type Edge, type Node, type NodeProps } from '@xyflow/react';
import { nodeNoticeId, useCanvasNotifications } from '../components/CanvasNotificationsContext';
import { sameEdgeConnections } from './sameEdgeConnections';
import { ImagePromptNode } from '../components/image-prompt-node/ImagePromptNode';
import { ImagePromptIcon } from '../components/image-prompt-node/ImagePromptIcon';
import { InputPortRing } from '../components/image-prompt-node/InputPortRing';
import { ImagePromptGeneration } from '../components/image-prompt-node/ImagePromptGeneration';
import { textOutputValue } from './textGeneration';
import { textInputReferences, textReferenceEdges } from './textReferences';
import { ImageAssetPreview } from '../components/image-prompt-node/ImageAssetPreview';
import { sunburstPreset } from '../components/imageNodePresets';
import { useModelTasks } from '../components/useModelTasks';
import { imageTaskRequest, isActiveTask, type PreviewTask } from './taskQueue';
import { downloadAsset } from './fileMedia';
import { savedImagePrompt } from './generationRecord';
import { midjourneySource, midjourneyVariationEvent, midjourneyVariationLabels, type MidjourneyVariationChoice } from './midjourney';
import { imageInputHandles, imageInputLimit, isImageInputHandle } from './connectionRules';
import { imageRunEstimates } from '../components/image-prompt-node/imagePromptModels';
import { changeComposerSettings, composerAspectRatio, composerAspectRatios, composerModelSelection, composerQuantityRange } from './imageComposerSettings';
import { canvasImageSize, hasImageDimensions } from './canvasImageGeometry';
import { reorderImageReferences } from './imageReferenceOrder';
import { referenceRatioSettings } from './imageReferenceRatio';
import { useCanvasImageHistory } from './useCanvasImageHistory';
import { ImportedCanvasImage, type CanvasImageChrome } from './ImportedCanvasImage';
import { selectedImageResult } from './annotationGraph';
import { usePublishVisibleImage } from './visibleCanvasImage';
import { useCanvasImageCrop } from './useCanvasImageCrop';
import { useCanvasImageDraw } from './useCanvasImageDraw';
import { useCanvasImageGridSplit } from './useCanvasImageGridSplit';
import { openImageUpscale } from './useCanvasImageUpscale';
import { useCanvasImageQuickAction } from './useCanvasImageQuickAction';
import { useCanvasMaskedImageEdit } from './useCanvasMaskedImageEdit';
import { useCanvasImageRemoveBackground } from './useCanvasImageRemoveBackground';
import { enhanceImagePrompt } from './imagePromptEnhance';
import type { CanvasText } from './types';
import { isCanvasImageNode, isNodeLocked } from './types';
import type { AppNode, CanvasImage, FileAsset, ImageComposerData } from './types';
import './CanvasImageNode.css';

// All Image nodes share the selection check for the same React Flow nodes array.
const multipleSelection = new WeakMap<readonly Node[], boolean>();
const variationButtons = [
  { strength: 'low', icon: 'arrows-right', label: '弱' },
  { strength: 'high', icon: 'arrows-shuffle-2', label: '强' },
] as const;
const generationState = (task: PreviewTask) => ({
  id: task.id, startedAt: task.started || undefined, estimatedSeconds: imageRunEstimates[task.model] ?? 25,
  progress: task.state === 'Queued' ? 0 : undefined,
});

function hasMultipleSelection(nodes: readonly Node[]) {
  const cached = multipleSelection.get(nodes);
  if (cached !== undefined) return cached;
  let selectedCount = 0;
  for (const node of nodes) {
    if (node.selected) selectedCount++;
    if (selectedCount === 2) break;
  }
  const multiple = selectedCount === 2;
  multipleSelection.set(nodes, multiple);
  return multiple;
}

export function CanvasImageNode({ id, data, selected, isConnectable }: NodeProps<CanvasImage>) {
  // React Flow moves the wrapper. The card only needs content/selection changes,
  // not every positionAbsolute/dragging update during a multi-node drag.
  return <CanvasImageContent id={id} data={data} selected={selected} isConnectable={isConnectable} />;
}

const CanvasImageContent = memo(function CanvasImageContent({ id, data, selected, isConnectable }:
  Pick<NodeProps<CanvasImage>, 'id' | 'data' | 'selected' | 'isConnectable'>) {
  const { setNodes, getNode, updateNodeData } = useReactFlow<AppNode>();
  const edges = routedEdges(useStore(state => state.edges, sameEdgeConnections));
  const toolbarHidden = useStore(state => state.userSelectionActive || hasMultipleSelection(state.nodes));
  const connectable = isConnectable && !data.locked;
  const { pickerElement, replacing } = useCanvasImageReplacement(id);
  const chrome: CanvasImageChrome = {
    replacing,
    title: data.label,
    onTitleChange: label => {
      const node = getNode(id);
      if (node && !isNodeLocked(node)) updateNodeData(id, { label });
    },
    selected, locked: Boolean(data.locked), toolbarHidden,
    outputConnected: edges.some(edge => edge.source === id),
    output: <Handle type="source" position={Position.Right} id="result" isConnectable={connectable} />,
    onSelectedChange: value => {
      if (selected !== value) setNodes(nodes => nodes.map(node => node.id === id
        ? { ...node, selected: value } : value ? { ...node, selected: false } : node));
    },
  };
  return <>
    {data.imageSource === 'imported'
      ? <ImportedCanvasImage id={id} asset={selectedImageResult({ data })} results={data.results} chrome={chrome} />
      : <GeneratingCanvasImage id={id} data={data} edges={edges} connectable={connectable} chrome={chrome} />}
    {data.imageSource === 'imported' && <Handle type="target" position={Position.Left}
      id={resultHandles.targetHandle} isConnectable={false} className="action-result-anchor" />}
    {pickerElement}
  </>;
});

function GeneratingCanvasImage({ id, data, edges, connectable, chrome }: {
  id: string; data: CanvasImage['data']; edges: Edge[]; connectable: boolean; chrome: CanvasImageChrome;
}) {
  const batchReference = useBatchReference(id);
  const lesson = useLessonRun(id);
  const { composer, inpaint: inpaintInput } = data;
  const mentions = useCanvasMentions(id);
  const { setEdges, getNode, updateNodeData } = useReactFlow<AppNode>();
  const internals = useUpdateNodeInternals();
  const results = data.results ?? [];
  const tasks = useModelTasks();
  // Queue completion can render before React Flow publishes the matching image.
  // Keep its thumbnail and generation layer until both stores agree.
  const pendingIds = useRef(new Set<string>());
  const activeTasks = tasks.filter(task => task.nodeId === id && (isActiveTask(task)
    || (task.state === 'Done' && pendingIds.current.has(task.id)
      && !results.some(asset => asset.generation?.taskId === task.id))));
  useLayoutEffect(() => {
    pendingIds.current = new Set(activeTasks.map(task => task.id));
  });
  const batch = activeTasks[0]?.batchId;
  const [viewing, setViewing] = useState<{ batch: string; variantId: string }>();
  const chosen = batch && viewing?.batch === batch ? viewing.variantId : undefined;
  const task = chosen ? activeTasks.find(item => item.id === chosen) : activeTasks[0];
  const { show: showNotice, dismiss: dismissNotice } = useCanvasNotifications();
  const [previewOpen, setPreviewOpen] = useState(false);
  const enhanceRequest = useRef<AbortController>();
  const [enhancing, setEnhancing] = useState(false);
  useEffect(() => () => { enhanceRequest.current?.abort(); }, []);
  useEffect(() => {
    if (data.locked && enhanceRequest.current) {
      enhanceRequest.current.abort();
      enhanceRequest.current = undefined;
      setEnhancing(false);
    }
  }, [data.locked]);
  const references = useMemo(() => edges.filter(edge => edge.target === id && isImageInputHandle(edge.targetHandle))
    .sort((a, b) => imageInputHandles.indexOf(a.targetHandle ?? '') - imageInputHandles.indexOf(b.targetHandle ?? '')), [edges, id]);
  const incoming = useMemo(() => textReferenceEdges(id, edges), [edges, id]);
  const referenceSources = useMemo(() => incoming.map(edge => edge.source), [incoming]);
  const sourceNodes = useNodesData<CanvasImage | CanvasText | CanvasBatch>(referenceSources);
  const promptEdge = incoming.find(edge => edge.targetHandle === 'prompt');
  const promptSource = sourceNodes.find(node => node.id === promptEdge?.source);
  const inputs = references.map(edge => {
    const source = sourceNodes.find(node => node.id === edge.source);
    const asset = source?.type === 'sunburst' ? selectedImageResult(source) : undefined;
    return { id: edge.id, asset, name: asset?.name || source?.data.label || '上游 Image' };
  });
  const occupied = new Set(references.map(edge => edge.targetHandle));

  const limit = inpaintInput ? 1 : imageInputLimit(composer.selection?.modelIds);
  const available = inpaintInput || references.length >= limit ? undefined : imageInputHandles.find(handle => !occupied.has(handle));
  // The last result takes over the pending thumbnail when one task produces several images.
  const lastResultByTask = new Map<string, string>();
  for (const asset of results) if (asset.generation?.taskId) lastResultByTask.set(asset.generation.taskId, asset.id);
  const chosenAssetId = chosen && (lastResultByTask.get(chosen) ?? chosen);
  const active = results.find(asset => asset.id === chosenAssetId) ?? results.find(asset => asset.id === data.activeResultId) ?? results[results.length - 1];
  const batchPrompt = (task ? imageTaskRequest(task)?.prompt : active ? savedImagePrompt(active) : undefined) ?? batchReference?.prompt ?? '';
  const prompt = promptEdge ? promptSource?.type === 'batch' ? batchPrompt : promptSource?.type === 'text' ? textOutputValue(promptSource.data) : '' : composer.prompt;
  const crop = useCanvasImageCrop(id, active, Boolean(data.locked) || chrome.replacing || activeTasks.length > 0);
  const draw = useCanvasImageDraw(id, active, Boolean(data.locked) || chrome.replacing || activeTasks.length > 0 || crop.active);
  const maskedEdit = useCanvasMaskedImageEdit(id, active, Boolean(data.locked) || chrome.replacing || activeTasks.length > 0 || crop.active || draw.active);
  const removeBackground = useCanvasImageRemoveBackground(id, active, Boolean(data.locked) || chrome.replacing || activeTasks.length > 0 || crop.active || draw.active || maskedEdit.active);
  const reportGridSplitError = (message: string) => {
    const key = `${id}:grid-split`;
    if (message) showNotice({ kind: 'node-notice', key, title: '图片切分失败', description: message });
    else dismissNotice(nodeNoticeId(key));
  };
  const gridSplit = useCanvasImageGridSplit(id, active, Boolean(data.locked) || chrome.replacing || activeTasks.length > 0 || crop.active || draw.active || maskedEdit.active || removeBackground.active, reportGridSplitError);
  const toolsDisabled = Boolean(data.locked) || chrome.replacing || activeTasks.length > 0 || crop.active || draw.active || maskedEdit.active || removeBackground.active || gridSplit.busy;
  const addQuickAction = useCanvasImageQuickAction(id, !active || toolsDisabled);
  const upscale = active && !toolsDisabled ? () => openImageUpscale(id) : undefined;
  const variationActions = !toolsDisabled && !chrome.toolbarHidden && midjourneySource(active) && (
    <div className="midjourney-variations nodrag nopan nokey" role="group" aria-label="Midjourney 变体"
      onClick={event => event.stopPropagation()} onDoubleClick={event => event.stopPropagation()}>
      {variationButtons.map(({ strength, icon, label }) => (
        <button key={strength} type="button" aria-label={midjourneyVariationLabels[strength]} onClick={event => {
          if (event.detail > 1) return;
          window.dispatchEvent(new CustomEvent<MidjourneyVariationChoice>(midjourneyVariationEvent, {
            detail: { sourceNodeId: id, sourceId: active.id, strength },
          }));
        }}>
          <ImagePromptIcon name={icon} />
          {label}
        </button>
      ))}
    </div>
  );
  const openOutpaint = removeBackground.active ? undefined : maskedEdit.openOutpaint;
  useNodeCommand(id, 'outpaint', () => openOutpaint?.());
  usePublishVisibleImage(id, active, Boolean(upscale));
  const [loadedSizes, setLoadedSizes] = useState<Record<string, { width: number; height: number }>>({});
  const dimensions = (asset?: FileAsset) => asset && (hasImageDimensions(asset) ? asset : loadedSizes[asset.url] ?? asset);
  const firstReference = inpaintInput?.image ?? inputs.find(input => input.asset)?.asset;
  const referenceWidth = dimensions(firstReference)?.width;
  const referenceHeight = dimensions(firstReference)?.height;
  const generating = activeTasks.length > 0;
  useLayoutEffect(() => {
    const patch = !inpaintInput && !generating && referenceRatioSettings(data, { width: referenceWidth, height: referenceHeight });
    if (patch) updateNodeData(id, patch);
  }, [id, data, inpaintInput, generating, referenceWidth, referenceHeight, updateNodeData]);
  const ratio = composerAspectRatio(data);
  const { width, height } = maskedEdit.size ?? draw.size ?? crop.size ?? canvasImageSize(ratio, dimensions(active) ?? data.lessonPreset, dimensions(firstReference), task);
  useLayoutEffect(() => { internals(id); }, [id, internals, available, edges, width, height]);
  function rememberSize(asset?: FileAsset) {
    if (!asset || hasImageDimensions(asset) || loadedSizes[asset.url]) return;
    return ({ currentTarget: image }: SyntheticEvent<HTMLImageElement>) => {
      const { naturalWidth: width, naturalHeight: height } = image;
      if (width && height) setLoadedSizes(current => ({ ...current, [asset.url]: { width, height } }));
    };
  }
  const history = useCanvasImageHistory(results, active, {
    sourceData: data, prompt, dimensions,
    variantId: asset => {
      const taskId = asset.generation?.taskId;
      return taskId && lastResultByTask.get(taskId) === asset.id ? taskId : asset.id;
    },
  });
  const variants = [
    ...history.variants,
    ...activeTasks.map(item => ({ id: item.id, pending: true,
      thumbnail: <ImagePromptGeneration state={generationState(item)} fillOnly />,
    })),
  ];
  function edit(change: Partial<ImageComposerData>) {
    if (data.locked) return;
    const patch = changeComposerSettings(data, change);
    if (!inpaintInput && (change.ratio !== undefined || change.selection !== undefined || change.quantity !== undefined)) sunburstPreset.remember({ ...data, ...patch });
    updateNodeData(id, patch);
  }
  async function handleEnhance() {
    if (enhanceRequest.current) {
      enhanceRequest.current.abort();
      enhanceRequest.current = undefined;
      setEnhancing(false);
      return;
    }
    if (data.locked || Boolean(promptEdge) || !composer.prompt.trim()) return;
    const controller = new AbortController();
    enhanceRequest.current = controller;
    setEnhancing(true);
    dismissNotice(nodeNoticeId(`${id}:enhance`));
    try {
      const enhanced = await enhanceImagePrompt({
        prompt: composer.prompt,
        mentions: inpaintInput ? undefined : composer.mentions,
        inpaint: Boolean(inpaintInput),
      }, controller.signal);
      if (controller.signal.aborted) return;
      const current = getNode(id);
      if (!current || !isCanvasImageNode(current) || current.data.locked) return;
      updateNodeData(id, changeComposerSettings(current.data, { prompt: enhanced.prompt, mentions: enhanced.mentions }));
    } catch (cause) {
      if (!controller.signal.aborted) {
        showNotice({
          kind: 'node-notice',
          key: `${id}:enhance`,
          title: '提示词优化失败',
          description: cause instanceof Error ? cause.message : '提示词优化失败，请重试。',
        });
      }
    } finally {
      if (enhanceRequest.current === controller) {
        enhanceRequest.current = undefined;
        setEnhancing(false);
      }
    }
  }
  const controls = {
    modelSelection: composerModelSelection(data),
    onModelSelectionChange: (selection: NonNullable<ImageComposerData['selection']>) => edit({ selection }),
    aspectRatio: ratio,
    aspectRatioChoices: composerAspectRatios(data),
    onAspectRatioChange: (ratio: string) => edit({ ratio }),
    locked: Boolean(data.locked),
    onLockedChange: (locked: boolean) => updateNodeData(id, { locked }),
  };
  const { output, toolbarHidden, replacing, ...frame } = chrome;
  return <div className="canvas-image-mount" style={{ width, height }}>
    <ImagePromptNode batchReference={batchReference} {...controls} {...frame} editModeLabel={maskedEdit.label ?? draw.label ?? (removeBackground.active ? '移除背景中' : gridSplit.busy ? '正在切分' : task?.upscale ? `正在放大到 ${task.upscale.imageSize}` : task && inpaintInput?.mode === 'outpaint' ? '正在扩图' : undefined)}
      promptMentions={promptEdge || inpaintInput ? [] : composer.mentions} mentionCandidates={inpaintInput ? [] : mentions.candidates} onMentionEdit={promptEdge || inpaintInput ? undefined : mentions.onEdit}
      prompt={prompt} promptReadOnly={Boolean(promptEdge || data.lessonPreset)} onPromptChange={prompt => edit({ prompt })}
      enhancing={enhancing} onEnhance={promptEdge ? undefined : () => { void handleEnhance(); }}
      quantity={composer.quantity} quantityRange={composerQuantityRange(data)} onQuantityChange={quantity => edit({ quantity })}
      onGenerate={() => window.dispatchEvent(new CustomEvent('describer-run', { detail: id }))}
      presetRun={data.lessonPreset ? lesson?.run ?? null : undefined}
      onCancelGeneration={lesson?.cancel}
      generation={lesson?.generation ?? (task ? generationState(task) : null)}
      result={active ? <img src={active.url} alt={active.name} onLoad={rememberSize(active)} /> : undefined}
      editAsset={active} resultOverlay={removeBackground.overlay} resultActions={variationActions}
      onPreviewImage={active ? () => setPreviewOpen(true) : undefined}
      variants={variants} activeVariant={task ? results.length + activeTasks.indexOf(task) : history.activeVariant}
      onVariantDragOut={history.onVariantDragOut}
      onVariantChange={index => {
        if (data.locked) return;
        if (batch && variants[index]) {
          setViewing({ batch, variantId: variants[index].id });
          return;
        }
        const asset = results[index];
        if (asset) updateNodeData(id, {
          activeResultId: asset.id,
          ...(promptEdge ? {} : { composer: { ...composer, mentions: !savedImagePrompt(asset) || savedImagePrompt(asset) === composer.prompt ? composer.mentions : undefined, prompt: savedImagePrompt(asset) ?? composer.prompt } }),
        });
      }}
      imageInputCount={inpaintInput ? 1 : references.length}
      imageInputLimit={limit}
      references={inpaintInput ? [{ id: inpaintInput.image.id, kind: 'image', name: inpaintInput.image.name, url: inpaintInput.image.url }]
        : textInputReferences(incoming, sourceNodes).map(input => ({ ...input, onLoad: rememberSize(inputs.find(item => item.id === input.id)?.asset) }))}
      textInput={!inpaintInput && <button type="button" className="image-node-input" data-connection-port="text" data-connected={Boolean(promptEdge) || undefined} aria-label="Prompt input" disabled={data.locked}>
        <span className="image-node-port-label"><ImagePromptIcon name="text" />Prompt</span>
        <InputPortRing />
        <Handle type="target" position={Position.Left} id="prompt" isConnectable={connectable} />
      </button>}
      onRemoveReference={inpaintInput ? undefined : edgeId => {
        if (!data.locked) setEdges(current => current.filter(edge => edge.target !== id || edge.id !== edgeId));
      }}
      onReorderReferences={inpaintInput ? undefined : order => {
        if (!data.locked) setEdges(current => reorderImageReferences(current, id, order));
      }}
      handles={{
        image: inpaintInput ? <Handle type="target" position={Position.Left} id="image-0" isConnectable={false} />
          : [...(available ? [available] : []), ...imageInputHandles.filter(handle => occupied.has(handle))].map(handle =>
          <Handle key={handle} type="target" position={Position.Left} id={handle}
            isConnectable={connectable && handle === available} style={{ pointerEvents: handle === available ? undefined : 'none' }} />),
        output,
      }}
      canvasImageToolbar={{
        className: 'nodrag nopan', ...controls, ...(maskedEdit.inpainting ? maskedEdit.controls : {}), hidden: toolbarHidden, downloadDisabled: !active,
        onCrop: crop.open, cropActive: crop.active, cropDisabled: !active || replacing || activeTasks.length > 0,
        onDraw: draw.open, drawActive: draw.active,
        onSplitGrid: gridSplit.onSplit, onUpscale: upscale,
        onAddAction: addQuickAction,
        onRemoveBackground: removeBackground.start, removeBackgroundActive: removeBackground.active,
        onOutpaint: openOutpaint, outpaintActive: maskedEdit.outpainting,
        onInpaint: maskedEdit.openInpaint, inpaintActive: maskedEdit.inpainting, inpaintOnly: maskedEdit.inpainting || Boolean(inpaintInput),
        onDownload: () => {
          if (active) {
            void downloadAsset(active).catch(() =>
              showNotice({ kind: 'node-download', description: '图片下载失败，请重试。', isImage: true }),
            );
          }
        },
      }}
    />
    {crop.editor}{draw.editor}{maskedEdit.editor}
    {previewOpen && active && <ImageAssetPreview asset={active} assets={results} onClose={() => setPreviewOpen(false)} />}
  </div>;
}
