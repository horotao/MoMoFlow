import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Background, BackgroundVariant, ViewportPortal, useStore, type Edge } from '@xyflow/react';
import { Check, ChevronRight, CircleDashed, Info, Minus, Plus, Joystick, X } from 'lucide-react';
import type { AppNode } from '../../nodes/types';
import { ScrollArea } from '../ui/scroll-area';
import { Cards } from './Cards';
import { Demo, Hint, Intro, Modal } from './Controls';
import { ListingForm } from './Listing';
import { Preview } from './Preview';
import { assetResources } from '../../nodes/assetResources';
import { packageTechnique, type TechniqueData, type TechniqueSourceGraph } from '../../nodes/technique';
import { hydrateTechniqueDraft } from '../../nodes/techniqueSource';
import {
  candidates,
  availableInputs,
  reachableOutputs,
  graphError,
  guide,
  initialListing,
  ready,
  validSlots,
  type Slot,
} from './model';
import './builder.css';

function Target({
  item,
  selected,
  side,
  toggle,
  hasResult,
}: {
  item: Slot;
  selected: boolean;
  side: string;
  toggle?: () => void;
  hasResult?: boolean;
}) {
  const node = useStore((s) => s.nodeLookup.get(item.promptFor ?? item.id));
  const [hideHover, setHideHover] = useState(false);
  if (!node || node.hidden) return null;
  const { x, y } = node.internals.positionAbsolute;
  if (item.promptFor) {
    const action = selected ? '移除提示词' : '添加提示词';
    return (
      <button
        className={'tb-inline tb-input nodrag nopan' + (!toggle ? ' tb-fixed' : '') + (hasResult ? '' : ' tb-empty')}
        style={{
          left: x + 12,
          width: Math.max(20, (node.measured.width ?? 0) - 24),
          height: hasResult ? undefined : Math.max(20, (node.measured.height ?? 0) - 12),
          top: y + (hasResult ? (node.measured.height ?? 0) - 64 : 12),
        }}
        disabled={!toggle}
        aria-label={action + ' ' + item.name}
        aria-pressed={selected}
        onClick={toggle}
      >
        <span className="tb-inline-text">{item.presets[0]}</span>
        <span className="tb-inline-label">
          {selected ? <Minus size={14} /> : <Plus size={14} />}
          {action}
        </span>
      </button>
    );
  }
  if (!toggle)
    return (
      <div
        aria-hidden
        className="tb-target tb-input tb-pinned"
        style={{ left: x, top: y, width: node.measured.width, height: node.measured.height }}
      />
    );
  const animatedTarget = item.kind === 'image' || node.type === 'text';
  return (
    <button
      data-animated-target={animatedTarget || undefined}
      data-hide-hover={(animatedTarget && hideHover) || undefined}
      className={'tb-target nodrag nopan tb-' + side}
      style={{ left: x, top: y, width: node.measured.width, height: node.measured.height }}
      aria-label={(selected ? '移除' : '添加') + (side === 'input' ? '输入' : '输出') + ' ' + item.name}
      aria-pressed={selected}
      onPointerLeave={animatedTarget ? () => setHideHover(false) : undefined}
      onBlur={animatedTarget ? () => setHideHover(false) : undefined}
      onClick={(event) => {
        if (animatedTarget) setHideHover(event.detail > 0);
        toggle();
      }}
    >
      {selected && (
        <span>
          <Check />
          已添加{side === 'input' ? '输入' : '输出'}
        </span>
      )}
      <span>
        {selected ? <Minus /> : <Plus />}
        {selected ? '移除' : '添加'}
        {side === 'input' ? '输入' : '输出'}
      </span>
    </button>
  );
}

export function TechniqueBuilder({
  active,
  editing,
  start,
  save,
  close,
  nodes,
  edges,
}: {
  active: boolean;
  editing?: TechniqueSourceGraph | null;
  start: () => void;
  save: (data: TechniqueData, editing?: TechniqueSourceGraph | null) => void;
  close: () => void;
  nodes: AppNode[];
  edges: Edge[];
}) {
  const trigger = useRef<HTMLButtonElement>(null);
  const requestExit = useRef<(() => void) | null>(null);
  const triggerLabel = active ? (editing ? '退出编辑模式' : '退出构建模式') : '构建技法';
  return (
    <>
      <Hint text={triggerLabel}>
        <button
          ref={trigger}
          className="tb-trigger nodrag nopan"
          aria-label={triggerLabel}
          aria-pressed={active}
          onClick={active ? () => requestExit.current?.() : start}
        >
          <Joystick size={18} />
        </button>
      </Hint>
      {active && (
        <Builder
          key={editing?.id ?? 'new'}
          editing={editing ?? null}
          save={save}
          requestExit={requestExit}
          nodes={nodes}
          edges={edges}
          close={() => {
            close();
            trigger.current?.focus();
          }}
        />
      )}
    </>
  );
}
function Builder({
  editing,
  nodes,
  edges,
  save,
  close,
  requestExit,
}: {
  editing: TechniqueSourceGraph | null;
  requestExit: { current: (() => void) | null };
  nodes: AppNode[];
  edges: Edge[];
  save: (data: TechniqueData, editing?: TechniqueSourceGraph | null) => void;
  close: () => void;
}) {
  const graph = useMemo(() => candidates(nodes, edges), [nodes, edges]);
  const [initialDraft] = useState(() => (editing ? hydrateTechniqueDraft(editing, graph) : null));
  const [inputs, setInputs] = useState<Slot[]>(() => initialDraft?.inputs ?? []),
    [outputs, setOutputs] = useState<Slot[]>(() => initialDraft?.outputs ?? []);

  const [data, setData] = useState(() => initialDraft?.listing ?? initialListing),
    [step, setStep] = useState(0);
  const [modal, setModal] = useState<'intro' | 'discard' | null>(() =>
    editing || localStorage.getItem('technique-intro-seen') ? null : 'intro'
  );
  const [notice, notify] = useState(() =>
    editing ? '已进入技法编辑模式，节点已锁定。退出后可继续编辑。' : '已进入技法构建模式，节点已锁定。退出后可继续编辑。'
  );
  const panel = useRef<HTMLElement>(null),
    urls = useRef(new Set<string>());
  const url = (file: File) => {
    const u = assetResources.create(file);
    urls.current.add(u);
    return u;
  };
  useEffect(() => {
    const owned = urls.current;
    return () => {
      assetResources.discard(owned);
      owned.clear();
    };
  }, []);
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => notify(''), 4800);
    return () => clearTimeout(timer);
  }, [notice]);
  const exit = () => (inputs.length || outputs.length || data.name || data.description ? setModal('discard') : close());
  useLayoutEffect(() => {
    requestExit.current = exit;
    return () => {
      requestExit.current = null;
    };
  });
  useLayoutEffect(() => {
    if (step !== 1) return;
    const canvas = panel.current!.closest('.react-flow')!;
    const upstream = new Set(outputs.map((o) => o.id));
    const incoming = new Map<string, string[]>();
    for (const edge of edges) incoming.set(edge.target, [...(incoming.get(edge.target) ?? []), edge.source]);
    for (const id of upstream) for (const source of incoming.get(id) ?? []) upstream.add(source);
    const ids = new Set(edges.filter((e) => upstream.has(e.target)).map((e) => e.id));
    const paths = Array.from(canvas.querySelectorAll('.react-flow__edge[data-id]')).filter((el) =>
      ids.has(el.getAttribute('data-id')!)
    );
    paths.forEach((el) => el.classList.add('tb-path'));
    return () => paths.forEach((el) => el.classList.remove('tb-path'));
  }, [edges, outputs, step]);
  const dismiss = () => {
    if (modal === 'intro') localStorage.setItem('technique-intro-seen', '1');
    setModal(null);
  };
  useLayoutEffect(() => {
    const canvas = panel.current!.closest('.react-flow')!;
    const locked = Array.from(
      canvas.querySelectorAll<HTMLElement>('.react-flow__nodes,.react-flow__edges,.canvas-project-panel')
    ).filter((el) => !el.inert);
    locked.forEach((el) => (el.inert = true));
    return () => locked.forEach((el) => (el.inert = false));
  }, []);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (
        e.defaultPrevented ||
        e.isComposing ||
        document.querySelector('dialog[open],[role=listbox],.tb-grip[aria-pressed=true]')
      )
        return;
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        exit();
      }
    };
    window.addEventListener('keydown', key, true);
    return () => window.removeEventListener('keydown', key, true);
  });
  const input = step === 0,
    savingStep = step === 2,
    side = input ? 'input' : 'output',
    items = input ? inputs : outputs;
  const eligible = useMemo(() => reachableOutputs(graph, inputs), [graph, inputs]);
  const available = input ? availableInputs(graph, inputs) : eligible;
  function update(next: Slot[]) {
    if (input) setInputs(next);
    else setOutputs(next);
  }
  function move(n: number) {
    const nextOutputs = n >= 1 ? outputs.filter((o) => eligible.some((i) => i.id === o.id)) : outputs;
    if (n >= 1) setOutputs(nextOutputs);
    if (n === 2) {
      if (!validSlots(nextOutputs)) {
        setStep(1);
        notify(eligible.length ? '请先选择至少一个输出。' : '没有可用的输出。');
        return;
      }
      const error = graphError(graph, inputs, nextOutputs, nodes);
      if (error) {
        setStep(1);
        notify(error);
        return;
      }
    }
    setStep(n);
    if (n !== 1 || eligible.length) notify('');
    if (n === 1 && !eligible.length) notify('没有可用的输出。');
  }
  const next = () => {
    if (savingStep) {
      save(packageTechnique(data, inputs, outputs, nodes, edges, editing?.techniqueId), editing);
      close();
      return;
    }
    if (step === 1) {
      const error = graphError(graph, inputs, outputs, nodes);
      if (error) {
        notify(error);
        return;
      }
    }
    move(step + 1);
  };
  const valid = savingStep ? ready(data) && validSlots(inputs) && validSlots(outputs) : validSlots(items);
  const canJumpTo = (index: number) => {
    if (index < step) return true;
    if (!editing || index === step) return false;
    if (index === 1) return validSlots(inputs);
    if (index === 2) return validSlots(inputs) && validSlots(outputs);
    return false;
  };
  const title = editing ? '编辑技法' : '技法构建器';
  const discardTitle = editing ? '放弃当前编辑进度？' : '放弃当前构建进度？';
  const discardBody = editing ? '当前修改将丢失。' : '当前技法草稿将丢失。';
  return (
    <>
      <Background
        bgColor="#0b0b0a"
        id="technique"
        variant={BackgroundVariant.Lines}
        gap={32}
        color="#242423"
        lineWidth={1}
      />
      {!savingStep && (
        <ViewportPortal>
          {!input &&
            inputs.map((i) => (
              <Target key={i.id} item={i} hasResult={graph.content.has(i.promptFor ?? i.id)} selected side="input" />
            ))}
          {available.map((item) => {
            const selected = items.some((i) => i.id === item.id);
            return (
              <Target
                key={item.id}
                item={item}
                hasResult={graph.content.has(item.promptFor ?? item.id)}
                selected={selected}
                side={side}
                toggle={() => update(selected ? items.filter((i) => i.id !== item.id) : [...items, item])}
              />
            );
          })}
        </ViewportPortal>
      )}
      {savingStep && <Preview inputs={inputs} outputs={outputs} name={data.name || '技法名称'} />}
      <aside
        ref={panel}
        className="tb-panel nodrag nopan nowheel"
        aria-label={title}
        onWheel={(e) => e.stopPropagation()}
      >
        <header>
          {title}
          <button aria-label="关于技法构建器" onClick={() => setModal('intro')}>
            <Info />
          </button>
          <button aria-label={editing ? '关闭技法编辑' : '关闭技法构建器'} onClick={exit}>
            <X />
          </button>
        </header>
        <nav>
          {['输入', '输出', editing ? '更新' : '保存'].map((s, i) => (
            <div key={s}>
              <button aria-current={i === step ? 'step' : undefined} disabled={!canJumpTo(i)} onClick={() => move(i)}>
                {s}
                {i === step ? <CircleDashed /> : i < step ? <Check /> : null}
              </button>
              {i < 2 && <ChevronRight />}
            </div>
          ))}
        </nav>
        <ScrollArea key={step} className="tb-scroll" viewportClassName={input ? 'tb-content tb-input-step' : 'tb-content'}>
          {savingStep ? (
            <ListingForm
              data={data}
              patch={(p) => setData({ ...data, ...p })}
              outputs={outputs}
              url={url}
              editing={Boolean(editing)}
            />
          ) : (
            <>
              <h2>
                选择哪些节点作为{input ? '输入' : '输出'}？
                <small className={'tb-count tb-' + side}>已选 {items.length} 项</small>
              </h2>
              <p>
                {input
                  ? editing
                    ? '更新工作流中的输入节点或提示词。这些选项决定了其他人运行此技法时需要提供哪些内容。'
                    : '在画布上选择工作流中的输入节点或提示词。这些选项决定了其他人运行此技法时需要提供哪些内容。'
                  : editing
                    ? '更新工作流中的输出节点。这些选项决定了其他人运行此技法时会获得哪些生成结果。'
                    : '在画布上选择工作流中的输出节点。这些选项决定了其他人运行此技法时会获得哪些生成结果。'}
              </p>
              {!input && (
                <a href={guide.replace('2-define-inputs', '3-define-outputs')} target="_blank" rel="noreferrer">
                  了解更多
                </a>
              )}
              {!items.length ? (
                <Demo name={(input ? 'Input' : 'Output') + '.mp4?tr=h-276'} />
              ) : (
                <Cards input={input} items={items} edges={graph.edges} set={update} url={url} />
              )}
            </>
          )}
        </ScrollArea>
        <footer>
          <button className="tb-secondary" onClick={() => (step ? move(step - 1) : exit())}>
            返回
          </button>
          <button disabled={!valid} onClick={next}>
            {savingStep ? (editing ? '更新' : '保存') : '继续'}
          </button>
        </footer>
      </aside>
      {notice && (
        <div role="status" className="tb-notice nodrag nopan">
          <Info size={14} />
          {notice}
          {notice === '没有可用的输出。' && (
            <span>
              <a href={guide.replace('2-define-inputs', '3-define-outputs')} target="_blank" rel="noreferrer">
                了解如何选择输出
              </a>{' '}
            </span>
          )}
          <button aria-label="关闭通知" onClick={() => notify('')}>
            <X size={14} />
          </button>
        </div>
      )}
      {modal === 'intro' && <Intro close={dismiss} />}
      {modal === 'discard' && (
        <Modal alert label={discardTitle} close={dismiss}>
          <div className="tb-discard">
            <b>{discardTitle}</b>
            <p>{discardBody}</p>
            <div>
              <button onClick={dismiss}>取消</button>
              <button className="tb-white" onClick={close}>
                放弃
              </button>
            </div>
          </div>
        </Modal>
      )}
    </>
  );
}
