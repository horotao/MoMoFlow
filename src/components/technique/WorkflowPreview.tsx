import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type SyntheticEvent } from 'react';
import { Handle, Position, ReactFlow, ReactFlowProvider, useReactFlow, type NodeProps } from '@xyflow/react';
import { AlignLeft, AudioLines, Box, Image, Joystick, Video, Eye, RotateCcw } from 'lucide-react';
import type { TechniqueData } from '../../nodes/technique';
import { useModelTaskStore } from '../useModelTasks';
import { bindings, outputTargets, prepareTechnique, valueOf, type Value } from '../../nodes/techniqueRun';
import { exampleView, canvasView, startRun, type ViewItem, type WorkflowView } from '../../nodes/techniqueHistory';
import { ScrollArea } from '../ui/scroll-area';
import type { AppNode } from '../../nodes/types';
import { ImagePromptGeneration } from '../image-prompt-node/ImagePromptGeneration';
import { Media } from './Controls';
import { workflowPreviewGraph, type PreviewTile } from './workflowPreviewGraph';
import './workflowPreview.css';

const icons = { text: AlignLeft, image: Image, audio: AudioLines, video: Video, '3d': Box };

const stepLabels = { pending: '等待中', running: '生成中', failed: '生成失败', skipped: '未执行', unavailable: '未保存' };
const statusLabels = { running: '运行中', done: '已完成', failed: '失败' };

function VisionStep({ slot, references }: { slot: ViewItem; references?: ViewItem[] }) {
  return (
    <div className="tb-vision">
      <div className="tb-vision-images">
        {references?.map(({ id, name, value }) => <img key={id} src={value} alt={name} draggable={false} />)}
      </div>
      <ScrollArea className="tb-preview-nopan tb-preview-nowheel" viewportProps={{ 'aria-label': '识别指令' }}>
        {slot.vision?.instruction}
      </ScrollArea>
      <ScrollArea className="tb-preview-nopan tb-preview-nowheel tb-vision-result" viewportProps={{ 'aria-label': '生成的提示词' }}>
        {slot.state ? (slot.state === 'running' ? '正在识别参考图…' : stepLabels[slot.state]) : slot.value || '未生成'}
      </ScrollArea>
    </div>
  );
}

function TileView({ data }: NodeProps<PreviewTile>) {
  if (data.role === 'frame') {
    return (
      <div className="tb-tile tb-frame">
        <div className="tb-tile-title">
          <Joystick size={12} />
          <span>{data.name}</span>
        </div>
      </div>
    );
  }
  const slot = data.role === 'port' ? undefined : data.slot;
  const Icon = slot?.kind && icons[slot.kind];
  return (
    <div className={'tb-tile tb-' + data.role}>
      {data.role !== 'input' && <Handle type="target" position={Position.Left} />}
      {data.role !== 'port' && (
        <div className="tb-tile-title">
          {data.role === 'internal' && slot?.vision && <AlignLeft size={12} />}
          {data.role !== 'internal' && Icon && (
            <b>
              <Icon size={12} />
              {data.role === 'input' ? '输入' : '输出'}
            </b>
          )}
          <span>{data.role === 'internal' ? data.name : data.slot.name}</span>
          {data.role === 'internal' && slot?.model && <small>{slot.model}</small>}
          {data.role === 'output' && data.model && <small>{data.model}</small>}
        </div>
      )}
      {data.role === 'internal' && data.slot.vision ? (
        <VisionStep slot={data.slot} references={data.references} />
      ) : slot?.state ? (
        <span className="tb-step-state" data-state={slot.state}>
          {slot.state !== 'running' && stepLabels[slot.state]}
        </span>
      ) : slot?.kind && slot.value ? (
        <Media kind={slot.kind} value={slot.value} alt={slot.name} />
      ) : (
        data.role !== 'port' && <span>{data.role === 'input' ? '未提供' : data.role === 'internal' ? data.name : '未生成'}</span>
      )}
      {slot && data.role !== 'input' && (
        <div className="tb-step-animation">
          <ImagePromptGeneration state={slot.generation ?? null} borderOnly={slot.kind === 'text'} label={slot.name + ' · 生成中'} />
        </div>
      )}
      {data.role !== 'output' && <Handle type="source" position={Position.Right} />}
    </div>
  );
}

const nodeTypes = { tile: TileView };

function useLegacyView(id: string, data: TechniqueData) {
  const { getNodes, getEdges } = useReactFlow<AppNode>();
  return useMemo(() => {
    if (data.runs?.length) return;
    const nodes = getNodes(), edges = getEdges();
    const node = { id, data };
    const outputs = new Map<string, Value>();
    for (const [key, target] of outputTargets(node, nodes, edges)) {
      const value = valueOf(target);
      if (value) outputs.set(key, value);
    }
    if (!data.outputs.some(slot => {
      const value = outputs.get(slot.id);
      return value && (typeof value === 'string' ? value : value.url) !== slot.presets[0];
    })) return;
    const inputs = bindings(node, nodes, edges);
    try {
      const { order } = prepareTechnique(data, inputs);
      return canvasView(startRun(data, inputs, order), outputs);
    } catch {
      // An incomplete pre-history canvas may have lost an input since its last run.
      return;
    }
  }, [id, data, getNodes, getEdges]);
}

export function WorkflowPreview({ id, data, close }: { id: string; data: TechniqueData; close: () => void }) {
  const store = useModelTaskStore().techniquePreviews;
  const live = useSyncExternalStore(store.subscribe, () => store.get(id));
  const runs = live?.length ? live : data.runs;
  const selected = runs?.[runs.length - 1];
  const legacy = useLegacyView(id, data);
  const view = useMemo(() => selected?.view ?? legacy ?? exampleView(data), [selected, legacy, data]);
  const active = selected?.order[selected.done];
  const step = active && [...view.internal, ...view.outputs].find(item => item.id === active);
  return (
    <div className="tb-graph">
      <header>
        <Eye size={14} />
        <span>只读工作流</span>
        <button onClick={close}><RotateCcw size={12} />返回</button>
      </header>
      {selected && step && (
        <div className="tb-run-progress" role="status" data-status={selected.status}>
          {selected.done + 1} / {selected.order.length} · {step.name} · {statusLabels[selected.status]}
        </div>
      )}
      <ReactFlowProvider key={selected?.id}>
        <Graph view={view} />
      </ReactFlowProvider>
    </div>
  );
}

function Graph({ view }: { view: WorkflowView }) {
  const [loadedRatios, setLoadedRatios] = useState(() => new Map<string, string>());
  const preview = useMemo(() => workflowPreviewGraph(view, loadedRatios), [view, loadedRatios]);
  const { fitView } = useReactFlow<PreviewTile>();
  const navigated = useRef(false);
  // Old runs and uploaded presets may only contain a URL. Reuse the rendered image.
  function rememberRatio({ target }: SyntheticEvent) {
    if (!(target instanceof HTMLImageElement) || !target.naturalWidth || !target.naturalHeight) return;
    const url = target.getAttribute('src');
    if (!url) return;
    const ratio = `${target.naturalWidth}:${target.naturalHeight}`;
    if (loadedRatios.get(url) === ratio) return;
    if (![...view.inputs, ...view.internal, ...view.outputs].some(item =>
      item.kind === 'image' && item.value === url && item.imageRatio !== ratio)) return;
    setLoadedRatios(current => new Map(current).set(url, ratio));
  }
  // Refit late measurements without undoing the user's pan or zoom.
  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      if (!navigated.current) void fitView({ padding: 0.12 });
    });
    return () => cancelAnimationFrame(frame);
  }, [fitView, preview]);
  // The outer dialog blocks the main canvas with nopan/nowheel. React Flow
  // checks all ancestors, so the nested viewport needs its own exclusion classes.
  return (
    <div className="tb-workflow" onLoadCapture={rememberRatio}>
      <ReactFlow
        {...preview}
        onMoveStart={(event) => { if (event) navigated.current = true; }}
        nodeTypes={nodeTypes}
        noPanClassName="tb-preview-nopan"
        noWheelClassName="tb-preview-nowheel"
        panOnDrag
        zoomOnScroll
        zoomOnPinch
        fitView
        fitViewOptions={{ padding: 0.12 }}
        minZoom={0.01}
        maxZoom={2}
        nodesDraggable={false}
        nodesConnectable={false}
        elementsSelectable={false}
        nodesFocusable={false}
        edgesFocusable={false}
        deleteKeyCode={null}
        proOptions={{ hideAttribution: true }}
      />
    </div>
  );
}
