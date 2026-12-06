import { isImageActionType } from '../../nodes/types';
import { ClipboardPaste, PaintBucket, Palette, Droplet, Download, Merge, Upload } from 'lucide-react';
import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import { BatchCollectionIcon } from '../BatchIcon';
import { addNodeEntries, type AddNodeType } from './addNodeEntries';
import { ScrollArea } from '../ui/scroll-area';
import './add-node-menu.css';

export interface AddNodeRequest { type: AddNodeType; quantity: number }
export interface AddNodeMenuProps {
  /** Viewport coordinates, unaffected by canvas zoom. Mount only while open. */
  position: { x: number; y: number };
  onSelect: (request: AddNodeRequest) => void;
  canvasActions?: {
    import: () => void;
    paste?: {
      run: () => void;
      fromData: (clipboard: DataTransfer) => boolean;
    };
  };
  onClose: (restoreFocus: boolean) => void;
  /** Excludes the opener from outside-click dismissal. The host restores its focus. */
  allowQuantity?: boolean;
  allowedTypes?: readonly AddNodeType[];
  triggerRef?: RefObject<HTMLElement>;
}

const icons = {
  text: new URL('../image-prompt-node/assets/text.svg', import.meta.url).href,
  image: new URL('./assets/image.svg', import.meta.url).href,
  video: new URL('./assets/video.svg', import.meta.url).href,
  audio: new URL('./assets/audio.svg', import.meta.url).href,
  search: new URL('./assets/search.svg', import.meta.url).href,
  close: new URL('./assets/close.svg', import.meta.url).href,
  minus: new URL('./assets/minus.svg', import.meta.url).href,
  plus: new URL('./assets/plus.svg', import.meta.url).href,
};

function Icon({ name }: { name: keyof typeof icons | 'import' | 'export' | 'router' | 'batch' | 'blur' | 'color-grade' | 'color-tint' }) {
  if (name === 'color-tint') return <PaintBucket size={14} aria-hidden="true" />;
  if (name === 'color-grade') return <Palette size={14} aria-hidden="true" />;
  if (name === 'blur') return <Droplet size={14} aria-hidden="true" />;
  if (name === 'batch') return <BatchCollectionIcon size={14} />;
  if (name === 'import') return <Download size={14} aria-hidden="true" />;
  if (name === 'export') return <Upload size={14} aria-hidden="true" />;
  if (name === 'router') return <Merge size={14} aria-hidden="true" />;
  return <span aria-hidden="true" className={`flora-add-node-icon flora-add-node-icon-${name}`} style={{ maskImage: `url("${icons[name]}")` }} />;
}

const canvasEntries = [
  { type: 'import', label: '导入', description: '从电脑添加图片或 MP4 视频' },
  { type: 'paste', label: '粘贴', description: '支持从外部粘贴图片' },
] as const;

function normalizeQuantity(value: string) { return Math.max(1, Math.min(20, Math.trunc(Number(value)) || 1)); }

export function AddNodeMenu({ position, onSelect, onClose, triggerRef, allowQuantity = true, allowedTypes, canvasActions }: AddNodeMenuProps) {
  const panel = useRef<HTMLDivElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState('');
  const [counts, setCounts] = useState<Partial<Record<AddNodeType, string>>>({});
  const [viewport, setViewport] = useState({ width: window.innerWidth, height: window.innerHeight });
  const rows = addNodeEntries
    .filter(entry => !allowedTypes || allowedTypes.includes(entry.type)).map(entry => ({ ...entry, quantity: allowQuantity }));
  const term = query.trim().toLowerCase();
  const actions = canvasEntries.filter(entry => canvasActions?.[entry.type]
    && (entry.type + entry.label + entry.description).toLowerCase().includes(term));
  const filtered = rows.filter(entry => `${entry.type} ${entry.label} ${entry.description}`.toLowerCase().includes(term));
  const exportInActions = Boolean(canvasActions);
  const isUtilityNode = (type: AddNodeType) => isImageActionType(type) || type === 'batch' || type === 'router';
  const topNodes = filtered.filter(entry => !isUtilityNode(entry.type) && (!exportInActions || entry.type !== 'export'));
  const utilityNodes = filtered.filter(entry => isUtilityNode(entry.type));
  const exportEntry = exportInActions ? filtered.find(entry => entry.type === 'export') : undefined;
  const importAction = actions.find(entry => entry.type === 'import');
  const pasteAction = actions.find(entry => entry.type === 'paste');
  const hasActionGroup = Boolean(importAction || exportEntry || pasteAction);
  const hasUtilityGroup = utilityNodes.length > 0;
  const width = Math.min(352, Math.max(0, viewport.width - 16));
  const nodeHeight = topNodes.length ? 8 + topNodes.length * 48 : 0;
  const actionHeight = hasActionGroup
    ? 8 + (importAction ? 48 : 0) + (exportEntry ? 48 : 0) + (pasteAction ? 48 : 0)
    : 0;
  const utilityHeight = hasUtilityGroup ? 8 + utilityNodes.length * 48 : 0;
  const actionDivider = topNodes.length > 0 && hasActionGroup;
  const utilityDivider = (topNodes.length > 0 || hasActionGroup) && hasUtilityGroup;
  const height = nodeHeight || actionHeight || utilityHeight
    ? 46 + nodeHeight + actionHeight + utilityHeight + Number(actionDivider) + Number(utilityDivider)
    : 110;
  const apple = /Mac|iPhone|iPad/.test(navigator.platform);
  const left = Math.max(8, Math.min(position.x, viewport.width - width - 8));
  const top = Math.max(8, Math.min(position.y, viewport.height - Math.min(height, viewport.height - 16) - 8));

  useLayoutEffect(() => { search.current?.focus({ preventScroll: true }); }, []);
  useEffect(() => {
    function resize() {
      setViewport({ width: window.innerWidth, height: window.innerHeight });
    }
    function outside(event: Event) {
      if (event.target instanceof Node && !panel.current?.contains(event.target)
        && !triggerRef?.current?.contains(event.target)) onClose(false);
    }
    window.addEventListener('resize', resize);
    document.addEventListener('pointerdown', outside);
    document.addEventListener('focusin', outside);
    return () => {
      window.removeEventListener('resize', resize);
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('focusin', outside);
    };
  }, [onClose, triggerRef]);

  function select(entry: typeof rows[number]) {
    onSelect({ type: entry.type, quantity: normalizeQuantity(counts[entry.type] ?? '1') });
    onClose(true);
  }
  function selectAction(action: typeof canvasEntries[number]['type']) {
    const run = action === 'paste' ? canvasActions?.paste?.run : canvasActions?.import;
    if (!run) return;
    onClose(true);
    run();
  }
  function changeQuantity(type: AddNodeType, value: number) {
    setCounts(current => ({ ...current, [type]: String(Math.max(1, Math.min(20, value))) }));
  }
  function changeQuery(value: string) {
    setQuery(value);
  }
  function renderNodeRow(entry: typeof rows[number]) {
    const quantity = normalizeQuantity(counts[entry.type] ?? '1');
    return <div className="flora-add-node-row" data-type={entry.type} key={entry.type}
      onMouseEnter={event => {
        const focusedRow = document.activeElement?.closest('.flora-add-node-row');
        if (focusedRow && focusedRow !== event.currentTarget) event.currentTarget.querySelector<HTMLButtonElement>('.flora-add-node-item')?.focus({ preventScroll: true });
      }}
      onClick={event => {
        if (event.target instanceof Element && !event.target.closest('button, .flora-add-node-quantity')) select(entry);
      }}>
      <button type="button" role="menuitem" className="flora-add-node-item" aria-label={`${entry.label} ${entry.description}`}
        aria-keyshortcuts={entry.key} onClick={() => select(entry)}>
        <span className="flora-add-node-badge"><Icon name={entry.type} /></span>
        <span className="flora-add-node-copy"><span className="flora-add-node-title">{entry.label}</span><span className="flora-add-node-description" title={entry.description}>{entry.description}</span></span>
      </button>
      {entry.key && <kbd className={`flora-add-node-shortcut${entry.quantity ? ' flora-add-node-replaceable' : ''}`}>{entry.key}</kbd>}
      {entry.quantity && <div className="flora-add-node-quantity" role="group" aria-label={`${entry.label}节点数量`}>
        <button type="button" aria-label={`减少${entry.label}节点数量`} disabled={quantity === 1} onClick={() => changeQuantity(entry.type, quantity - 1)}><Icon name="minus" /></button>
        <input role="spinbutton" inputMode="numeric" aria-label={`${entry.label}节点数量`} aria-valuemin={1} aria-valuemax={20} aria-valuenow={quantity} value={counts[entry.type] ?? '1'}
          onChange={event => { if (/^\d{0,3}$/.test(event.target.value)) setCounts(current => ({ ...current, [entry.type]: event.target.value })); }}
          onBlur={() => changeQuantity(entry.type, quantity)}
          onKeyDown={event => {
            if (['ArrowUp', 'ArrowDown', 'Home', 'End'].includes(event.key)) { event.preventDefault(); changeQuantity(entry.type, event.key === 'Home' ? 1 : event.key === 'End' ? 20 : quantity + (event.key === 'ArrowUp' ? 1 : -1)); }
            if (event.key === 'ArrowLeft') { event.preventDefault(); event.currentTarget.closest('.flora-add-node-row')?.querySelector<HTMLButtonElement>('.flora-add-node-item')?.focus(); }
            if (event.key === 'Enter') { event.preventDefault(); select(entry); }
          }} />
        <button type="button" aria-label={`增加${entry.label}节点数量`} disabled={quantity === 20} onClick={() => changeQuantity(entry.type, quantity + 1)}><Icon name="plus" /></button>
      </div>}
    </div>;
  }
  function renderActionRow(entry: typeof canvasEntries[number]) {
    const paste = entry.type === 'paste';
    return <button type="button" role="menuitem" key={entry.type} className="flora-add-node-item flora-add-node-action"
      aria-keyshortcuts={paste ? (apple ? 'Meta+V' : 'Control+V') : 'U'} onClick={() => selectAction(entry.type)}>
      <span className="flora-add-node-badge">{paste ? <ClipboardPaste size={12} aria-hidden="true" /> : <Icon name="import" />}</span>
      <span className="flora-add-node-copy"><span className="flora-add-node-title">{entry.label}</span>
        {entry.description && <span className="flora-add-node-description">{entry.description}</span>}
      </span>
      <kbd className="flora-add-node-shortcut">{paste ? (apple ? '⌘V' : 'Ctrl+V') : 'U'}</kbd>
    </button>;
  }

  return createPortal(<div ref={panel} id="canvas-node-menu" role="dialog" aria-label="添加节点" lang="zh-CN" className="flora-add-node-menu nodrag nopan nowheel"
    style={{ left, top, width, maxHeight: Math.max(0, viewport.height - top - 8) }}
    onPointerDown={event => event.stopPropagation()} onContextMenu={event => { event.preventDefault(); event.stopPropagation(); }} onWheel={event => event.stopPropagation()}
    onPaste={event => {
      if (event.target instanceof HTMLInputElement && event.target !== search.current) return;
      if (canvasActions?.paste?.fromData(event.clipboardData)) {
        event.preventDefault();
        event.stopPropagation();
        onClose(true);
      }
    }}
    onKeyDown={event => {
      event.stopPropagation();
      if (event.nativeEvent.isComposing) return;
      if (event.key === 'Escape') { event.preventDefault(); onClose(true); return; }
      const input = event.target instanceof HTMLInputElement ? event.target : null;
      if (input?.getAttribute('role') === 'spinbutton') return;
      if (!input && canvasActions?.paste && (event.metaKey || event.ctrlKey) && !event.shiftKey && !event.altKey && event.key.toLowerCase() === 'v') {
        event.preventDefault(); selectAction('paste'); return;
      }
      if (!event.metaKey && !event.ctrlKey && !event.altKey) {
        if ((!input || input === search.current && !query) && event.key.toLowerCase() === 'u' && actions.some(entry => entry.type === 'import')) {
          event.preventDefault(); selectAction('import'); return;
        }
        const shortcut = !input && filtered.find(entry => entry.key.toLowerCase() === event.key.toLowerCase());
        if (shortcut) { event.preventDefault(); select(shortcut); return; }
      }
      if (event.key === 'ArrowRight' && event.target instanceof HTMLElement && event.target.matches('.flora-add-node-item')) {
        const quantity = event.target.closest('.flora-add-node-row')?.querySelector<HTMLInputElement>('[role=spinbutton]');
        if (quantity) { event.preventDefault(); quantity.focus(); quantity.select(); }
        return;
      }
      if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key) || (input && ['Home', 'End'].includes(event.key))) return;
      const items = [...(panel.current?.querySelectorAll<HTMLButtonElement>('.flora-add-node-item') ?? [])];
      if (!items.length) return;
      event.preventDefault();
      const current = items.indexOf(document.activeElement as HTMLButtonElement);
      const next = event.key === 'Home' ? 0 : event.key === 'End' ? items.length - 1 : current < 0 ? (event.key === 'ArrowUp' ? items.length - 1 : 0) : (current + (event.key === 'ArrowUp' ? -1 : 1) + items.length) % items.length;
      items[next].focus({ preventScroll: true });
      items[next].scrollIntoView({ block: 'nearest' });
    }}>
    <div className="flora-add-node-search">
      <Icon name="search" />
      <input ref={search} aria-label="搜索节点、操作和工具" placeholder="添加节点、操作和工具" value={query} onChange={event => changeQuery(event.target.value)}
        onKeyDown={event => {
          if (event.key !== 'Enter' || event.nativeEvent.isComposing) return;
          event.preventDefault();
          if (topNodes[0]) select(topNodes[0]);
          else if (importAction) selectAction(importAction.type);
          else if (exportEntry) select(exportEntry);
          else if (pasteAction) selectAction(pasteAction.type);
          else if (utilityNodes[0]) select(utilityNodes[0]);
        }} />
      <button type="button" aria-label="清空搜索" className="flora-add-node-clear" style={{ visibility: query ? 'visible' : 'hidden' }} onClick={() => { changeQuery(''); search.current?.focus(); }}><Icon name="close" /></button>
    </div>
    <ScrollArea className="flora-add-node-list-area" viewportClassName="flora-add-node-list fluid-scroll-fade" viewportProps={{ role: 'menu', 'aria-label': '节点和操作' }}>
      {topNodes.length > 0 && <div role="group" className="flora-add-node-group">
        {topNodes.map(renderNodeRow)}
      </div>}
      {actionDivider && <div role="separator" className="flora-add-node-divider" />}
      {hasActionGroup && <div role="group" aria-label="画布操作" className="flora-add-node-group">
        {importAction && renderActionRow(importAction)}
        {exportEntry && renderNodeRow(exportEntry)}
        {pasteAction && renderActionRow(pasteAction)}
      </div>}
      {utilityDivider && <div role="separator" className="flora-add-node-divider" />}
      {hasUtilityGroup && <div role="group" aria-label="流程工具" className="flora-add-node-group">
        {utilityNodes.map(renderNodeRow)}
      </div>}
      {!topNodes.length && !hasActionGroup && !hasUtilityGroup && <div className="flora-add-node-empty" role="status">{allowedTypes?.length === 0 ? '没有能同时接入所有所选节点的类型' : canvasActions ? '未找到匹配的节点或操作' : '未找到匹配的节点'}</div>}
    </ScrollArea>
  </div>, document.body);
}
