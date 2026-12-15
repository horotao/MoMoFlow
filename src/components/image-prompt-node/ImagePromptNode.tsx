import { useModelTaskStore } from '../useModelTasks';
import { GenerationNotice, GenerationWarning } from './GenerationNotice';
import { useNodeId } from '@xyflow/react';
import { CanvasNodeToolbarBridge } from './CanvasNodeToolbarBridge';
import { useNodeToolbarHover } from './useNodeToolbarHover';
import { useNodeColorTags } from '../CanvasColorTagContext';
import { colorTags, nodeTagHighlight } from '../../nodes/colorTags';
import { NodeColorGlow } from '../NodeColorGlow';
import { PromptMentionEditor, type PromptMentionEditorHandle } from './PromptMentionEditor';
import { ImageElementEditorContext } from './ImageElementEditorContext';
import type { FileAsset, PromptMention } from '../../nodes/types';
import type { MentionCandidate, MentionEdit, MentionSources } from '../../nodes/promptMentions';
import { ImagePromptModelBrand } from './ImagePromptModelMenu';
import { useContext, useEffect, useId, useLayoutEffect, useRef, useState, useSyncExternalStore, type ReactElement, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { ImagePromptIcon } from './ImagePromptIcon';
import { ImagePromptHistory, type ImagePromptVariant } from './ImagePromptHistory';
import { ImagePromptReferences, type ImagePromptReference } from './ImagePromptReferences';
import { ImagePromptResult } from './ImagePromptResult';
import { CanvasImageToolbarBridge } from './CanvasImageToolbarBridge';
import { ImagePromptToolbar, type ImagePromptToolbarProps } from './ImagePromptToolbar';
import { imagePromptModels, defaultImagePromptModelSelection, type ImagePromptModelSelection } from './imagePromptModels';
import { ImagePromptGeneration, type ImagePromptGenerationState } from './ImagePromptGeneration';
import { ImagePromptGenerateControl } from './ImagePromptGenerateControl';
import { useMagneticPorts } from './useMagneticPorts';
import { useControllableValue } from './useControllableValue';
import { ImageNodeInputPort, ImageNodeOutputPort } from './ImageNodePort';
import { ImageNodeTitle } from './ImageNodeTitle';
import { syncScrollFade } from '../ui/useScrollFade';
import { bindImagePromptScroll } from './imagePromptScroll';
import { ScrollArea } from '../ui/scroll-area';
import './image-prompt-node.css';


export interface ImagePromptNodeProps {
  kind?: 'image' | 'text' | 'video' | 'audio';
  videoInput?: ReactNode;
  audioInput?: ReactNode;
  frameInputs?: ReactElement[] | false;
  playbackSlot?: (element: HTMLDivElement | null) => void;
  playbackBelowActions?: boolean;
  textResult?: ReactNode;
  textFormat?: 'txt' | 'md';
  onTextFormatChange?: (format: 'txt' | 'md') => void;
  textInput?: ReactNode;
  assetKind?: 'image' | 'video' | 'text';
  /** Canvas connection handles share the visual port hit areas. */
  handles?: { image: ReactNode; output: ReactNode };
  promptReadOnly?: boolean;
  prompt?: string;
  defaultPrompt?: string;
  onPromptChange?: (prompt: string) => void;
  quantity?: number;
  quantityRange?: { min: number; max: number };
  defaultQuantity?: number;
  onQuantityChange?: (quantity: number) => void;
  selected?: boolean;
  defaultSelected?: boolean;
  onSelectedChange?: (selected: boolean) => void;
  locked?: boolean;
  defaultLocked?: boolean;
  onLockedChange?: (locked: boolean) => void;
  title?: string;
  onTitleChange?: (title: string) => void;
  modelLabel?: string;
  modelBrand?: string;
  editModeLabel?: string;
  modelSelection?: ImagePromptModelSelection;
  defaultModelSelection?: ImagePromptModelSelection;
  onModelSelectionChange?: (selection: ImagePromptModelSelection) => void;
  aspectRatio?: string;
  defaultAspectRatio?: string;
  onAspectRatioChange?: (ratio: string) => void;
  suggestion?: string;
  className?: string;
  /** undefined uses the default toolbar; null hides it. */
  toolbar?: ReactNode;
  canvasImageToolbar?: ImagePromptToolbarProps;
  generation?: ImagePromptGenerationState | null;
  result?: ReactNode;
  resultOverlay?: ReactNode;
  resultActions?: ReactNode;
  editAsset?: FileAsset;
  onPreviewImage?: () => void;
  /** Optional result history; the host owns which result is displayed. */
  variants?: readonly ImagePromptVariant[];
  activeVariant?: number;
  onVariantChange?: (index: number) => void;
  onVariantDragOut?: (index: number, point: { x: number; y: number }) => void;
  presetRun?: (() => void) | null;
  onGenerate?: (request: { prompt: string; quantity: number }) => void;
  onCancelGeneration?: () => void;
  canGenerateWithoutPrompt?: boolean;
  onMention?: () => void;
  promptMentions?: readonly PromptMention[];
  mentionCandidates?: readonly MentionCandidate[];
  onMentionEdit?: (edit: MentionEdit, sourceId?: MentionSources) => boolean;
  onDictate?: () => void;
  onEnhance?: () => void;
  enhancing?: boolean;
  onImageInput?: () => void;
  onAddConnectedNode?: () => void;
  /** Frontend connection hosts may report their current port occupancy. */
  imageInputCount?: number;
  imageInputLimit?: number;
  batchReference?: Pick<ImagePromptReference, 'id' | 'batchCount' | 'url'>;
  references?: readonly ImagePromptReference[];
  onRemoveReference?: (id: string) => void;
  onReorderReferences?: (ids: string[]) => void;
  referenceScale?: number;
  outputConnected?: boolean;
}

export function ImagePromptNode({
  kind = 'image', videoInput, audioInput, frameInputs, playbackSlot, playbackBelowActions = false, textResult, textFormat = 'txt', onTextFormatChange, textInput,
  assetKind, handles, promptReadOnly, prompt: promptValue, defaultPrompt = '', onPromptChange,
  quantity: quantityValue, defaultQuantity = 1, onQuantityChange, quantityRange,
  selected: selectedValue, defaultSelected = false, onSelectedChange,
  locked: lockedValue, defaultLocked = false, onLockedChange,
  title = 'Image', onTitleChange, modelLabel, modelBrand, editModeLabel, modelSelection, defaultModelSelection = defaultImagePromptModelSelection, onModelSelectionChange, aspectRatio: aspectRatioValue, defaultAspectRatio = '1:1', onAspectRatioChange,
  suggestion = 'Oil paint macro, impasto texture', className = '', toolbar, canvasImageToolbar, generation = null, result, resultOverlay, resultActions, editAsset, onPreviewImage, variants = [], activeVariant = 0, onVariantChange, onVariantDragOut,
  presetRun, onGenerate, onCancelGeneration, canGenerateWithoutPrompt = false, onMention, onDictate, onEnhance, enhancing = false, onImageInput, onAddConnectedNode, imageInputCount = 0, imageInputLimit = 16,
  promptMentions, mentionCandidates, onMentionEdit,
  references = [], batchReference, onRemoveReference, onReorderReferences, referenceScale, outputConnected = false,
}: ImagePromptNodeProps) {
  const canvasNodeId = useNodeId();
  const elementEditor = useContext(ImageElementEditorContext);
  const nodeTags = useNodeColorTags();
  const tags = colorTags.filter(tag => nodeTags.tags?.includes(tag.id));
  const highlight = nodeTagHighlight(nodeTags.tags ?? [], nodeTags.active);
  const [aspectRatio, setAspectRatio] = useControllableValue(aspectRatioValue, defaultAspectRatio, onAspectRatioChange);
  const [selection, setSelection] = useControllableValue(modelSelection, defaultModelSelection, onModelSelectionChange);
  const activeModel = imagePromptModels.find(model => model.id === selection.modelIds[0]);
  const displayModelLabel = modelLabel ?? (selection.autoSelect ? '自动选择模型' : selection.modelIds.length > 1 ? `${selection.modelIds.length} 个模型` : activeModel?.name);
  const [prompt, setPrompt] = useControllableValue(promptValue, defaultPrompt, onPromptChange);
  const [selected, setSelected] = useControllableValue(selectedValue, defaultSelected, onSelectedChange);
  const [locked, setLocked] = useControllableValue(lockedValue, defaultLocked, onLockedChange);
  const elementEdit = elementEditor && canvasNodeId && editAsset && !locked && !canvasImageToolbar?.cropActive && !editModeLabel && !generation && !canvasImageToolbar?.cropDisabled
    ? elementEditor(editAsset, canvasNodeId) : undefined;
  const [quantity, updateQuantity] = useControllableValue(quantityValue, defaultQuantity, onQuantityChange);
  const { toolbarHovered, enterToolbarHover, leaveToolbarHover } = useNodeToolbarHover();
  const editor = useRef<PromptMentionEditorHandle>(null);
  const promptScroll = useRef<HTMLDivElement>(null);
  const promptScrollLimit = useRef(0);
  const [contentOverflows, setContentOverflows] = useState(false);
  const tooltipId = useId();
  const [tooltip, setTooltip] = useState<{ label: string; x: number; y: number; open: boolean } | null>(null);
  const tooltipTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const tooltipExitTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const tooltipWarmUntil = useRef(0);
  const hasPrompt = Boolean(prompt.trim());
  const busy = generation !== null;
  const { feedback } = useModelTaskStore();
  const notice = useSyncExternalStore(feedback.subscribe, () => canvasNodeId ? feedback.notice(canvasNodeId) : undefined);
  const [dismissed, setDismissed] = useState<string>();
  const warning = !assetKind && !busy ? notice : undefined;
  const expanded = warning && dismissed !== warning.id;
  const canGenerate = hasPrompt || canGenerateWithoutPrompt;
  const audioRunning = kind === 'audio' && busy;
  const cancelGeneration = busy ? onCancelGeneration : undefined;
  const hasResult = Boolean(result);
  const playback = (kind === 'video' || kind === 'audio') && hasResult && !busy && <div className="video-composer-playback" ref={playbackSlot} />;
  const resultElement = useRef<HTMLDivElement>(null);
  const activeVariantId = variants[activeVariant]?.id;
  const previousResult = useRef({ busy, activeVariantId });
  useLayoutEffect(() => {
    const previous = previousResult.current;
    previousResult.current = { busy, activeVariantId };
    // Generation completion reveals the whole result. History navigation has
    // its own crossfade between images, handled by ImagePromptResult.
    if (!previous.busy || busy || previous.activeVariantId !== activeVariantId || !hasResult) return;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
    const element = resultElement.current;
    if (!element || reduced.matches) return;
    const animation = element.animate([{ opacity: 0 }, { opacity: 1 }], {
      duration: 400, easing: 'cubic-bezier(.333333, 0, .666667, 1)',
    });
    const stop = () => { if (reduced.matches) animation.cancel(); };
    reduced.addEventListener('change', stop);
    return () => {
      animation.cancel();
      reduced.removeEventListener('change', stop);
    };
  }, [busy, activeVariantId, hasResult]);
  const isText = kind === 'text';
  const hasTextOutput = isText && (busy || Boolean(textResult));
  const compactComposer = !isText && (busy || hasResult);
  const referencesAbovePrompt = compactComposer || hasTextOutput;
  const quantityEnabled = hasPrompt || (isText && canGenerateWithoutPrompt);
  const hasReferences = !assetKind && references.length > 0;
  const hasImageInput = kind !== 'audio' && imageInputLimit > 0;
  const ports = useMagneticPorts(Boolean(videoInput), frameInputs && frameInputs.map(port => port.key).join(), Boolean(audioInput), hasImageInput);
  const referenceStrip = hasReferences && <ImagePromptReferences references={batchReference ? references.map(ref => ref.id === batchReference.id ? { ...ref, ...batchReference } : ref) : references} onRemove={locked ? undefined : onRemoveReference}
    onReorder={locked ? undefined : onReorderReferences} scale={referenceScale}
    restoreFocus={() => ports.node.current?.focus({ preventScroll: true })} />;

  useEffect(() => () => {
    clearTimeout(tooltipTimer.current);
    clearTimeout(tooltipExitTimer.current);
  }, []);

  function hideTooltip() {
    clearTimeout(tooltipTimer.current);
    clearTimeout(tooltipExitTimer.current);
    setTooltip(current => current ? { ...current, open: false } : null);
    tooltipExitTimer.current = setTimeout(() => setTooltip(null), 80);
  }

  function showTooltip(target: HTMLElement, instant = false, label = target.dataset.tooltip) {
    if (!label) return;
    clearTimeout(tooltipTimer.current);
    clearTimeout(tooltipExitTimer.current);
    const open = () => {
      const rect = target.getBoundingClientRect();
      tooltipWarmUntil.current = Number.POSITIVE_INFINITY;
      setTooltip({ label, x: rect.left + rect.width / 2, y: rect.top - 4, open: true });
    };
    if (instant || performance.now() < tooltipWarmUntil.current) open();
    else tooltipTimer.current = setTimeout(open, 80);
  }

  function leaveTooltip() {
    if (tooltipWarmUntil.current === Number.POSITIVE_INFINITY) tooltipWarmUntil.current = performance.now() + 100;
    hideTooltip();
  }

  function tooltipProps(label: string) {
    return { 'data-tooltip': label, 'aria-describedby': tooltip?.open && tooltip.label === label ? tooltipId : undefined };
  }

  // ProseMirror normally scrolls just enough to reveal the caret. Follow a
  // growing last line only if we were at the previous end (including exact fit).
  function followPromptEnd() {
    const area = promptScroll.current;
    const previous = promptScrollLimit.current;
    if (!area || area.scrollTop < previous - 1) return false;
    const maximum = area.scrollHeight - area.clientHeight;
    if (maximum <= previous) return false;
    area.scrollTop = maximum;
    return true;
  }

  useLayoutEffect(() => {
    const field = promptScroll.current?.querySelector<HTMLElement>('.image-node-prompt-editor');
    const scroller = promptScroll.current;
    if (!field || !scroller) return;
    let disposed = false;

    function syncTopFade() {
      if (disposed || !scroller) return;
      syncScrollFade(scroller);
    }

    function measure() {
      if (disposed || !field || !scroller) return;
      if (scroller.clientHeight === 0) return;
      const maximum = scroller.scrollHeight - scroller.clientHeight;
      promptScrollLimit.current = maximum;
      setContentOverflows(maximum > 1);
      syncTopFade();
    }

    measure();
    scroller.addEventListener('scroll', syncTopFade, { passive: true });
    const observer = new ResizeObserver(measure);
    observer.observe(scroller);
    observer.observe(field);
    void document.fonts.ready.then(measure);
    return () => {
      disposed = true;
      scroller.removeEventListener('scroll', syncTopFade);
      observer.disconnect();
    };
  }, [prompt, compactComposer, hasTextOutput]);

  const promptMotion = !assetKind && !compactComposer && (contentOverflows || hasTextOutput);
  useLayoutEffect(() => {
    if (promptMotion && contentOverflows && promptScroll.current) return bindImagePromptScroll(promptScroll.current);
  }, [promptMotion, contentOverflows, hasTextOutput]);

  const toolbarContent = toolbar ?? <ImagePromptToolbar modelLabel={modelLabel} modelSelection={selection} onModelSelectionChange={setSelection} aspectRatio={aspectRatio} onAspectRatioChange={setAspectRatio} locked={locked} onLockedChange={setLocked} />;

  return (
    <>
      <section
        ref={ports.node}
        className={`image-node${textInput ? ' has-text-input' : ''}${promptReadOnly ? ' has-connected-prompt' : ''}${isText ? ' text-node' : ''}${hasTextOutput ? ' has-text-output' : ''}${selected ? ' is-selected' : ''}${locked ? ' is-locked' : ''}${enhancing ? ' is-enhancing' : ''}${contentOverflows ? ' is-overflowing' : ''}${hasResult ? ' has-result' : ''}${compactComposer ? ' has-compact-composer' : ''}${hasReferences ? ' has-reference-images' : ''} ${className}`}
        aria-label={title}
        data-kind={kind}
        data-prompt-motion={promptMotion || undefined}
        aria-busy={busy}
        tabIndex={hasReferences ? -1 : undefined}
        data-toolbar-hovered={toolbarHovered || undefined}
        onPointerEnter={enterToolbarHover}
        onPointerLeave={leaveToolbarHover}
        onFocus={() => setSelected(true)}
        onPointerDown={() => setSelected(true)}
        onKeyDown={event => {
          if (event.key === 'Escape') {
            leaveTooltip();
            setSelected(false);
            if (ports.node.current?.contains(document.activeElement)) (document.activeElement as HTMLElement)?.blur();
          }
        }}
      >
        {canvasImageToolbar
          ? <CanvasImageToolbarBridge hovered={toolbarHovered} selected={selected} toolbar={elementEdit && !locked ? { ...canvasImageToolbar, editButton: elementEdit.button } : canvasImageToolbar} />
          : toolbar !== null && (canvasNodeId
            ? <CanvasNodeToolbarBridge hovered={toolbarHovered} selected={selected}>{toolbarContent}</CanvasNodeToolbarBridge>
            : <div className="image-node-toolbar-bridge">{toolbarContent}</div>)}

        {highlight && <NodeColorGlow color={highlight} selected={selected} />}
        <header className="image-node-heading">
          <h1><ImagePromptIcon name={assetKind ?? kind} /><ImageNodeTitle title={title} editable={selected} locked={locked} onChange={onTitleChange} /></h1>
          {(editModeLabel || !assetKind) && <span className="image-node-model">
            {warning && <GenerationWarning title={warning.failure.title} expanded={Boolean(expanded)} show={() => setDismissed(undefined)} />}
            {editModeLabel ? <span title={editModeLabel}>{editModeLabel}</span> : busy && Number.isFinite(generation.estimatedSeconds) && (generation.estimatedSeconds ?? 0) > 0
            ? <span className="image-node-estimate">~{Math.round(generation.estimatedSeconds!)}s</span>
            : <><ImagePromptModelBrand brand={modelBrand ?? activeModel?.brand ?? 'openai'} /><span title={displayModelLabel}>{displayModelLabel}</span></>}</span>}
          {tags.length > 0 && <span className="node-heading-tags" aria-label="节点颜色标记">{tags.map(tag => <span key={tag.id} className="node-tag-dot" style={{ background: tag.color }} title={tag.label} />)}</span>}
        </header>

        <div className="image-node-card" onClick={event => { if (!locked && !busy && !hasResult && !(event.target as HTMLElement).closest('.text-node-output, .image-node-prompt-editor')) editor.current?.focus(); }}>
          {hasResult && !busy && <div ref={resultElement} className="image-node-result" onDoubleClickCapture={event => {
            if (
              Boolean(elementEdit?.overlay)
              || !(event.target instanceof Node)
              || !event.currentTarget.contains(event.target)
              || (event.target instanceof Element && event.target.closest('.element-edit-footer, .element-edit-ref-menu, .element-edit-color-popover'))
            ) return;
            if (onPreviewImage) { event.preventDefault(); event.stopPropagation(); onPreviewImage(); }
          }}>{kind === 'audio' ? result : <ImagePromptResult
            // A newly appended action result has its own reveal. Crossfade only when browsing its history.
            key={assetKind === 'image' ? variants.length : undefined} variantId={activeVariantId}>{result}</ImagePromptResult>}{resultOverlay}{elementEdit?.overlay}</div>}
          {hasResult && !busy && !elementEdit?.overlay && resultActions}
          {assetKind === 'text' && textResult}
          {!assetKind && <div className="image-node-surface">
            <div className="image-node-surface-body">
            {referencesAbovePrompt && referenceStrip}
            <ScrollArea className="image-node-composer nowheel" viewportRef={promptScroll} viewportClassName="image-node-composer-viewport" onWheel={event => event.stopPropagation()}>
              <PromptMentionEditor ref={editor} allowMentions={kind !== 'audio'} kind={kind} prompt={prompt} mentions={promptMentions} candidates={mentionCandidates}
                onScrollToEnd={kind === 'image' ? followPromptEnd : undefined}
                readOnly={locked || promptReadOnly || audioRunning || enhancing} suggestion={suggestion} onChange={setPrompt} onEdit={onMentionEdit} />
              {!prompt && !promptReadOnly && <div className="image-node-suggestion" aria-hidden="true"><span className="image-node-suggestion-label">Try "{suggestion}"</span><kbd>tab</kbd></div>}
            </ScrollArea>

            {hasTextOutput && <div className="text-node-output nowheel nodrag nopan" onWheel={event => event.stopPropagation()}>{textResult}</div>}

            <div className="image-node-footer">
            {!referencesAbovePrompt && referenceStrip}

            <div className="image-node-actions nodrag" onClick={event => event.stopPropagation()}
              onPointerOver={event => {
                if (event.pointerType === 'touch' || !window.matchMedia('(hover: hover) and (pointer: fine)').matches) return;
                const target = (event.target as HTMLElement).closest<HTMLElement>('[data-tooltip]');
                if (target && (!(event.relatedTarget instanceof Node) || !target.contains(event.relatedTarget))) showTooltip(target);
              }}
              onPointerOut={event => {
                const target = (event.target as HTMLElement).closest<HTMLElement>('[data-tooltip]');
                if (target && (!(event.relatedTarget instanceof Node) || !target.contains(event.relatedTarget))) leaveTooltip();
              }}
              onFocusCapture={event => showTooltip(event.target as HTMLElement, true)}
              onBlurCapture={leaveTooltip}
              onPointerDownCapture={leaveTooltip}
            >
              {kind !== 'audio' && <button type="button" aria-label="提及节点" onPointerDown={event => event.preventDefault()} onClick={() => { hideTooltip(); editor.current?.mention(); onMention?.(); }} {...tooltipProps('提及节点')} disabled={locked || promptReadOnly || enhancing}><ImagePromptIcon name="mention" /></button>}
              {isText ? <button type="button" aria-label="已连接应用" aria-disabled="true" {...tooltipProps('已连接应用')}><ImagePromptIcon name="plug" /></button>
                : kind === 'video' || kind === 'audio' ? (!playbackBelowActions && playback)
                : <button type="button" aria-label="引用元素" {...tooltipProps('暂无可用元素')} disabled><ImagePromptIcon name="hash" /></button>}
              <div className="image-node-actions-right">
                {isText ? <div className="text-node-formats" role="group" aria-label="输出格式">
                  {(['txt', 'md'] as const).map(format => <button type="button" key={format} aria-pressed={format === textFormat} disabled={locked} onClick={() => onTextFormatChange?.(format)}>{format.toUpperCase()}</button>)}
                </div> : <button type="button" aria-label="语音输入提示词" onClick={kind === 'audio' && !onDictate ? e => showTooltip(e.currentTarget, true, '听写入口预览') : onDictate} {...tooltipProps('语音输入提示词')} disabled={locked || promptReadOnly || audioRunning || enhancing}><ImagePromptIcon name="mic" /></button>}
                <button type="button" className={enhancing ? 'is-enhancing' : undefined} aria-label={enhancing ? '取消优化提示词' : '优化提示词'} aria-busy={enhancing || undefined} onClick={kind === 'audio' && !onEnhance ? e => showTooltip(e.currentTarget, true, '提示词优化入口预览') : onEnhance} {...tooltipProps(enhancing ? '取消优化' : '优化提示词')} disabled={enhancing ? locked : !hasPrompt || locked || promptReadOnly || audioRunning}><ImagePromptIcon name="enhance" /></button>
                <ImagePromptGenerateControl quantity={quantity} quantityRange={kind === 'video' ? { min: 1, max: 1 } : quantityRange} onQuantityChange={updateQuantity}
                  canChangeQuantity={presetRun === undefined && kind !== 'video' && quantityEnabled && !locked && !audioRunning && !enhancing}
                  canExpand={presetRun === undefined ? canGenerate && !locked && !enhancing : Boolean(presetRun) && !busy}
                  canSend={Boolean(cancelGeneration) || (presetRun !== undefined ? Boolean(presetRun) && !busy : canGenerate && !locked && !enhancing)}
                  batchCount={cancelGeneration ? undefined : batchReference?.batchCount}
                  sendLabel={cancelGeneration ? 'Cancel generation' : 'Generate'}
                  onSend={() => cancelGeneration ? cancelGeneration() : presetRun !== undefined ? presetRun?.() : onGenerate?.({ prompt, quantity })} />
              </div>
            </div>
            {playbackBelowActions && playback}
            </div>
            </div>
          </div>}
          <ImagePromptGeneration state={generation} label={kind === 'audio' ? 'Generating audio' : kind === 'video' ? 'Generating video' : undefined} borderOnly={isText} />
        </div>

        {warning && expanded && <GenerationNotice failure={warning.failure} compact={compactComposer} close={() => setDismissed(warning.id)} />}
        <ImagePromptHistory nodeId={canvasNodeId} variants={variants} activeVariant={activeVariant} onVariantChange={onVariantChange} onVariantDragOut={onVariantDragOut} />

        {(assetKind !== 'video' || handles?.output) && <div className="image-node-ports">
          {!assetKind && <div className="image-node-inputs">
            {textInput && <div ref={element => { ports.textInput.current = element?.querySelector('button') ?? null; }}>{textInput}</div>}
            {frameInputs}
            {hasImageInput && <ImageNodeInputPort ref={ports.input} data-connection-port="image" data-connected={imageInputCount > 0 || undefined}
              disabled={locked} aria-label={frameInputs ? 'References input' : 'Image input'} onClick={onImageInput}
              label={<><span className="image-node-port-icon image-node-port-icon-image" aria-hidden="true" />{frameInputs ? 'References' : 'Image'} <span className="image-node-port-count">{imageInputCount}/{imageInputLimit}</span></>}>
              {handles?.image}
            </ImageNodeInputPort>}
            {videoInput && <div ref={element => { ports.videoInput.current = element?.querySelector('button') ?? null; }}>{videoInput}</div>}
            {audioInput && <div ref={element => { ports.audioInput.current = element?.querySelector('button') ?? null; }}>{audioInput}</div>}
          </div>}
          <ImageNodeOutputPort ref={ports.output} data-connected={outputConnected || undefined} disabled={locked} aria-label="Add connected node" onClick={onAddConnectedNode}>
            {handles?.output}
          </ImageNodeOutputPort>
        </div>}
      </section>
      {tooltip && createPortal(
        <div className="image-node-tooltip-position" style={{ left: tooltip.x, top: tooltip.y }}>
          <div id={tooltipId} role="tooltip" className="image-node-tooltip" data-state={tooltip.open ? 'open' : 'closed'}>{tooltip.label}</div>
        </div>, document.body,
      )}
    </>
  );
}
