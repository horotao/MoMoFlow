import { useLessonFraction, useLessonRun } from '../components/nodecademy/lessonRun';
import { TextActionResult } from './actionNode/shared/TextActionResult';
import { useModelTaskStore } from '../components/useModelTasks';
import { useBatchReference } from './useBatchReference';
import { assetResources } from './assetResources';
import { batchBindings, batchGraph } from './batch';
import { routedEdges } from './router.ts';
import { useCanvasMentions } from './CanvasMentionContext';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { Handle, NodeResizer, Position, useEdges, useNodesData, useReactFlow, useStore, useStoreApi, useUpdateNodeInternals, type NodeProps } from '@xyflow/react';
import { nodeNoticeId, useCanvasNotifications } from '../components/CanvasNotificationsContext';
import { canvasTextMaxSize, canvasTextMinSize, canvasTextSize } from './canvasImageGeometry';
import { ImagePromptNode } from '../components/image-prompt-node/ImagePromptNode';
import { syncScrollFade, useScrollFade } from '../components/ui/useScrollFade';
import { ScrollArea } from '../components/ui/scroll-area';
import { ImagePromptToolbar } from '../components/image-prompt-node/ImagePromptToolbar';
import { ImagePromptIcon } from '../components/image-prompt-node/ImagePromptIcon';
import { InputPortRing } from '../components/image-prompt-node/InputPortRing';
import { ImagePromptGeneration } from '../components/image-prompt-node/ImagePromptGeneration';
import { TextResultBody } from '../components/image-prompt-node/TextResultBody';
import { TextOutput } from '../components/image-prompt-node/TextOutput';
import { EditableTextResult } from '../components/image-prompt-node/EditableTextResult';
import { TextModelPicker } from '../components/image-prompt-node/TextModelPicker';
import { usePublishNodeGeneration, usePublishVisibleText } from './visibleCanvasText';
import { textInputReferences, textReferenceEdges } from './textReferences';
import { prepareTextRequest, runTextBatch, type TextBatchItem } from './textGenerationClient';
import { textResultHandles } from './actionNode/shared/result';
import { deepSeekFlashModel, completeTextBatchResult, editTextResult, selectTextResult, textGenerationInput, textHistory, textModelSelection } from './textGeneration';
import { textModelDisplay } from '../components/image-prompt-node/textModels';
import { imageInputHandles, isImageInputHandle } from './connectionRules';
import { isCanvasTextNode, isNodeLocked, type AppNode, type SunburstNode, type CanvasText, type TextComposerData } from './types';
import { composerRunEvent, type ComposerRunRequest } from './canvasComposerRun';
import '../components/image-prompt-node/text-prompt-node.css';
import './CanvasImageNode.css';

interface TextBatchState {
  id: string; prompt: string; model: string; previousResultId?: string; items: TextBatchItem[];
  settings: Pick<TextComposerData, 'reasoningEffort' | 'webSearch'>;
  finished?: boolean; finalResultId?: string;
}

export function CanvasTextNode(props: NodeProps<CanvasText>) {
  const { id, data, dragging, width, height } = props;
  const store = useStoreApi();
  const resizing = useStore(state => Boolean(state.nodeLookup.get(id)?.resizing));
  const canResize = useStore(state => state.elementsSelectable && !state.userSelectionRect && !state.connection.inProgress);
  const startResize = useCallback(() => {
    const { domNode, unselectNodesAndEdges, addSelectedNodes } = store.getState();
    store.setState({ nodesSelectionActive: false });
    unselectNodesAndEdges();
    addSelectedNodes([id]);
    domNode?.focus({ preventScroll: true });
  }, [id, store]);
  return <div className="canvas-image-mount canvas-text-mount" style={canvasTextSize(width, height)}>
    <Handle type="target" position={Position.Left} id={textResultHandles.targetHandle} isConnectable={false} className="action-result-anchor" />
    {data.textSource ? <TextActionResult {...props} /> : <TextComposerNode {...props} resizing={resizing} />}
    {!data.locked && (resizing || (canResize && !dragging)) && <div className="canvas-text-resize-frame nopan nokey" aria-hidden="true">
      <NodeResizer nodeId={id} minWidth={canvasTextMinSize} minHeight={canvasTextMinSize}
        maxWidth={canvasTextMaxSize} maxHeight={canvasTextMaxSize} autoScale={false} onResizeStart={startResize}
        lineClassName="canvas-text-resize" handleClassName="canvas-text-resize" />
    </div>}
  </div>;
}

function TextComposerNode({ id, data, selected, isConnectable, width, height, resizing }: NodeProps<CanvasText> & { resizing: boolean }) {
  const lesson = useLessonRun(id);
  const fraction = useLessonFraction(lesson);
  const partial = Math.min(1, Math.max(0, (fraction - .12) / .78));
  const streamingText = lesson?.generation && lesson.text ? lesson.text.slice(0, Math.floor(partial * lesson.text.length)) : undefined;
  const batchReference = useBatchReference(id);
  const { setNodes, setEdges, updateNodeData, getNode, getNodes, getEdges } = useReactFlow<AppNode>();
  const edges = routedEdges(useEdges());
  const [toolbarPins, setToolbarPins] = useState<string[]>(() => [deepSeekFlashModel]);
  const mentions = useCanvasMentions(id);
  const internals = useUpdateNodeInternals();
  const overview = useStore(state => Math.round(state.transform[2] * 100) <= 14);
  const toolbarHidden = useStore(state => state.userSelectionActive || state.nodes.filter(node => node.selected).length > 1) || resizing;
  const size = canvasTextSize(width, height);
  const composer = { ...data.textComposer, selection: textModelSelection(data.textComposer.selection) };
  const [batch, setBatch] = useState<TextBatchState | null>(null);
  const [viewingId, setViewing] = useState<string>();
  const viewing = useRef<string>();
  const [revealingResult, setRevealingResult] = useState<string>();
  const revealTimer = useRef<ReturnType<typeof setTimeout>>();
  const request = useRef<AbortController>();
  const { feedback } = useModelTaskStore();
  const { show: showNotice, dismiss: dismissNotice } = useCanvasNotifications();
  const textNoticeKey = `${id}:text`;
  const scroller = useRef<HTMLDivElement>(null);
  const follow = useRef(true);
  const history = textHistory(data);
  const active = history.find(result => result.id === data.activeTextResultId) ?? history[history.length - 1];
  const pending = (item: TextBatchItem) => item.state === 'queued' || item.state === 'running';
  const item = batch && (viewingId ? batch.items.find(item => item.id === viewingId)
    : batch.items.find(pending) ?? [...batch.items].reverse().find(item => item.result) ?? batch.items[0]);
  const showingRun = Boolean(lesson?.generation || (item && pending(item)));
  usePublishNodeGeneration(id, Boolean(batch?.items.some(pending)));
  const outputId = item?.id ?? active?.id;
  usePublishVisibleText(id, item ? item.result : active);
  const referenceEdges = useMemo(() => textReferenceEdges(id, edges), [id, edges]);
  const referenceSources = useMemo(() => referenceEdges.map(edge => edge.source), [referenceEdges]);
  const sourceNodes = useNodesData<SunburstNode | CanvasText>(referenceSources);
  const inputs = textInputReferences(referenceEdges, sourceNodes);
  const references = referenceEdges.filter(edge => isImageInputHandle(edge.targetHandle));
  const occupied = new Set(references.map(edge => edge.targetHandle));
  const available = imageInputHandles.find(handle => !occupied.has(handle));
  const connectedText = edges.some(edge => edge.target === id && edge.targetHandle === 'text');
  const batchTextEdge = batchReference && edges.find(edge => edge.id === batchReference.id && edge.targetHandle === 'text');
  const connectable = isConnectable && !data.locked;
  useLayoutEffect(() => { internals(id); }, [id, internals, connectedText, references.length, available, size.width, size.height]);
  useEffect(() => () => { request.current?.abort(); clearTimeout(revealTimer.current); }, []);
  useScrollFade(scroller, item || active ? 'top' : false);
  useLayoutEffect(() => {
    if (showingRun && follow.current && scroller.current) {
      scroller.current.scrollTop = scroller.current.scrollHeight;
      syncScrollFade(scroller.current);
    }
  }, [item?.text, streamingText, showingRun]);
  useLayoutEffect(() => {
    if (showingRun) follow.current = true;
    if (scroller.current) {
      scroller.current.scrollTop = showingRun ? scroller.current.scrollHeight : 0;
      syncScrollFade(scroller.current);
    }
  }, [outputId, showingRun]);
  useLayoutEffect(() => {
    if (batch?.finished && batch.items.every(item => !item.result || history.some(result => result.id === item.id))
      && (!batch.finalResultId || data.activeTextResultId === batch.finalResultId)) setBatch(null);
  }, [batch, history, data.activeTextResultId]);
  function edit(change: Partial<TextComposerData>) {
    if (!data.locked) updateNodeData(id, {
      ...(!data.textHistory?.length && data.text ? { textHistory: history } : {}),
      textComposer: { ...composer, ...change },
    });
  }
  const cancelCurrent = useRef(cancel);
  useLayoutEffect(() => { cancelCurrent.current = cancel; });
  const currentGenerate = useRef(generate);
  useLayoutEffect(() => { currentGenerate.current = generate; });
  useEffect(() => {
    const run = (event: Event) => {
      const detail = (event as CustomEvent<ComposerRunRequest>).detail;
      if (detail.id === id) detail.completion = currentGenerate.current(true);
    };
    window.addEventListener(composerRunEvent.text, run);
    return () => window.removeEventListener(composerRunEvent.text, run);
  }, [id]);
  async function generate(fromSelection = false) {
    if (data.lessonPreset || request.current || batch || data.locked) return;
    let plans: ReturnType<typeof textGenerationInput>[];
    try {
      const graph = { nodes: getNodes(), edges: routedEdges(getEdges()) };
      plans = batchBindings(id, graph).map(binding => {
        const item = batchGraph(graph, binding);
        return textGenerationInput(id, item.nodes, item.edges);
      });
    }
    catch (error) { feedback.fail(id, 'text', model.label, error instanceof Error ? error.message : '请检查输入。'); return; }
    const controller = new AbortController();
    request.current = controller;
    const finishTask = feedback.begin(id, 'text', model.label, controller.signal, () => cancelCurrent.current());
    const previousHistory = history;
    const prompt = composer.prompt;
    const { quantity, ...input } = plans[0];
    const release = assetResources.retain(plans.flatMap(plan => plan.images));
    const ids = Array.from({ length: quantity * plans.length }, () => crypto.randomUUID());
    const promptFor = (index: number) => (batchTextEdge ? plans[Math.floor(index / quantity)]?.prompt : undefined) ?? prompt;
    const initial: TextBatchState = { id: crypto.randomUUID(), prompt, model: input.model, previousResultId: active?.id,
      settings: { reasoningEffort: input.reasoningEffort, webSearch: input.webSearch },
      items: ids.map((itemId, index) => ({ id: itemId, state: 'queued', text: '', prompt: promptFor(index) })) };
    follow.current = true;
    clearTimeout(revealTimer.current); setRevealingResult(undefined);
    dismissNotice(nodeNoticeId(textNoticeKey)); viewing.current = undefined; setViewing(undefined); setBatch(initial);
    try {
      const executors = new Map<number, ReturnType<typeof prepareTextRequest>>();
      const execute = async (signal: AbortSignal, onText: (text: string) => void, index: number) => {
        const group = Math.floor(index / quantity);
        let prepared = executors.get(group);
        if (!prepared) {
          const { model, prompt, images, reasoningEffort, webSearch } = plans[group];
          prepared = prepareTextRequest({ model, prompt, images, reasoningEffort, webSearch }, signal);
          executors.set(group, prepared);
        }
        return (await prepared)(signal, onText);
      };
      const preservePrompt = Boolean(batchTextEdge);
      const applySelection = (current: CanvasText['data'], result: Parameters<typeof selectTextResult>[1]) => {
        const selected = selectTextResult(current, result);
        return preservePrompt ? { ...selected, textComposer: { ...selected.textComposer, prompt: current.textComposer.prompt, mentions: current.textComposer.mentions } } : selected;
      };
      const items = await runTextBatch(ids, promptFor, execute, controller.signal, {
        onChange: items => {
          if (request.current === controller && !controller.signal.aborted) setBatch({ ...initial, items });
        },
        onCompleted: result => {
          if (controller.signal.aborted) return;
          const select = !viewing.current || viewing.current === result.id;
          if (select) {
            clearTimeout(revealTimer.current); setRevealingResult(result.id);
            revealTimer.current = setTimeout(() => setRevealingResult(undefined), 450);
          }
          // React Flow may publish getNode() a frame later. Functional node
          // updates keep simultaneous completions from overwriting siblings.
          setNodes(nodes => nodes.map(node => {
            if (node.id !== id || !isCanvasTextNode(node)) return node;
            const next = completeTextBatchResult({ ...node.data,
              textHistory: node.data.textHistory?.length ? node.data.textHistory : previousHistory }, result, ids, select);
            return { ...node, data: { ...node.data, ...next, ...(select ? applySelection(node.data, result) : {}) } };
          }));
        },
      });
      if (controller.signal.aborted || !getNode(id)) return;
      const completed = items.flatMap(item => item.result ? [item.result] : []);
      const chosen = viewing.current;
      const finalResultId = !chosen || (ids.includes(chosen) && !completed.some(result => result.id === chosen))
        ? completed[completed.length - 1]?.id ?? initial.previousResultId : chosen;
      const finish = () => setNodes(nodes => nodes.map(node => {
        if (node.id !== id || !isCanvasTextNode(node)) return node;
        // Reconcile the finished batch as well as per-item commits, including
        // an undo made while other variants were still running.
        let finished = node.data;
        for (const result of completed) finished = { ...finished, ...completeTextBatchResult(finished, result, ids, false) };
        const result = completed.find(result => result.id === finalResultId) ?? textHistory(finished).find(result => result.id === finalResultId);
        return { ...node, data: { ...finished, ...(result ? applySelection(finished, result) : {}) } };
      }));
      if (fromSelection) flushSync(finish);
      else finish();
      setBatch({ ...initial, items, finished: true, finalResultId });
      const failures = items.flatMap((item, index) => item.error ? [`第 ${index + 1} 份：${item.error}`] : []);
      if (!failures.length) finishTask('done');
      else if (items.length === 1) finishTask('failed', items[0].error);
      else finishTask('failed', `${completed.length} 份成功，${failures.length} 份失败。不会自动重试。\n${failures.join('\n')}`);
      return completed.length > 0;
    } catch (error) {
      if (!controller.signal.aborted) { setBatch(null); finishTask('failed', error instanceof Error ? error.message : '文本生成失败，请检查网络后手动重试。'); }
    } finally {
      finishTask('cancelled');
      release();
      if (request.current === controller) request.current = undefined;
    }
  }
  function cancel() {
    request.current?.abort();
    const chosen = viewing.current;
    const fallback = batch && (!chosen || batch.items.some(item => item.id === chosen && !item.result))
      ? [...batch.items].reverse().find(item => item.result)?.result : undefined;
    if (fallback) setNodes(nodes => nodes.map(node => node.id === id && isCanvasTextNode(node)
      ? { ...node, data: { ...node.data, ...selectTextResult(node.data, fallback) } } : node));
    request.current = undefined; setBatch(null);
    showNotice({
      kind: 'node-notice',
      key: textNoticeKey,
      status: 'warning',
      title: '已停止文本生成',
      description: '已完成结果已保留。已提交请求仍可能计费。',
    });
  }
  const output = streamingText ?? (item ? item.text : data.text);
  const revealing = showingRun || Boolean(outputId && revealingResult === outputId);
  const preview = <TextOutput key={outputId} text={output} citations={item ? item.result?.citations : active?.citations}
    format={composer.format} streaming={showingRun} reveal={revealing} />;
  // The reference uses a 20s visual estimate and a 40s thumbnail timeline.
  const generation = item && showingRun ? { id: item.id, startedAt: item.startedAt, estimatedSeconds: 20 } : null;
  const batchIds = new Set(batch?.items.map(item => item.id));
  const variants = [
    ...history.filter(result => !batchIds.has(result.id)).map(result => ({ id: result.id, techniqueBatchId: result.techniqueBatchId, thumbnail: <ImagePromptIcon name="history-text" /> })),
    ...(batch?.items.map(item => ({ id: item.id, pending: pending(item), thumbnail: pending(item)
      ? <div className="text-node-history-loading" aria-hidden="true"><ImagePromptGeneration state={{ id: item.id, startedAt: item.startedAt,
        estimatedSeconds: 20, progress: item.state === 'queued' ? 0 : undefined }} fillOnly /></div>
      : item.error ? <span title={item.error}><ImagePromptIcon name="info" /></span> : <ImagePromptIcon name="history-text" /> })) ?? []),
  ];
  const displayedPrompt = batchTextEdge
    ? ((item ? (item.result?.prompt ?? item.prompt) : active?.prompt) || batchReference?.prompt || '')
    : composer.prompt;
  const format = composer.format;
  const model = textModelDisplay(composer.selection);
  const controls = { locked: Boolean(data.locked), onLockedChange: (locked: boolean) => updateNodeData(id, { locked }) };
  return <>
    <ImagePromptNode batchReference={batchReference} kind="text" {...controls} title={data.label || 'Text'} modelLabel={model.label} modelBrand={model.brand}
      onTitleChange={label => {
        const node = getNode(id);
        if (node && !isNodeLocked(node)) updateNodeData(id, { label });
      }}
      selected={selected} onSelectedChange={value => {
        if (selected !== value) setNodes(nodes => nodes.map(node => node.id === id ? { ...node, selected: value } : value ? { ...node, selected: false } : node));
      }}
      promptMentions={batchTextEdge ? [] : composer.mentions} mentionCandidates={mentions.candidates} onMentionEdit={batchTextEdge ? undefined : mentions.onEdit}
      prompt={displayedPrompt} promptReadOnly={Boolean(batchTextEdge || data.lessonPreset)} onPromptChange={prompt => edit({ prompt })} suggestion="Short film logline and synopsis"
      quantity={composer.quantity} onQuantityChange={quantity => edit({ quantity })} onGenerate={() => { void generate(); }} presetRun={data.lessonPreset ? lesson?.run ?? null : undefined} onCancelGeneration={lesson?.cancel ?? cancel} canGenerateWithoutPrompt={connectedText && !batchTextEdge}
      textFormat={format} onTextFormatChange={format => edit({ format })}
      generation={lesson?.generation ?? (showingRun ? generation : null)}
      variants={variants} activeVariant={Math.max(0, variants.findIndex(variant => variant.id === outputId))}
      onVariantChange={index => {
        if (data.locked) return;
        clearTimeout(revealTimer.current); setRevealingResult(undefined);
        const variant = variants[index];
        if (!variant) return;
        viewing.current = variant.id; setViewing(variant.id);
        const batchItem = batch?.items.find(item => item.id === variant.id);
        const result = history.find(result => result.id === variant.id) ?? batchItem?.result;
        if (result) setNodes(nodes => nodes.map(node => {
          if (node.id !== id || !isCanvasTextNode(node)) return node;
          const next = selectTextResult(node.data, result);
          return { ...node, data: { ...node.data, ...next,
            ...(batchTextEdge ? { textComposer: { ...next.textComposer, prompt: node.data.textComposer.prompt, mentions: node.data.textComposer.mentions } } : {}) } };
        }));
        else if (batch) {
          follow.current = true;
          setNodes(nodes => nodes.map(node => {
            if (node.id !== id || !isCanvasTextNode(node)) return node;
            const previous = [...batch.items].reverse().find(item => item.result)?.result
              ?? textHistory(node.data).find(result => result.id === batch.previousResultId);
            return { ...node, data: { ...node.data, ...(previous ? selectTextResult(node.data, previous) : {}),
              textComposer: { ...node.data.textComposer, ...batch.settings, prompt: batch.prompt, selection: { modelIds: [batch.model], autoSelect: false, multiple: false } } } };
          }));
        }
      }}
      textResult={lesson?.generation || item || active ? <ScrollArea className="text-node-output-area" orientation="both" viewportRef={scroller} viewportClassName="text-node-output-scroll"
        viewportProps={{ onScroll: event => {
          const el = event.currentTarget;
          follow.current = el.scrollTop + el.clientHeight >= el.scrollHeight - 20;
        } }}>
        <TextResultBody disabled={revealing || Boolean(item?.error)}>
          {item?.error ? <div className="text-node-output-source">{item.error}</div>
            : !lesson && !batch && !data.locked && active
              ? <EditableTextResult key={active.id} text={output}
                onChange={text => updateNodeData(id, node => isCanvasTextNode(node) ? editTextResult(node.data, active.id, text) : {})}>
                {preview}
              </EditableTextResult>
              : preview}
        </TextResultBody>
      </ScrollArea> : undefined}
      imageInputCount={references.length} outputConnected={edges.some(edge => edge.source === id)}
      references={inputs}
      onRemoveReference={edgeId => {
        if (!data.locked) setEdges(current => current.filter(edge => edge.target !== id || edge.id !== edgeId));
      }}
      textInput={<button type="button" className="image-node-input text-node-input" data-connection-port="text" data-connected={connectedText || undefined} aria-label="Text input" disabled={data.locked}>
        <span className="image-node-port-label"><ImagePromptIcon name="text" />Text</span>
        <InputPortRing />
        <Handle type="target" position={Position.Left} id="text" isConnectable={connectable} />
      </button>}
      handles={{ image: [...(available ? [available] : []), ...imageInputHandles.filter(handle => occupied.has(handle))].map(handle =>
        <Handle key={handle} type="target" position={Position.Left} id={handle} isConnectable={connectable && handle === available} style={{ pointerEvents: handle === available ? undefined : 'none' }} />),
      output: <Handle type="source" position={Position.Right} id="text" isConnectable={connectable} /> }}
      toolbar={toolbarHidden || (overview && !selected) ? null : <ImagePromptToolbar className="nodrag nopan" {...controls}
        textHasOutput={Boolean(batch || active)}
        textModelPicker={<TextModelPicker selection={composer.selection} onChange={selection => edit({ selection })} locked={data.locked} pinned={toolbarPins} onPinnedChange={setToolbarPins} />} />}
    />
  </>;
}
