import { useEdges, useNodesInitialized, useReactFlow, useStore, type NodeProps, type Rect } from '@xyflow/react';
import { Scissors, Combine } from 'lucide-react';
import { useCallback, useContext, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { ActionInputPort } from './ActionInput';
import { useMagneticPorts } from '../../../components/image-prompt-node/useMagneticPorts';
import { CanvasHistoryContext } from '../../../components/useCanvasHistory';
import { useModelTaskStore } from '../../../components/useModelTasks';
import { isCanvasAction, type AppNode, type CanvasTextAction } from '../../types';
import { ActionCard, ActionRun } from './ActionCard';
import { useActionPreview } from './focus';
import { textResultHandles } from './result';
import { startSendMotion, waitForStage } from './sendMotion';
import { planTextResults, textTargets, upgradeTightColumn } from './textResults';
import './textAction.css';

type Props = NodeProps<CanvasTextAction> & {
  parts: string[]; connected: boolean; sourceId?: string; count: number; empty: string; inputs: ReactNode; children: ReactNode;
};

export function TextActionCard({ id, type, data, selected, isConnectable, deletable, parts, connected, sourceId, count, empty, inputs, children }: Props) {
  const concat = type === 'concat-text';
  const action = concat ? '拼接文本' : '分离文本';
  const edges = useEdges();
  const targets = useMemo(() => textTargets(id, edges), [id, edges]);
  const blocked = useStore(state => parts.some((part, index) => {
    if (!part) return false;
    const node = state.nodeLookup.get(targets.get(index) ?? '');
    return node?.deletable === false || !!node?.data.locked;
  }));
  const locked = !!data.locked || !deletable;
  // Keep the last preview state between the two zoom thresholds.
  const hide = useStore(({ transform: [, , zoom] }) => zoom < .4 ? true : zoom >= .5 ? false : undefined);
  const [overview, setOverview] = useState(hide ?? true);
  if (hide !== undefined && hide !== overview) setOverview(hide);
  const { getNode, getEdges, getNodesBounds, getIntersectingNodes, setNodes, setEdges } = useReactFlow<AppNode>();
  const occupied = useCallback((rect: Rect, moving: ReadonlySet<string>) =>
    getIntersectingNodes(rect, true).some(node => node.type !== 'canvas-group' && !moving.has(node.id)), [getIntersectingNodes]);
  const measured = useNodesInitialized();
  const checkedLayout = useRef(false);
  useLayoutEffect(() => {
    if (!measured || checkedLayout.current) return;
    checkedLayout.current = true;
    if (concat || locked || targets.size < 2) return;
    const upgrade = upgradeTightColumn(targets, getNode, getNodesBounds([id]), occupied);
    if (upgrade) setNodes(upgrade);
  }, [measured, concat, locked, targets, getNode, getNodesBounds, id, occupied, setNodes]);
  const ports = useMagneticPorts(false, false, false, false);
  const history = useContext(CanvasHistoryContext);
  const { feedback } = useModelTaskStore();
  const interaction = useActionPreview({ id, selected, locked, ready: !!parts.length, isConnectable });
  const { active } = interaction;
  const fill = useRef<HTMLDivElement>(null);
  const operation = useRef<AbortController>();
  const [busy, setBusy] = useState(false);
  const hasOutput = parts.some(Boolean);
  useLayoutEffect(() => () => operation.current?.abort(), [parts, locked, blocked, sourceId]);
  async function run() {
    if (operation.current || locked || blocked || !hasOutput || !fill.current) return;
    const abort = new AbortController();
    operation.current = abort;
    setBusy(true);
    const motion = startSendMotion(fill.current, abort.signal);
    const finish = feedback.begin(id, 'text', data.label, abort.signal, () => abort.abort(), { local: true });
    let done = false;
    try {
      await waitForStage(motion.showCard, abort.signal);
      abort.signal.throwIfAborted();
      const current = getNode(id);
      if (!isCanvasAction(current) || current.type !== type) { abort.abort(); return; }
      const plan = planTextResults(id, current.data.label, parts, getEdges(), getNode, getNodesBounds([id]), occupied, concat ? 'concat' : 'split');
      if (!plan) { abort.abort(); return; }
      history.endEditGroup();
      setNodes(plan.apply);
      if (plan.wires.length) setEdges(current => [...current, ...plan.wires]);
      done = true;
      finish('done');
    } catch {
      if (!abort.signal.aborted) finish('failed', '无法' + action + '，请检查输入后重试');
    } finally {
      motion.finish(done);
      operation.current = undefined;
      setBusy(false);
    }
  }
  return <ActionCard node={ports.node} interaction={interaction} label={data.label} count={count}
    icon={concat ? Combine : Scissors} connected={connected} showHint={!overview}
    previewLabel={concat ? '拼接预览' : '分离预览，共 ' + parts.length + ' 段'}
    inputs={inputs}
    run={<ActionRun id={id} action={action} media="" busy={busy} fill={fill} run={run}
      title={blocked ? '请先解锁已连接的结果文本' : undefined} disabled={locked || blocked || !hasOutput} />}
    ports={<ActionInputPort media="text" portRef={ports.textInput} label={concat ? '文本片段' : '源文本'}
      name={action + '输入'} handle="text" connected={connected} enabled={isConnectable && !locked} />}
    sourceHandle={textResultHandles.sourceHandle}>
    {parts.length ? <>
      <div className={concat ? 'concat-text-preview' : 'split-text-preview'} hidden={overview && !active}
        data-action-interactive={active || undefined}>{children}</div>
      {overview && !active && <p className="action-preview-empty">放大画布查看预览</p>}
    </> : <p className="action-preview-empty">{!connected ? '连接文本后即可预览' : empty}</p>}
  </ActionCard>;
}
