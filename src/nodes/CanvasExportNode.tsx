import * as Menu from '@radix-ui/react-dropdown-menu';
import { Handle, Position, useUpdateNodeInternals, useEdges, useNodesData, useReactFlow, useStore, type NodeProps } from '@xyflow/react';
import { Check, ChevronDown, Download, File, Info, Monitor, MoreHorizontal, Pencil, PencilLine, RotateCcw, Search, Trash2, Upload } from 'lucide-react';
import { Fragment, useContext, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { NodeToolbarTooltip, NodeToolbarTooltipScope } from '../components/NodeToolbarTooltip';
import { ScrollArea } from '../components/ui/scroll-area';
import { ProjectNameContext } from '../components/ProjectNameContext';
import { nodeNoticeId, useCanvasNotifications } from '../components/CanvasNotificationsContext';
import { CanvasNodeToolbarBridge } from '../components/image-prompt-node/CanvasNodeToolbarBridge';
import { ImageNodeTitle } from '../components/image-prompt-node/ImageNodeTitle';
import { InputPortRing } from '../components/image-prompt-node/InputPortRing';
import { useMagneticPorts } from '../components/image-prompt-node/useMagneticPorts';
import { selectedImageResult } from './annotationGraph';
import { imageInputHandles } from './connectionRules';
import { defaultNaming, exportNames, nameParts, namingLabels, type ExportNaming, type NamePart, type NameToken } from './exportNames';
import { downloadAsset, downloadAssets } from './fileMedia';
import { routedEdges } from './router';
import type { AppNode, CanvasExport, CanvasImage, FileAsset } from './types';
import './CanvasExportNode.css';

const labels: Record<NamePart, string> = { prefix: '前缀', name: '名称', suffix: '后缀' };
const tokenGroups: NameToken[][] = [
  ['none'], ['name', 'custom'], ['sequence', 'serial'], ['upper', 'lower'],
  ['size', 'dimensions'], ['aspect', 'ratio'], ['project', 'date', 'time'],
];
const examples: Partial<Record<NameToken, string>> = {
  sequence: '1, 2, 3', serial: '001, 002, 003', upper: 'A, B, C', lower: 'a, b, c',
  size: '1920x1080', dimensions: '1920w-1080h', aspect: '16-9', ratio: '16x9',
};
const separatorOptions: ReadonlyArray<{ value: string; label: string; example?: string }> = [
  { value: '', label: '无' },
  { value: ' ', label: '空格', example: '␣' },
  { value: '-', label: '连字符', example: '-' },
  { value: '_', label: '下划线', example: '_' },
  { value: '.', label: '句点', example: '.' },
];

interface ExportEntry {
  file: FileAsset;
  sourceId: string;
  sourceLocked: boolean;
  targetHandle: string;
}

function withPreservedExtension(original: string, next: string) {
  const trimmed = next.trim();
  if (!trimmed) return original;
  const ext = original.match(/\.[a-z0-9]+$/i)?.[0] ?? '';
  if (!ext || /\.[a-z0-9]+$/i.test(trimmed)) return trimmed;
  return trimmed + ext;
}

function ExportListItem({ entry, exportName, locked, onRename, onFocus, onRemove }: {
  entry: ExportEntry;
  exportName: string;
  locked: boolean;
  onRename: (name: string) => void;
  onFocus: () => void;
  onRemove: () => void;
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(entry.file.name);
  const inputRef = useRef<HTMLInputElement>(null);
  const renamingRef = useRef(false);

  function startRename() {
    const ext = entry.file.name.match(/\.[a-z0-9]+$/i)?.[0] ?? '';
    const stem = entry.file.name.slice(0, entry.file.name.length - ext.length);
    renamingRef.current = true;
    setDraft(stem || entry.file.name);
    setEditing(true);
    requestAnimationFrame(() => {
      inputRef.current?.focus();
      inputRef.current?.select();
    });
  }

  function commitRename() {
    setEditing(false);
    const next = withPreservedExtension(entry.file.name, draft);
    if (next !== entry.file.name) onRename(next);
  }

  return <li className="export-list-item" data-menu-open={menuOpen ? 'true' : undefined}>
    <img src={entry.file.url} alt="" draggable={false} />
    <div className="export-list-meta">
      {editing
        ? <input ref={inputRef} className="export-item-input nodrag nopan nowheel" aria-label="重命名文件"
            value={draft} onChange={event => setDraft(event.target.value)}
            onBlur={commitRename}
            onKeyDown={event => {
              event.stopPropagation();
              if (event.key === 'Enter' && !event.nativeEvent.isComposing) { event.preventDefault(); commitRename(); }
              if (event.key === 'Escape') { event.preventDefault(); setEditing(false); }
            }} />
        : <span title={entry.file.name}>{entry.file.name}</span>}
      <small title={exportName}>{exportName}</small>
    </div>
    <Menu.Root modal={false} open={menuOpen} onOpenChange={setMenuOpen}>
      <Menu.Trigger asChild>
        <button type="button" className="export-item-more nodrag nopan nowheel" aria-label={`更多操作：${entry.file.name}`}
          onKeyDown={event => event.stopPropagation()}>
          <MoreHorizontal size={16} aria-hidden="true" />
        </button>
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Content align="end" side="bottom" sideOffset={6} collisionPadding={8}
          className="canvas-node-actions export-item-menu nodrag nopan nowheel"
          onCloseAutoFocus={event => {
            if (renamingRef.current) {
              renamingRef.current = false;
              event.preventDefault();
            }
          }}
          onKeyDown={event => event.stopPropagation()}>
          <Menu.Item className="canvas-node-action export-item-menu-row" disabled={locked || entry.sourceLocked} onSelect={startRename}>
            <span className="canvas-node-action-icon" aria-hidden="true"><Pencil size={14} /></span>
            <span>重命名</span>
          </Menu.Item>
          <Menu.Item className="canvas-node-action export-item-menu-row" onSelect={onFocus}>
            <span className="canvas-node-action-icon" aria-hidden="true"><Search size={14} /></span>
            <span>定位节点</span>
          </Menu.Item>
          <Menu.Separator />
          <Menu.Item className="canvas-node-action export-item-menu-row" disabled={locked} onSelect={onRemove}>
            <span className="canvas-node-action-icon" aria-hidden="true"><Trash2 size={14} /></span>
            <span>移除</span>
          </Menu.Item>
        </Menu.Content>
      </Menu.Portal>
    </Menu.Root>
  </li>;
}

function NamingField({ part, rule, change }: { part: NamePart; rule: ExportNaming; change: (rule: ExportNaming) => void }) {
  const token = rule[part];
  const inputRef = useRef<HTMLInputElement>(null);
  return <div className="export-field">
    <Menu.Root modal={false}>
      <Menu.Trigger className="export-field-trigger" aria-label={labels[part] + '：' + namingLabels[token]}>
        <span className="export-field-label">{labels[part]}</span>
        {token === 'none'
          ? <span className="export-field-dash" aria-hidden="true" />
          : token !== 'custom' && <span className="export-field-value">{namingLabels[token]}</span>}
        <ChevronDown size={12} className="export-chevron" aria-hidden="true" />
      </Menu.Trigger>
      <Menu.Portal><Menu.Content data-toolbar-surface="glass" className="canvas-node-actions export-dropdown nodrag nopan nowheel" sideOffset={8} collisionPadding={8}>
        <ScrollArea className="canvas-node-actions-scroll-area" viewportClassName="canvas-node-actions-scroll fluid-scroll-fade">
          {tokenGroups.map((group, index) => <Menu.Group key={group[0]}>
            {index > 0 && <Menu.Separator />}
            {group.map(key => <Menu.CheckboxItem key={key} checked={key === token} className="canvas-node-action export-option"
              onSelect={() => {
                change({ ...rule, [part]: key });
                if (key === 'custom') requestAnimationFrame(() => inputRef.current?.focus());
              }}>
              <span className="export-option-label">{namingLabels[key]}</span>
              {examples[key] && <span className="export-option-example">{examples[key]}</span>}
              <span className="export-option-check" aria-hidden="true"><Menu.ItemIndicator><Check size={14} /></Menu.ItemIndicator></span>
            </Menu.CheckboxItem>)}
          </Menu.Group>)}
        </ScrollArea>
      </Menu.Content></Menu.Portal>
    </Menu.Root>
    {token === 'custom' && <input ref={inputRef} className="export-custom-input" aria-label={labels[part] + '自定义文本'} placeholder="输入文本" maxLength={80}
      value={rule.text?.[part] ?? ''} onChange={event => change({ ...rule, text: { ...rule.text, [part]: event.target.value } })} />}
  </div>;
}

function SeparatorField({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  const current = separatorOptions.find(option => option.value === value) ?? separatorOptions[1];
  return <div className="export-field">
    <Menu.Root modal={false}>
      <Menu.Trigger className="export-field-trigger" aria-label={'分隔符：' + current.label}>
        <span className="export-field-label">分隔符</span>
        {current.value === ''
          ? <span className="export-field-dash" aria-hidden="true" />
          : <span className="export-field-value">{current.label}</span>}
        <ChevronDown size={12} className="export-chevron" aria-hidden="true" />
      </Menu.Trigger>
      <Menu.Portal><Menu.Content data-toolbar-surface="glass" className="canvas-node-actions export-dropdown export-separator-menu nodrag nopan nowheel" sideOffset={8} collisionPadding={8}>
        <ScrollArea className="canvas-node-actions-scroll-area" viewportClassName="canvas-node-actions-scroll fluid-scroll-fade">
          {separatorOptions.map(option => <Menu.CheckboxItem key={option.value || 'empty'} checked={option.value === value}
            className="canvas-node-action export-option" onSelect={() => onChange(option.value)}>
            <span className="export-option-label">{option.label}</span>
            {option.example && <span className="export-option-example">{option.example}</span>}
            <span className="export-option-check" aria-hidden="true"><Menu.ItemIndicator><Check size={14} /></Menu.ItemIndicator></span>
          </Menu.CheckboxItem>)}
        </ScrollArea>
      </Menu.Content></Menu.Portal>
    </Menu.Root>
  </div>;
}

function ExportToolbar({ rule, change, busy, disabled, download }: {
  rule: ExportNaming; change: (rule: ExportNaming) => void; busy: boolean; disabled: boolean; download: () => void;
}) {
  const [open, setOpen] = useState(false);
  const rename = useRef<HTMLButtonElement>(null);
  return <NodeToolbarTooltipScope><div className="export-controls nodrag nopan nowheel" onKeyDown={event => {
    if (event.key === 'Escape' && open) { event.preventDefault(); setOpen(false); rename.current?.focus(); }
    event.stopPropagation();
  }}>
    {open && <div role="group" aria-label="批量重命名" className="export-settings">
      {nameParts.map((part, index) => <Fragment key={part}>
        {index > 0 && <span className="export-separator" aria-hidden="true" />}
        <NamingField part={part} rule={rule} change={change} />
      </Fragment>)}
      <span className="export-separator" aria-hidden="true" />
      <SeparatorField value={rule.separator} onChange={separator => change({ ...rule, separator })} />
      <span className="export-separator" aria-hidden="true" />
      <NodeToolbarTooltip label="重置命名规则">
        <button type="button" className="export-reset" aria-label="重置命名规则" onClick={() => change(defaultNaming)}>
          <RotateCcw size={15} aria-hidden="true" />
        </button>
      </NodeToolbarTooltip>
    </div>}
    <div role="toolbar" aria-label="导出工具栏" className="export-bar">
      <span className="export-destination"><Monitor size={15} aria-hidden="true" />本地</span>
      <span className="export-separator" aria-hidden="true" />
      <button type="button" ref={rename} className="export-rename-trigger" aria-expanded={open} onClick={() => setOpen(!open)}>
        <PencilLine size={15} aria-hidden="true" />
        <span>重命名</span>
        <ChevronDown size={12} className="export-chevron" aria-hidden="true" />
      </button>
      <span className="export-separator" aria-hidden="true" />
      <button type="button" className="export-download" disabled={busy || disabled} onClick={download}>
        <Download size={15} aria-hidden="true" />
        <span>{busy ? '准备中' : '下载'}</span>
      </button>
    </div>
  </div></NodeToolbarTooltipScope>;
}

export function CanvasExportNode({ id, data, selected, isConnectable }: NodeProps<CanvasExport>) {
  const incoming = routedEdges(useEdges()).filter(edge => edge.target === id)
    .sort((a, b) => imageInputHandles.indexOf(a.targetHandle ?? '') - imageInputHandles.indexOf(b.targetHandle ?? ''));
  const sources = useNodesData<CanvasImage>(incoming.map(edge => edge.source));
  const entries: ExportEntry[] = incoming.flatMap(edge => {
    const source = sources.find(node => node.id === edge.source);
    const asset = source?.type === 'sunburst' && selectedImageResult(source);
    if (!asset || asset.kind !== 'image') return [];
    return [{ file: asset, sourceId: edge.source, sourceLocked: Boolean(source.data.locked), targetHandle: edge.targetHandle ?? '' }];
  });
  const files = entries.map(entry => entry.file);
  const available = imageInputHandles.find(handle => !incoming.some(edge => edge.targetHandle === handle));
  const handles = [...(available ? [available] : []), ...imageInputHandles.filter(handle => incoming.some(edge => edge.targetHandle === handle))];
  const handleKey = handles.join(',');
  const updateInternals = useUpdateNodeInternals();
  useLayoutEffect(() => { updateInternals(id); }, [id, handleKey, updateInternals]);
  const project = useContext(ProjectNameContext);
  const rule = data.naming ?? defaultNaming;
  const timed = nameParts.some(part => rule[part] === 'date' || rule[part] === 'time');
  const [date, setDate] = useState(() => new Date());
  useEffect(() => {
    if (!timed) return;
    setDate(new Date());
    const timer = window.setInterval(() => setDate(new Date()), 1000);
    return () => window.clearInterval(timer);
  }, [timed]);
  const names = exportNames(files, rule, project, date);
  const { show: showNotice, dismiss: dismissNotice } = useCanvasNotifications();
  const [busy, setBusy] = useState(false);
  const noticeKey = `${id}:export`;
  const [toolbarHovered, setToolbarHovered] = useState(false);
  const toolbarHideTimer = useRef<ReturnType<typeof setTimeout>>();
  const hideTools = useStore(state => state.userSelectionActive || state.nodes.filter(n => n.selected).length > 1 || (!selected && state.transform[2] <= .14));
  const { updateNodeData, setEdges, getNode, getViewport, setCenter } = useReactFlow<AppNode>();
  const ports = useMagneticPorts();

  useEffect(() => () => clearTimeout(toolbarHideTimer.current), []);

  function enterToolbarHover() {
    if (!window.matchMedia('(hover: hover) and (pointer: fine)').matches) return;
    clearTimeout(toolbarHideTimer.current);
    setToolbarHovered(true);
  }

  function leaveToolbarHover() {
    clearTimeout(toolbarHideTimer.current);
    toolbarHideTimer.current = setTimeout(() => setToolbarHovered(false), 75);
  }

  function renameEntry(entry: ExportEntry, nextName: string) {
    if (data.locked || entry.sourceLocked) return;
    updateNodeData(entry.sourceId, node => {
      if (node.type !== 'sunburst') return {};
      const current = node.data as CanvasImage['data'];
      const results = current.results?.map(item => item.id === entry.file.id ? { ...item, name: nextName } : item);
      return results ? { results } : {};
    });
  }

  function focusEntry(sourceId: string) {
    const node = getNode(sourceId);
    if (!node) return;
    const width = node.measured?.width ?? node.width ?? 384;
    const height = node.measured?.height ?? node.height ?? 384;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    void setCenter(node.position.x + width / 2, node.position.y + height / 2, {
      zoom: Math.max(getViewport().zoom, 0.8),
      duration: reduced ? 0 : 300,
    });
  }

  function removeEntry(targetHandle: string) {
    if (data.locked) return;
    setEdges(edges => edges.filter(edge => !(edge.target === id && edge.targetHandle === targetHandle)));
  }

  async function download() {
    if (busy || !files.length || data.locked) return;
    setBusy(true); dismissNotice(nodeNoticeId(noticeKey));
    const renamed = files.map((file, index) => ({ ...file, name: names[index] }));
    try {
      if (renamed.length === 1) await downloadAsset(renamed[0]);
      else await downloadAssets(renamed);
    } catch {
      showNotice({
        kind: 'node-notice',
        key: noticeKey,
        title: '导出下载失败',
        description: '下载失败，请重试。',
      });
    }
    finally { setBusy(false); }
  }
  return <section ref={ports.node} className={`image-node canvas-export${selected ? ' is-selected' : ''}${data.locked ? ' is-locked' : ''}`}
    data-toolbar-hovered={toolbarHovered || undefined}
    onPointerEnter={enterToolbarHover}
    onPointerLeave={leaveToolbarHover}>
    {!data.locked && !hideTools && <CanvasNodeToolbarBridge hovered={toolbarHovered} selected={selected}>
      <ExportToolbar rule={rule} busy={busy} disabled={!files.length} change={naming => updateNodeData(id, { naming })} download={download} />
    </CanvasNodeToolbarBridge>}
    <header className="image-node-heading"><h1><Monitor className="export-node-icon" aria-hidden="true" /><ImageNodeTitle title={data.label} editable={selected}
      locked={!!data.locked} onChange={label => updateNodeData(id, { label })} /></h1><span className="image-node-model"><span title={`${files.length} 项`}>{files.length} 项</span></span></header>
    <div className="image-node-card">
      {entries.length ? <ScrollArea className="export-list nowheel" viewportClassName="export-list-viewport fluid-scroll-fade">
        <ul>{entries.map((entry, index) => <ExportListItem key={entry.targetHandle + ':' + entry.file.id} entry={entry} exportName={names[index]}
          locked={!!data.locked}
          onRename={nextName => renameEntry(entry, nextName)}
          onFocus={() => focusEntry(entry.sourceId)}
          onRemove={() => removeEntry(entry.targetHandle)} />)}</ul>
      </ScrollArea> : <div className="export-empty">
        <div className="export-empty-tip"><Info size={14} aria-hidden="true" /><span>连接后可批量重命名并打包导出</span></div>
        <div className="export-empty-body">
          <div className="export-empty-icon" aria-hidden="true"><Upload size={20} /></div>
          <p className="export-empty-label">{incoming.length ? '等待上游图片' : '连接图片节点以导出'}</p>
        </div>
        <div className="export-empty-actions">
          <footer className="export-empty-destination"><Monitor size={16} aria-hidden="true" /><span>本地</span></footer>
          <p className="export-empty-hint">单张保存原图，多张打包为 ZIP。</p>
        </div>
      </div>}
    </div>
    <div className="image-node-ports"><div className="image-node-inputs"><button type="button" ref={ports.input} className="image-node-input"
      data-connection-port="image" data-connected={!!incoming.length} aria-label="导出文件输入" disabled={!isConnectable || data.locked}>
      <span className="image-node-port-label"><File size={12} aria-hidden="true" />File</span><InputPortRing />
      {handles.map(handle => <Handle key={handle} type="target" position={Position.Left} id={handle}
        isConnectable={isConnectable && !data.locked && handle === available} style={{ pointerEvents: handle === available ? undefined : 'none' }} />)}
    </button></div></div>
  </section>;
}
