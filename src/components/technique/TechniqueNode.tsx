import { useModelTaskStore } from '../useModelTasks';
import { GenerationOptionsPanel } from '../image-prompt-node/GenerationOptionsPanel';
import { ImagePromptIcon } from '../image-prompt-node/ImagePromptIcon';
import { TechniqueSettings } from './TechniqueSettings';
import { useEffect, useId, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { NodeToolbar, useReactFlow, type NodeProps } from '@xyflow/react';
import { Layers, LogIn, LogOut, MoreHorizontal, Pencil } from 'lucide-react';
import type { AppNode } from '../../nodes/types';
import { isTechnique, type CanvasTechnique } from '../../nodes/technique';
import { unpackTechnique } from '../../nodes/techniqueRun';
import { LiveTechnique } from './LiveTechnique';
import * as Menu from '@radix-ui/react-dropdown-menu';
import { ScrollArea } from '../ui/scroll-area';
import { ExampleRow } from './TechniqueExample';
import { Modal } from './Controls';
import { WorkflowPreview } from './WorkflowPreview';
import { techniqueSummary } from './techniqueSummary';
import { TechniqueCover } from './Listing';
import '../image-prompt-node/image-inspector.css';
import './techniqueNode.css';

function useRunning(id: string) {
  const { feedback } = useModelTaskStore();
  return useSyncExternalStore(feedback.subscribe, () =>
    feedback.getTasks().some((task) => task.nodeId === id && task.state === 'running')
  );
}

function DetachIcon() {
  return (
    <svg
      aria-hidden="true"
      width="18"
      height="18"
      viewBox="0 0 20 20"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
    >
      <path d="M8 8 5 11a3.54 3.54 0 0 0 5 5l1-1m1-3 3-3a3.54 3.54 0 1 0-5-5L9 5M3 7H1m5-3V1m8 15v3m3-6h2" />
    </svg>
  );
}
function WorkflowIcon() {
  return (
    <svg
      aria-hidden="true"
      width="18"
      height="18"
      viewBox="0 0 20 20"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
    >
      <rect x="2" y="2" width="7" height="7" rx="1.5" />
      <rect x="11" y="11" width="7" height="7" rx="1.5" />
      <path d="M5.5 9v3.5a2 2 0 0 0 2 2H11" />
    </svg>
  );
}

function useActions(id: string, data: CanvasTechnique['data']) {
  const { getNode, getEdges, setNodes, setEdges } = useReactFlow<AppNode>();
  const running = useRunning(id);
  const [graphOpen, setGraphOpen] = useState(false);
  function detach() {
    const current = getNode(id);
    if (!current || !isTechnique(current) || running || current.data.locked) return;
    const copies = unpackTechnique(id, data, getEdges());
    const first = copies.nodes[0];
    if (!first) return;
    const dx = current.position.x - first.position.x,
      dy = current.position.y - first.position.y;
    const unpacked = copies.nodes.map((n) => ({
      ...n,
      dragging: false,
      parentId: current.parentId,
      position: { x: n.position.x + dx, y: n.position.y + dy },
    }));
    setNodes((old) => old.flatMap<AppNode>((n) => (n.id === id ? unpacked : [{ ...n, selected: false }])));
    setEdges((old) => [...old.filter((e) => e.source !== id && e.target !== id), ...copies.edges]);
  }
  const dialog = graphOpen ? (
    <Modal label="查看工作流" close={() => setGraphOpen(false)}>
      <WorkflowPreview id={id} data={data} close={() => setGraphOpen(false)} />
    </Modal>
  ) : null;
  return { dialog, openGraph: () => setGraphOpen(true), detach, disabled: running || !!data.locked };
}
export function TechniqueNode({ data, id, selected, isConnectable }: NodeProps<CanvasTechnique>) {
  const { dialog, openGraph, detach, disabled } = useActions(id, data);
  const [hover, setHover] = useState(false);
  const hide = useRef<number>();
  const enter = () => {
    clearTimeout(hide.current);
    setHover(true);
  };
  const leave = () => {
    hide.current = window.setTimeout(() => setHover(false), 180);
  };
  useEffect(() => () => clearTimeout(hide.current), []);
  return (
    <div className="tb-live" onMouseEnter={enter} onMouseLeave={leave}>
      <LiveTechnique id={id} data={data} selected={selected} connectable={isConnectable} />
      {(selected || hover) && (
        <NodeToolbar onMouseEnter={enter} onMouseLeave={leave} isVisible offset={40} className="tb-tools nodrag nopan">
          <button title="拆分为节点" aria-label="拆分为节点" disabled={disabled} onClick={detach}>
            <DetachIcon />
          </button>
          <button title="查看工作流" aria-label="查看工作流" onClick={openGraph}>
            <WorkflowIcon />
          </button>
        </NodeToolbar>
      )}
      {dialog}
    </div>
  );
}

export function TechniqueDetails({ id, data }: { id: string; data: CanvasTechnique['data'] }) {
  const { dialog, openGraph, detach, disabled: busy } = useActions(id, data);
  const [infoExpanded, setInfoExpanded] = useState(true);
  const infoBodyId = useId();
  const summary = useMemo(() => techniqueSummary(data), [data]);
  const cover = data.outputs.find((o) => o.id === data.coverOutput) ?? data.outputs[0];
  const enabledOutputs = data.outputs.filter((s) => s.enabled.length > 0);
  const modelText =
    summary.models.length > 1 ? `${summary.models[0]} +${summary.models.length - 1}` : summary.models[0];
  const presetGroups = [
    { key: 'inputs', output: false, label: '输入', slots: data.inputs },
    { key: 'outputs', output: true, label: '输出', slots: data.outputs },
  ].filter((group) => group.slots.length > 0);

  return (
    <aside
      className="tb-details nodrag nopan nowheel"
      aria-label="技法详情"
      onPointerDown={(event) => event.stopPropagation()}
      onDoubleClick={(event) => event.stopPropagation()}
      onWheel={(event) => event.stopPropagation()}
      onKeyDown={(event) => {
        if (!(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== 'z') event.stopPropagation();
      }}
    >
      <ScrollArea className="tb-details-scroll" viewportClassName="tb-details-scroll-view fluid-scroll-fade">
        <div className="tb-details-stack">
          <section className="tb-info-card" aria-label="技法信息">
            <header className="tb-info-header">
              <h3 title={data.label}>{data.label}</h3>
              <button
                type="button"
                className="tb-info-toggle"
                aria-label={infoExpanded ? '收起技法信息' : '展开技法信息'}
                aria-expanded={infoExpanded}
                aria-controls={infoBodyId}
                title={infoExpanded ? '收起技法信息' : '展开技法信息'}
                onClick={() => setInfoExpanded((current) => !current)}
              >
                <ImagePromptIcon name="metadata-info" />
              </button>
            </header>
            <div
              id={infoBodyId}
              className="tb-info-collapse"
              data-expanded={infoExpanded ? 'true' : 'false'}
              aria-hidden={!infoExpanded || undefined}
              {...(infoExpanded ? {} : { inert: '' })}
            >
              <div className="tb-info-collapse-inner">
                <div className="tb-info-body">
                  {data.description && <p className="tb-info-description">{data.description}</p>}
                  <TechniqueCover data={data} cover={cover} />
                  <dl className="tb-info-meta">
                    <div>
                      <dt>节点类型</dt>
                      <dd>技法</dd>
                    </div>
                    {modelText && (
                      <div>
                        <dt>使用模型</dt>
                        <dd title={summary.models.join('、')}>{modelText}</dd>
                      </div>
                    )}
                    <div>
                      <dt>输入 / 输出</dt>
                      <dd title={summary.portsDetail}>{summary.portsLabel}</dd>
                    </div>
                    <div>
                      <dt>包含节点</dt>
                      <dd>{summary.nodeCount} 个</dd>
                    </div>
                  </dl>
                </div>
              </div>
            </div>
            <footer className="tb-info-footer">
              <button
                type="button"
                className="tb-info-action"
                disabled
                aria-label="编辑技法（预留）"
                title="编辑技法（预留）"
              >
                <Pencil size={15} />
              </button>
              <Menu.Root modal={false}>
                <Menu.Trigger asChild>
                  <button type="button" className="tb-info-action" aria-label="更多技法选项" title="更多选项">
                    <MoreHorizontal size={16} />
                  </button>
                </Menu.Trigger>
                <Menu.Portal>
                  <Menu.Content
                    className="image-information-menu tb-more-menu nodrag nopan nowheel"
                    align="start"
                    sideOffset={6}
                    collisionPadding={12}
                    onPointerDown={(e) => e.stopPropagation()}
                    onWheel={(e) => e.stopPropagation()}
                    onKeyDown={(e) => e.stopPropagation()}
                    onCloseAutoFocus={(e) => e.preventDefault()}
                  >
                    <Menu.Item onSelect={openGraph}>
                      <span className="image-information-menu-icon">
                        <WorkflowIcon />
                      </span>
                      <span>查看工作流</span>
                    </Menu.Item>
                    <Menu.Item disabled={busy} onSelect={detach}>
                      <span className="image-information-menu-icon">
                        <DetachIcon />
                      </span>
                      <span>拆分为节点</span>
                    </Menu.Item>
                  </Menu.Content>
                </Menu.Portal>
              </Menu.Root>
              <button type="button" className="tb-info-workflow-btn" onClick={openGraph}>
                <WorkflowIcon />
                <span>查看工作流</span>
              </button>
            </footer>
          </section>
          {enabledOutputs.length > 0 && (
            <GenerationOptionsPanel label="输出设置" className="tb-settings-card tb-fold-card">
              {enabledOutputs.map((slot) => (
                <TechniqueSettings
                  key={slot.id}
                  id={id}
                  node={data.graph.nodes.find((n) => n.id === slot.id)}
                  slot={slot}
                  disabled={busy || !!data.locked}
                />
              ))}
            </GenerationOptionsPanel>
          )}
          <GenerationOptionsPanel
            label="示例预设"
            className="tb-fold-card tb-presets-card"
            icon={<Layers size={14} />}
          >
            <div className="tb-examples">
              {presetGroups.map(({ key, output, label, slots }) => (
                <div key={key} className="tb-example-group">
                  <div className="tb-example-group-head">
                    {output ? <LogOut size={13} aria-hidden="true" /> : <LogIn size={13} aria-hidden="true" />}
                    <span>{label}</span>
                  </div>
                  <div className="tb-example-list">
                    {slots.map((slot) => (
                      <ExampleRow key={slot.id} id={id} slot={slot} output={output} disabled={busy} />
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </GenerationOptionsPanel>
        </div>
      </ScrollArea>
      {dialog}
    </aside>
  );
}
