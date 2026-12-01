import * as Menu from '@radix-ui/react-dropdown-menu';
import { Handle, Position, useEdges, useNodesData, useReactFlow, useUpdateNodeInternals, type NodeProps } from '@xyflow/react';
import { AlignLeft, AudioLines, ArrowDownToLine, ArrowRight, ArrowUpToLine, File, Film, Image as ImageIcon, Info, MoreHorizontal, Trash2, Upload } from 'lucide-react';
import { useContext, useLayoutEffect, useRef, useState, type MouseEvent } from 'react';
import { BatchCollectionIcon } from '../components/BatchIcon';
import { CanvasNodeMenuContext } from '../components/CanvasNodeMenuContext';
import { ImageNodeTitle } from '../components/image-prompt-node/ImageNodeTitle';
import { InputPortRing } from '../components/image-prompt-node/InputPortRing';
import { OutputPortIcon } from '../components/image-prompt-node/OutputPortIcon';
import { useMagneticPorts } from '../components/image-prompt-node/useMagneticPorts';
import { ScrollArea } from '../components/ui/scroll-area';
import { batchEntries, batchKind, batchLabels, batchSlots, reorderBatchIds, uploadKind, type BatchKind } from './batch';
import { discardBatchUploads, readBatchFiles } from './batchUploads';
import { connectionChoices, type PendingConnection } from './connectionRecommendations';
import { isCanvasBatch, type AppNode, type BatchUpload, type CanvasBatch, type CanvasAudio, type CanvasImage, type CanvasText, type CanvasVideo } from './types';
import './CanvasExportNode.css';
import './CanvasBatchNode.css';

const footerCopy: Record<BatchKind, string> = {
  result: '连接更多节点或上传图片',
  text: '连接更多节点或上传 CSV',
  video: '连接更多节点或上传视频',
  audio: '连接更多节点或上传音频',
};

const uploadAriaLabel: Record<BatchKind, string> = {
  result: '上传图片',
  text: '上传 CSV 文件',
  video: '上传视频',
  audio: '上传音频',
};

function KindIcon({ kind, size = 14 }: { kind: BatchKind; size?: number }) {
  if (kind === 'audio') return <AudioLines className="export-node-icon" size={size} aria-hidden="true" />;
  if (kind === 'result') return <ImageIcon className="export-node-icon" size={size} aria-hidden="true" />;
  if (kind === 'video') return <Film className="export-node-icon" size={size} aria-hidden="true" />;
  return <AlignLeft className="export-node-icon" size={size} aria-hidden="true" />;
}

function BatchListItem({ item, label, kind, locked, isFirst, isLast, onMoveTop, onMoveBottom, onRemove }: {
  item: BatchUpload | undefined;
  label: string;
  kind: BatchKind | undefined;
  locked: boolean;
  isFirst: boolean;
  isLast: boolean;
  onMoveTop: () => void;
  onMoveBottom: () => void;
  onRemove: () => void;
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const asset = item && 'asset' in item ? item.asset : undefined;
  const textValue = item && 'text' in item ? item.text : undefined;
  const title = textValue ?? label;
  const waiting = !item;

  return <li className="batch-list-item" data-menu-open={menuOpen ? 'true' : undefined}>
    {asset?.kind === 'image'
      ? <img className="batch-item-thumb" src={asset.url} alt="" draggable={false} />
      : asset?.kind === 'video'
        ? <video className="batch-item-thumb" src={asset.url} muted playsInline preload="metadata" />
        : <span className="batch-item-icon" aria-hidden="true">
            <KindIcon kind={kind ?? 'text'} size={16} />
          </span>}
    <div className="batch-item-meta">
      <span className={waiting ? 'is-waiting' : undefined} title={title}>{title}</span>
      {waiting && <small>等待上游输出</small>}
    </div>
    <Menu.Root modal={false} open={menuOpen} onOpenChange={setMenuOpen}>
      <Menu.Trigger asChild>
        <button type="button" className="export-item-more nodrag nopan nowheel" aria-label={`更多操作：${title}`}
          disabled={locked} onKeyDown={event => event.stopPropagation()}>
          <MoreHorizontal size={16} aria-hidden="true" />
        </button>
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Content align="end" side="bottom" sideOffset={6} collisionPadding={8}
          className="canvas-node-actions export-item-menu nodrag nopan nowheel"
          onKeyDown={event => event.stopPropagation()}>
          <Menu.Item className="canvas-node-action export-item-menu-row" disabled={locked || isFirst} onSelect={onMoveTop}>
            <span className="canvas-node-action-icon" aria-hidden="true"><ArrowUpToLine size={14} /></span>
            <span>移至顶部</span>
          </Menu.Item>
          <Menu.Item className="canvas-node-action export-item-menu-row" disabled={locked || isLast} onSelect={onMoveBottom}>
            <span className="canvas-node-action-icon" aria-hidden="true"><ArrowDownToLine size={14} /></span>
            <span>移至底部</span>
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

export function CanvasBatchNode({ id, data, selected, isConnectable }: NodeProps<CanvasBatch>) {
  const { getNode, getInternalNode, getNodes, getEdges, updateNodeData, setEdges } = useReactFlow<AppNode>();
  const openNodeMenu = useContext(CanvasNodeMenuContext);
  const edges = useEdges();
  const incoming = edges.filter(e => e.target === id);
  const sources = useNodesData<CanvasImage | CanvasText | CanvasVideo | CanvasAudio>(incoming.map(e => e.source));
  const entries = batchEntries({ id, data }, sources, edges);
  const kind = batchKind({ id, data }, edges);
  const occupied = new Set(incoming.map(e => e.targetHandle));
  const free = entries.length < batchSlots.length ? batchSlots.find(slot => !occupied.has(slot)) : undefined;
  const handles = [...(free ? [free] : []), ...batchSlots.filter(slot => occupied.has(slot))];
  const key = handles.join(',');
  const updateInternals = useUpdateNodeInternals();
  useLayoutEffect(() => { updateInternals(id); }, [id, key, updateInternals]);
  const connectable = isConnectable && !data.locked;
  const ports = useMagneticPorts();
  const picker = useRef<HTMLInputElement>(null);
  const loading = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function upload(files: File[]) {
    if (!files.length || data.locked || loading.current) return;
    const element = picker.current;
    loading.current = true; setBusy(true); setError('');
    try {
      const items = await readBatchFiles(files, kind, entries.length);
      const node = getNode(id);
      const live = getEdges();
      const batchNode = isCanvasBatch(node) ? node : undefined;
      const required = batchNode && batchKind(batchNode, live);
      if (!batchNode || batchNode.data.locked || picker.current !== element || element?.closest('[inert]')
        || required && required !== uploadKind(items[0])
        || live.filter(e => e.target === id).length + (batchNode.data.uploads?.length ?? 0) + items.length > batchSlots.length) {
        discardBatchUploads(items);
        throw new Error('批次已变化，请重新添加文件。');
      }
      updateNodeData(id, { uploads: [...(batchNode.data.uploads ?? []), ...items] });
    } catch (cause) { setError(cause instanceof Error ? cause.message : '读取文件失败。'); }
    finally { loading.current = false; setBusy(false); }
  }

  function openOutputMenu(event: MouseEvent<HTMLButtonElement>) {
    event.stopPropagation();
    if (data.locked || !openNodeMenu) return;
    const internal = getInternalNode(id);
    const width = internal?.measured.width ?? 384;
    const height = internal?.measured.height ?? 384;
    const origin = internal?.internals.positionAbsolute ?? { x: 0, y: 0 };
    const rect = event.currentTarget.getBoundingClientRect();
    const pending: PendingConnection = {
      nodeId: id,
      handleId: 'batch',
      direction: 'source',
      screen: { x: rect.right + 12, y: rect.top },
      position: { x: origin.x + width + 120, y: origin.y + height / 2 },
    };
    if (connectionChoices(pending, getNodes(), getEdges()).length) openNodeMenu(pending);
  }

  const uploadDisabled = busy || data.locked || entries.length >= batchSlots.length;
  const uploadPrompt = kind ? uploadAriaLabel[kind] : '上传文件';

  return <section ref={ports.node} className={`image-node canvas-export canvas-batch${selected ? ' is-selected' : ''}${data.locked ? ' is-locked' : ''}`}
    onDragOver={e => { if (e.dataTransfer.types.includes('Files')) { e.preventDefault(); e.stopPropagation(); } }}
    onDrop={e => { if (e.dataTransfer.files.length) { e.preventDefault(); e.stopPropagation(); void upload(Array.from(e.dataTransfer.files)); } }}>
    <header className="image-node-heading">
      <h1>
        {kind && <KindIcon kind={kind} />}
        <BatchCollectionIcon size={16} className="export-node-icon" />
        <ImageNodeTitle title={data.label} editable={selected} locked={!!data.locked} onChange={label => updateNodeData(id, { label })} />
      </h1>
      {entries.length > 0 && <span className="image-node-model">{entries.length} 项</span>}
    </header>
    <div className="image-node-card">
      <div className="batch-contents">
        {entries.length > 0 ? <>
          <ScrollArea className="batch-list nowheel" viewportClassName="batch-list-viewport fluid-scroll-fade">
            <ul>{entries.map(({ id: itemId, item, label, edge }, index) => (
              <BatchListItem
                key={itemId}
                item={item}
                label={label}
                kind={kind}
                locked={!!data.locked}
                isFirst={index === 0}
                isLast={index === entries.length - 1}
                onMoveTop={() => updateNodeData(id, { order: reorderBatchIds(entries.map(entry => entry.id), itemId, 'top') })}
                onMoveBottom={() => updateNodeData(id, { order: reorderBatchIds(entries.map(entry => entry.id), itemId, 'bottom') })}
                onRemove={() => {
                  const nextOrder = data.order?.filter(entryId => entryId !== itemId);
                  if (edge) {
                    setEdges(current => current.filter(e => e.id !== edge));
                    if (data.order) updateNodeData(id, { order: nextOrder?.length ? nextOrder : undefined });
                  } else {
                    updateNodeData(id, current => {
                      if (!isCanvasBatch(current)) return {};
                      const uploads = current.data.uploads?.filter(i => i.id !== itemId);
                      const order = current.data.order?.filter(entryId => entryId !== itemId);
                      return { uploads, order: order?.length ? order : undefined };
                    });
                  }
                }}
              />
            ))}</ul>
          </ScrollArea>
          {error && <div className="batch-error" role="alert">{error}</div>}
          <footer className="batch-footer">
            <button type="button" className="batch-footer-upload nodrag nopan" aria-label={uploadPrompt} title={uploadPrompt}
              disabled={uploadDisabled} onClick={() => picker.current?.click()}>
              <Upload size={16} aria-hidden="true" />
            </button>
            <span className="batch-footer-copy">{busy ? '正在读取文件…' : kind ? footerCopy[kind] : '连接更多节点或上传文件'}</span>
            <button type="button" className="batch-footer-send nodrag nopan" aria-label="创建下游节点" title="创建下游节点"
              disabled={data.locked} onClick={openOutputMenu}>
              <ArrowRight size={16} aria-hidden="true" />
            </button>
          </footer>
        </> : <div className="batch-empty">
          <div className="batch-empty-tip">
            <Info size={14} aria-hidden="true" />
            <span>批量聚合同类素材并逐项运行下游</span>
          </div>
          <div className="batch-empty-body">
            <div className="batch-empty-icon" aria-hidden="true"><BatchCollectionIcon /></div>
            <p className="batch-empty-label">连接节点或上传文件以批量运行</p>
          </div>
          {error && <div className="batch-error" role="alert">{error}</div>}
          <div className="batch-empty-actions">
            <button type="button" className="batch-empty-upload nodrag nopan" disabled={uploadDisabled}
              onClick={() => picker.current?.click()}>
              <Upload size={16} aria-hidden="true" />
              <span>{busy ? '正在读取…' : '上传'}</span>
            </button>
            <p className="batch-empty-hint">支持上传图片、视频、音频或 CSV 文件。</p>
          </div>
        </div>}
        <input ref={picker} type="file" multiple hidden aria-label="添加批量素材"
          accept={kind === 'text' ? '.csv' : kind === 'audio' ? '.mp3,.m4a,.wav' : kind === 'video' ? '.mp4' : kind === 'result' ? 'image/*' : 'image/*,.mp4,.mp3,.m4a,.wav,.csv'}
          onChange={e => { const files = Array.from(e.currentTarget.files ?? []); e.currentTarget.value = ''; void upload(files); }} />
      </div>
    </div>
    <div className="image-node-ports">
      <div className="image-node-inputs">
        <button ref={ports.input} type="button" className="image-node-input"
          aria-label="Batch 输入" data-connection-port="image" data-connected={!!incoming.length} disabled={!connectable}>
          <span className="image-node-port-label"><File size={12} aria-hidden="true" />{kind ? batchLabels[kind] : '素材'}</span>
          <InputPortRing />
          {handles.map(slot => <Handle key={slot} id={slot} type="target" position={Position.Left} isConnectable={connectable && slot === free}
            style={{ pointerEvents: slot === free ? undefined : 'none' }} />)}
        </button>
      </div>
      <button ref={ports.output} type="button" className="image-node-output" data-connection-port="output" aria-label="Batch 输出" disabled={!connectable}>
        <span className="image-node-output-visual"><OutputPortIcon /></span>
        <Handle id="batch" type="source" position={Position.Right} isConnectable={connectable} />
      </button>
    </div>
  </section>;
}
