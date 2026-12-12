import { Fragment, useEffect, useMemo, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { flushSync } from 'react-dom';
import { Handle, Position, useEdges, useReactFlow, useStore } from '@xyflow/react';
import * as Menu from '@radix-ui/react-dropdown-menu';
import { Check, Joystick, Sparkles, Upload, X } from 'lucide-react';
import { useModelTaskStore } from '../useModelTasks';
import { useCanvasNotifications } from '../CanvasNotificationsContext';
import { assetResources } from '../../nodes/assetResources';
import { readCanvasImage } from '../../nodes/importCanvasImage';
import { readCanvasVideo } from '../../nodes/importCanvasVideo';
import { presetValue, useAddTechniqueInput } from './useTechniqueInput';
import { isNodeLocked, type AppNode } from '../../nodes/types';
import { isTechnique, type CanvasTechnique } from '../../nodes/technique';
import { syncImageReferenceRatios } from '../../nodes/imageReferenceRatio';
import { isActiveTask } from '../../nodes/taskQueue';
import { composerRunEvent, type ComposerRunRequest } from '../../nodes/canvasComposerRun';
import { imageEstimateLabel } from '../../nodes/imageComposerPricing';
import { estimateTechniqueCost, bindings, outputTargets, resultColumn, type Value } from '../../nodes/techniqueRun';
import { inputPort, outputPort } from '../../nodes/techniquePorts';
import { livePreview } from '../../nodes/techniqueHistory';
import { executeTechnique } from './execute';
import { rememberTechniqueSettings, techniqueRunCount } from './techniquePreferences';
import { kindName, type Slot } from './model';

import { CanvasNodeToolbarBridge } from '../image-prompt-node/CanvasNodeToolbarBridge';
import { useNodeToolbarHover } from '../image-prompt-node/useNodeToolbarHover';
import { ImageNodeInputPort, ImageNodeOutputPort } from '../image-prompt-node/ImageNodePort';
import { ImagePromptGenerateControl } from '../image-prompt-node/ImagePromptGenerateControl';
import { ImagePromptGeneration } from '../image-prompt-node/ImagePromptGeneration';
import { useMagneticPorts } from '../image-prompt-node/useMagneticPorts';
import { ImageNodeTitle } from '../image-prompt-node/ImageNodeTitle';
import { OutputLabel, PortIcon } from './Preview';
import { Media } from './Controls';
import './live.css';
import './image-input-menu.css';

function InputMenu({
  slot,
  disabled,
  add,
  report,
}: {
  slot: Slot;
  disabled: boolean;
  add: (value?: Value) => void;
  report: (e: unknown) => void;
}) {
  const file = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const anchor = useRef<HTMLButtonElement>(null);
  const [point, position] = useState({ x: 0, y: 0 });
  const [height, measure] = useState(0);
  const rect = anchor.current?.getBoundingClientRect();
  const image = slot.kind === 'image';
  const Panel = image ? 'div' : Fragment;
  const text = slot.kind === 'text';
  const label = kindName[slot.kind];
  async function upload(f: File) {
    try {
      if (slot.kind === 'image') add(await readCanvasImage(f));
      else if (slot.kind === 'video') add(await readCanvasVideo(f));
      else if (slot.kind === 'audio')
        add({
          id: crypto.randomUUID(),
          kind: 'audio',
          name: f.name,
          url: assetResources.create(f),
          mimeType: f.type,
          size: f.size,
        });
    } catch (e) {
      report(e);
    }
  }
  const first = () => (text ? add() : file.current?.click());
  return (
    <>
      <input
        hidden
        ref={file}
        type="file"
        accept={slot.kind === 'video' ? 'video/mp4' : slot.kind + '/*'}
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (f) void upload(f);
        }}
      />
      <Menu.Root open={open} onOpenChange={setOpen} modal={false}>
        <Menu.Trigger
          ref={anchor}
          onPointerDown={(e) => position({ x: e.clientX, y: e.clientY })}
          onKeyDown={(e) => {
            const box = e.currentTarget.getBoundingClientRect();
            position({ x: box.left, y: box.bottom });
          }}
          className="tb-field nodrag nopan"
          disabled={disabled}
          aria-label={'添加' + slot.name}
          title={slot.description || slot.placeholder}
        >
          <PortIcon kind={slot.kind} />
          <span className="tb-slot-name">
            {slot.name}
            <span className="tb-connect-hint">连接{label}节点</span>
          </span>
          {slot.optional && <small>可选</small>}
        </Menu.Trigger>
        <Menu.Portal>
          <Menu.Content
            onClick={(e) => e.stopPropagation()}
            onPointerDown={(e) => e.stopPropagation()}
            className={`${image ? 'tb-image-input-menu' : 'tb-input-menu'} nodrag nopan nowheel`}
            ref={(el) => {
              if (el) measure(el.offsetHeight);
            }}
            align="start"
            avoidCollisions={false}
            style={{ maxHeight: 'calc(100vh - 32px)' }}
            alignOffset={Math.max(16, Math.min(point.x, window.innerWidth - 272)) - (rect?.left ?? 0)}
            sideOffset={Math.max(16, Math.min(point.y, window.innerHeight - height - 16)) - (rect?.bottom ?? 0)}
            onCloseAutoFocus={(e) => e.preventDefault()}
            onKeyDown={(e) => {
              e.stopPropagation();
              if (e.key === '1' || (!text && e.key === '2')) {
                e.preventDefault();
                setOpen(false);
                if (e.key === '1') first();
                else add();
              }
            }}
          >
            <Panel>
              <Menu.Label className="tb-input-label"><span>添加{label}输入</span></Menu.Label>
              <Menu.Item onSelect={first}>
                {text ? <Sparkles /> : <Upload />}
                {text ? '生成文本' : '上传' + label}
                <kbd>1</kbd>
              </Menu.Item>
              {!text && (
                <Menu.Item onSelect={() => add()}>
                  <Sparkles />
                  生成{label}
                  <kbd>2</kbd>
                </Menu.Item>
              )}
              {!!slot.presets.length && (
                <>
                  <Menu.Separator />
                  <Menu.Label className="tb-input-label"><span>使用预设</span></Menu.Label>
                  <div className={text ? 'tb-text-choices' : 'tb-media-choices'}>
                    {slot.presets.map((v, i) => (
                      <Menu.Item
                        key={i}
                        aria-label={slot.name + '预设 ' + (i + 1)}
                        title={text ? v : slot.description}
                        onSelect={() => void presetValue(slot, v).then(add).catch(report)}
                      >
                        <Media kind={slot.kind} value={v} />
                      </Menu.Item>
                    ))}
                  </div>
                </>
              )}
            </Panel>
          </Menu.Content>
        </Menu.Portal>
      </Menu.Root>
    </>
  );
}

function useTechniqueInputs(id: string, data: CanvasTechnique['data']) {
  const inputs = useStore(
    (state) => bindings({ id, data }, state.nodes as AppNode[], state.edges),
    (a, b) =>
      a.length === b.length &&
      a.every((item, i) => item.slot === b[i].slot && item.wire?.id === b[i].wire?.id && item.value === b[i].value)
  );

  const cost = useMemo(() => estimateTechniqueCost(data, inputs), [data, inputs]);
  return { inputs, cost };
}

export function LiveTechnique({
  id,
  data,
  selected,
  connectable,
  toolbar,
}: {
  id: string;
  data: CanvasTechnique['data'];
  selected: boolean;
  connectable: boolean;
  toolbar: ReactNode;
}) {
  const flow = useReactFlow<AppNode>(),
    edges = useEdges();
  const connecting = useStore((s) => s.connection.inProgress);
  const { toolbarHovered, enterToolbarHover, leaveToolbarHover } = useNodeToolbarHover();
  const toolbarHidden = useStore(
    (state) => state.userSelectionActive || state.nodes.filter((node) => node.selected).length > 1
  );
  const layoutKey = JSON.stringify([data.inputs.map(inputPort),data.outputs.map(outputPort)]);
  const ports = useMagneticPorts(false, false, false, false, layoutKey);
  const tasks = useModelTaskStore();
  const { feedback } = tasks;
  const { show } = useCanvasNotifications();
  const count = techniqueRunCount(data.runCount);
  const [progress, setProgress] = useState<number | null>(null);
  const [generationId, setGenerationId] = useState<string>();
  const active = useRef<AbortController>();
  const busy = progress !== null,
    locked = !!data.locked || !connectable;
  const { inputs, cost } = useTechniqueInputs(id, data);
  const missing = inputs.find((i) => !i.value && (!i.slot.optional || i.wire));
  const amount = cost && imageEstimateLabel(cost, count);
  const price = amount && (cost.usd !== undefined ? '预计费用 ' : '预计使用 ') + amount;
  useLayoutEffect(() => () => active.current?.abort(), [inputs, data.graph, data.locked]);
  const report = (error: unknown) =>
    show({ kind: 'model-run', description: error instanceof Error ? error.message : '技法运行失败。' });
  const bounds = () => flow.getNodes().map((n) => flow.getNodesBounds([n.id]));
  const add = useAddTechniqueInput(id);
  function setCount(runCount: number) {
    if (locked || busy) return;
    flow.updateNodeData(id, { runCount });
    rememberTechniqueSettings(id, { ...data, runCount }, 'selection');
  }
  async function run(quantity = count) {
    const node = flow.getNode(id) as CanvasTechnique | undefined;
    if (!node || missing || locked || active.current) return false;
    const targets = () => outputTargets(node, flow.getNodes(), flow.getEdges());
    const blocked = [...targets().values()].find(isNodeLocked);
    if (blocked) {
      report(new Error('请先解锁结果节点“' + (blocked.data.label ?? '') + '”。'));
      return false;
    }
    const controller = new AbortController();
    active.current = controller;
    const kind = data.outputs[0].kind;
    const jobs = feedback.beginTechnique(id, data.label, kind === '3d' ? 'image' : kind, quantity, controller.signal);
    const generation = crypto.randomUUID();
    setGenerationId(generation);
    setProgress(0);
    const created: string[] = [];
    const batch = { id: quantity > 1 ? generation : undefined, presented: new Set<string>() };
    // Sample the whole batch together. Only the queue and the label need whole percentages.
    const steps = jobs.map(() => ({ start: Date.now(), base: 0, weight: 0 }));
    const timer = window.setInterval(() => {
      const now = Date.now();
      let total = 0;
      steps.forEach(({ start, base, weight }, index) => {
        const percent = 100 * (base + weight * 0.95 * (1 - Math.exp(-(now - start) / 45000)));
        jobs[index].progress(Math.floor(percent));
        total += percent;
      });
      setProgress(total / jobs.length);
    }, 250);
    let success = true;
    async function perform(index: number, previous: Promise<void>) {
      const job = jobs[index];
      if (job.signal.aborted) {
        success = false;
        return;
      }
      let runId: string | undefined;
      job.progress(0);
      try {
        await executeTechnique(
          data,
          inputs,
          job.signal,
          (run) => {
            runId = run.id;
            const start = Date.now();
            tasks.techniquePreviews.set(id, livePreview(data, run, start));
            steps[index] = {
              start,
              base: run.done / run.order.length,
              weight: run.status === 'done' ? 0 : 1 / run.order.length,
            };
          },
          async (values, run) => {
            await previous;
            job.signal.throwIfAborted();
            const current = flow.getNode(id);
            if (!current || !isTechnique(current) || isNodeLocked(current)) return;
            const liveTargets = targets();
            for (const [slot, target] of liveTargets) {
              if (values.has(slot) && isNodeLocked(target))
                throw new Error('结果节点已锁定，无法写入“' + target.data.label + '”。');
            }
            const next = resultColumn(
              current,
              values,
              flow.getNodesBounds([id]),
              bounds(),
              liveTargets,
              (key) => flow.getNodesBounds([key]),
              batch
            );
            for (const key of next.updates.keys()) batch.presented.add(key);
            for (const item of next.nodes) batch.presented.add(item.id);
            created.push(...next.nodes.map((n) => n.id));
            const edges = flow.getEdges();
            const busyImages = new Set(
              tasks
                .getSnapshot()
                .filter(isActiveTask)
                .map((task) => task.nodeId)
            );
            flushSync(() => {
              flow.setNodes((old) => {
                let updated = old.map((n) => {
                  if (n.id !== id || !isTechnique(n)) return next.updates.get(n.id) ?? n;
                  return { ...n, data: { ...n.data, runs: [...(n.data.runs ?? []), run] } };
                });
                for (const key of next.updates.keys())
                  updated = syncImageReferenceRatios(updated, edges, key, busyImages);
                return updated.concat(next.nodes);
              });
              if (next.edges.length) flow.setEdges((old) => [...old, ...next.edges]);
            });
            if (run.status === 'done') rememberTechniqueSettings(id, data, 'generated');
          }
        );
        job.signal.throwIfAborted();
        job.finish('done');
      } catch (e) {
        success = false;
        if (!job.signal.aborted) {
          job.finish('failed', e instanceof Error ? e.message : '技法运行失败。');
          report(e);
        }
      } finally {
        if (runId) tasks.techniquePreviews.remove(id, runId);
        steps[index] = { start: 0, base: 1, weight: 0 };
      }
    }
    try {
      // Start the independent runs together. Keep commits in submission order even
      // when a later response arrives first, so the first new version stays selected.
      let previousCompletion = Promise.resolve();
      for (const index of jobs.keys()) {
        const work = perform(index, previousCompletion);
        // Failed/cancelled jobs may finish without committing. The ordering
        // barrier still includes every earlier job.
        previousCompletion = Promise.all([previousCompletion, work]).then(() => {});
      }
      await previousCompletion;
      // A repeat changes the selected versions in place. Keep the user's viewport.
      if (created.length && !controller.signal.aborted)
        requestAnimationFrame(
          () =>
            void flow.fitView({
              nodes: [id, ...created].map((id) => ({ id })),
              padding: flow.getNode(id)?.selected
                ? {
                    left: '92px',
                    right: `${Math.min(320, window.innerWidth * 0.38) + 40}px`,
                    top: '110px',
                    bottom: '90px',
                  }
                : 0.5,
              maxZoom: flow.getZoom(),
              duration: 300,
            })
        );
      return success;
    } finally {
      clearInterval(timer);
      active.current = undefined;
      // Only successful runs should animate the remaining distance to 100%.
      if (!success || controller.signal.aborted) setGenerationId(undefined);
      setProgress(null);
    }
  }
  useEffect(() => {
    function retry(event: Event) {
      const request = (event as CustomEvent<ComposerRunRequest>).detail;
      if (request.id === id) request.completion = run(request.quantity);
    }
    window.addEventListener(composerRunEvent.technique, retry);
    return () => window.removeEventListener(composerRunEvent.technique, retry);
  });
  return (
    <article ref={ports.node}
      className={`image-node image-node-card tb-node-preview${selected ? ' is-selected' : ''}${locked ? ' is-locked' : ''}`}
      data-connecting={connecting}
      data-toolbar-hovered={toolbarHovered || undefined}
      onPointerEnter={enterToolbarHover}
      onPointerLeave={leaveToolbarHover}
      aria-busy={busy}
      style={{ minHeight: Math.max(160, data.outputs.length * 44 - 2) }}
    >
      <CanvasNodeToolbarBridge hovered={toolbarHovered} selected={selected} hidden={toolbarHidden}>
        {toolbar}
      </CanvasNodeToolbarBridge>
      {generationId && (
        <ImagePromptGeneration
          fillOnly
          label="技法运行进度"
          state={busy ? { id: generationId, progress: progress / 100, smoothingMs: 450 } : null}
        />
      )}
      <header className="image-node-heading">
        <h1>
          <Joystick aria-hidden="true" />
          <ImageNodeTitle
            title={data.label}
            editable={selected}
            locked={locked}
            onChange={(label) => flow.updateNodeData(id, { label, name: label })}
          />
        </h1>
        {busy && (
          <output className="image-node-model" aria-label="运行进度" title="预计进度">
            {Math.floor(progress)}%
          </output>
        )}
      </header>
      <section>
        {data.inputs.some((s) => s.optional) ? '输入' : '必填输入'}
        {inputs.map(({ slot, wire, value }) => (
          <div
            key={slot.id}
            className="tb-socket"
            data-slot-row
            data-optional={slot.optional}
            data-wired={!!wire}
            data-ready={!!value}
          >
            {wire ? (
              <>
                <div className="tb-field" title={value ? slot.description : '请在上游节点提供内容'}>
                  {value && typeof value !== 'string' && value.kind !== 'audio' ? (
                    <Media kind={slot.kind} value={value.url} />
                  ) : (
                    <PortIcon kind={slot.kind} />
                  )}
                  <span>{slot.name}</span>
                  {value && <Check />}
                </div>
                <button
                  className="tb-unlink nodrag nopan"
                  disabled={locked || busy}
                  aria-label={'断开' + slot.name}
                  onClick={() => flow.setEdges((old) => old.filter((e) => e.id !== wire.id))}
                >
                  <X size={14} />
                </button>
              </>
            ) : (
              <InputMenu slot={slot} disabled={locked || busy} add={(value) => add(slot, value)} report={report} />
            )}

          </div>
        ))}
      </section>
      <div className="image-node-ports">
        {inputs.map(({ slot, wire }) => (
            <div key={slot.id} className="image-node-inputs tb-input-rail">
              <ImageNodeInputPort data-slot-port="input" data-connection-port={inputPort(slot)}
                data-connected={!!wire} disabled={locked || busy} aria-label={slot.name + '输入端口'}
                label={<><PortIcon kind={slot.kind}/>{slot.name}</>}>
                <Handle type="target" position={Position.Left} id={inputPort(slot)} isConnectable={!locked && !busy}/>
              </ImageNodeInputPort>
            </div>
        ))}
        {data.outputs.map((slot,index) => (
          <ImageNodeOutputPort key={slot.id} data-slot-port="output" tabIndex={-1}
            label={<OutputLabel slot={slot} />} aria-description={kindName[slot.kind]}
            aria-label={slot.name + '结果端口'} data-connected={edges.some(e=>e.source===id&&e.sourceHandle===outputPort(slot))}
            disabled={locked || busy} style={{top: ((index+.5)/data.outputs.length*100)+'%'}}>
            <Handle type="source" position={Position.Right} id={outputPort(slot)} isConnectable={false}/>
          </ImageNodeOutputPort>
        ))}
      </div>
      <div className="tb-row">
        <div className="image-node-actions nodrag nopan"
          title={busy ? '正在运行，可在队列中取消' : missing ? '请先提供'+missing.slot.name : '运行技法 × '+count+(price?' · '+price:'')}>
          <ImagePromptGenerateControl running={busy} quantity={count} quantityRange={{min:1,max:10}}
            quantityLabels={{decrease:'减少运行次数',value:'运行次数',increase:'增加运行次数'}}
            onQuantityChange={setCount} canChangeQuantity={!locked && !busy}
            canSend={!busy && !locked && !missing} sendLabel={busy?'技法运行中':'运行技法'} onSend={()=>void run()}/>
        </div>
      </div>
    </article>
  );
}
