import { Handle, Position, useEdges, useNodesData, useNodesInitialized, useReactFlow, useStore, type NodeProps, type Rect } from '@xyflow/react';
import { AlignLeft, MousePointerClick, Scissors, X } from 'lucide-react';
import { useCallback, useContext, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { InputPortRing } from '../../../components/image-prompt-node/InputPortRing';
import { useMagneticPorts } from '../../../components/image-prompt-node/useMagneticPorts';
import { CanvasHistoryContext } from '../../../components/useCanvasHistory';
import { useModelTaskStore } from '../../../components/useModelTasks';
import { routedEdges } from '../../router';
import { textOutputValue } from '../../textGeneration';
import type { AppNode, CanvasSplitText, CanvasText } from '../../types';
import { ActionHeading, ActionRun } from '../shared/ActionCard';
import { usePreviewFocus } from '../shared/focus';
import { cardGeometry } from '../shared/geometry';
import { splitHandles } from '../shared/result';
import { startSendMotion, waitForStage } from '../shared/sendMotion';
import { planSplit, splitTargets, upgradeTightColumn } from './results';
import { splitSettings, splitText, visibleSplitKeys } from './settings';
import './split.css';

export function SplitTextNode({ id, data, selected, isConnectable, deletable }: NodeProps<CanvasSplitText>) {
  const edges = useEdges();
  const incoming = routedEdges(edges).find(edge => edge.target === id && edge.targetHandle === 'text');
  const source = useNodesData<CanvasText>(incoming?.source ?? '');
  const text = source?.type === 'text' && source.data.textComposer ? textOutputValue(source.data) : '';
  const settings = useMemo(() => splitSettings(data.settings), [data.settings]);
  const parts = useMemo(() => splitText(text, settings), [text, settings]);
  const targets = useMemo(() => splitTargets(id, edges), [id, edges]);
  const blocked = useStore(state => parts.some((part, index) => {
    if (!part) return false;
    const node = state.nodeLookup.get(targets.get(index) ?? '');
    return node?.deletable === false || !!node?.data.locked;
  }));
  const locked = !!data.locked || !deletable;
  const overview = useStore(state => Math.round(state.transform[2] * 100) <= 14);
  const single = useStore(state => selected && !state.nodes.some(n => n.selected && n.id !== id));
  const { getNode, getEdges, getNodesBounds, getIntersectingNodes, setNodes, setEdges } = useReactFlow<AppNode>();
  const occupied = useCallback((rect: Rect, moving: ReadonlySet<string>) =>
    getIntersectingNodes(rect, true).some(node => node.type !== 'canvas-group' && !moving.has(node.id)), [getIntersectingNodes]);
  const measured = useNodesInitialized();
  const checkedLayout = useRef(false);
  useLayoutEffect(() => {
    if (!measured || checkedLayout.current) return;
    checkedLayout.current = true;
    if (locked || targets.size < 2) return;
    const upgrade = upgradeTightColumn(targets, getNode, getNodesBounds([id]), occupied);
    if (upgrade) setNodes(upgrade);
  }, [measured, locked, targets, getNode, getNodesBounds, id, occupied, setNodes]);
  const ports = useMagneticPorts(false, false, false, false);
  const history = useContext(CanvasHistoryContext);
  const { feedback } = useModelTaskStore();
  const preview = useRef<HTMLDivElement>(null);
  const fill = useRef<HTMLDivElement>(null);
  const operation = useRef<AbortController>();
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState(false);
  const active = editing && single && !locked && !!parts.length;
  const sourceName = source?.data.label || (incoming ? 'Text' : '源文本');
  const close = useCallback(() => setEditing(false), []);
  usePreviewFocus(active, preview, close);
  useLayoutEffect(() => { if (!active) close(); }, [active, close]);
  useLayoutEffect(() => () => operation.current?.abort(), [parts, locked, blocked, incoming?.source]);
  function open() {
    if (locked || !parts.length || !isConnectable) return;
    if (!single) setNodes(nodes => nodes.map(n => ({ ...n, selected: n.id === id })));
    setEditing(true);
  }
  async function run() {
    if (operation.current || locked || blocked || !parts.length || !fill.current) return;
    const abort = new AbortController();
    operation.current = abort;
    setBusy(true);
    const motion = startSendMotion(fill.current, abort.signal);
    const finish = feedback.begin(id, 'text', data.label, abort.signal, () => abort.abort(), { local: true });
    let done = false;
    try {
      await waitForStage(motion.showCard, abort.signal);
      abort.signal.throwIfAborted();
      const plan = planSplit(id, data.label, parts, getEdges(), getNode, getNodesBounds([id]), occupied);
      if (!plan) { abort.abort(); return; }
      history.endEditGroup();
      setNodes(plan.apply);
      if (plan.wires.length) setEdges(current => [...current, ...plan.wires]);
      done = true;
      finish('done');
    } catch {
      if (!abort.signal.aborted) finish('failed', '无法分离文本，请检查输入后重试');
    } finally {
      motion.finish(done);
      operation.current = undefined;
      setBusy(false);
    }
  }
  return <section style={cardGeometry} ref={ports.node}
    className={'image-node action-node' + (selected ? ' is-selected' : '') + (locked ? ' is-locked' : '')}
    data-editing={active || undefined}>
    <ActionHeading id={id} icon={Scissors} label={data.label} single={single} locked={locked}
      count={visibleSplitKeys(settings.splitMode).length} />
    {active && <button className="action-close nodrag nopan" type="button" onClick={close}><X />关闭<kbd>esc</kbd></button>}
    <div className="action-card" data-unconnected={!incoming || undefined}>
      <div className={'action-preview' + (active ? ' nodrag nopan nowheel' : '')} ref={preview}
        tabIndex={parts.length && !locked ? 0 : -1} aria-label={'分离预览，共 ' + parts.length + ' 段'}
        onDoubleClick={event => { event.stopPropagation(); open(); }}
        onKeyDown={event => { if (event.key === 'Enter' && !active) { event.stopPropagation(); open(); } }}>
        {parts.length ? <>
          <div className="split-text-preview" hidden={overview && !active} data-action-interactive={active || undefined}>
            <div className="split-text-count">{parts.length} {parts.length === 1 ? 'PART' : 'PARTS'}</div>
            <ol>
              {parts.map((part, index) => <li key={index}><span>{index + 1}</span><div>{part}</div></li>)}
            </ol>
          </div>
          {overview && !active && <p className="action-preview-empty">放大画布查看预览</p>}
        </> : <p className="action-preview-empty">{!incoming ? '连接文本后即可预览' : text ? '没有可输出的片段' : '等待上游文本'}</p>}
        {!!parts.length && !overview && !active && !locked && <div className="action-hint">
          <span><MousePointerClick /></span><span>双击进行交互</span>
        </div>}
      </div>
      <div className="action-inputs">输入
        <div className="action-file" data-empty={!incoming || undefined}>
          <div className="action-source-icon"><AlignLeft /></div>
          <span title={sourceName}>{sourceName}</span>
        </div>
      </div>
      <ActionRun id={id} action="分离文本" media="" busy={busy} fill={fill} run={run}
        title={blocked ? '请先解锁已连接的结果文本' : undefined} disabled={locked || blocked || !parts.length} />
    </div>
    <div className="image-node-ports"><div className="image-node-inputs">
      <button ref={ports.textInput} type="button" className="image-node-input" data-connection-port="text"
        data-connected={!!incoming} aria-label="分离文本输入" disabled={!isConnectable || locked}>
        <span className="image-node-port-label"><AlignLeft />源文本</span><InputPortRing />
        <Handle type="target" position={Position.Left} id="text" isConnectable={isConnectable && !locked} />
      </button>
    </div></div>
    <Handle type="source" position={Position.Right} id={splitHandles.sourceHandle} isConnectable={false} className="action-result-anchor" />
  </section>;
}
