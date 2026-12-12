import { isActionType, isTextActionType } from '../../nodes/types';
import { Joystick, Combine, Scissors, AlignLeft, Layers, ChevronLeft, Image, Search, ClipboardPaste, Blend, Palette, Droplet, Download, Upload } from 'lucide-react';
import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import { ToolIcon, ToolTile, type Tool } from './ToolTile';
import { addNodeEntries, type AddNodeType } from './addNodeEntries';
import { ScrollArea } from '../ui/scroll-area';
import { TechniqueList, type TechniqueMenu } from './TechniqueList';
import './add-node-menu.css';

export interface AddNodeRequest { type: AddNodeType; quantity: number }
export interface AddNodeMenuProps {
  /** Viewport coordinates, unaffected by canvas zoom. Mount only while open. */
  position: { x: number; y: number };
  onSelect: (request: AddNodeRequest) => void;
  techniques?: TechniqueMenu;
  canvasActions?: {
    import: () => void;
    paste?: {
      run: () => void;
      fromData: (clipboard: DataTransfer) => boolean;
    };
  };
  onClose: (restoreFocus: boolean) => void;
  allowQuantity?: boolean;
  allowedTypes?: readonly AddNodeType[];
  /** Excludes the opener from outside-click dismissal. The host restores its focus. */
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

function Icon({ name }: { name: keyof typeof icons | 'import' | AddNodeType }) {
  if (name === 'concat-text') return <Combine size={14} aria-hidden="true" />;
  if (name === 'split-text') return <Scissors size={14} aria-hidden="true" />;
  if (name === 'overlay-image') return <Layers size={14} aria-hidden="true" />;
  if (name === 'image-filter' || name === 'shader-effect') return <Blend size={14} aria-hidden="true" />;
  if (name === 'color-tint' || name === 'color-grade') return <Palette size={14} aria-hidden="true" />;
  if (name === 'blur') return <Droplet size={14} aria-hidden="true" />;
  if (name === 'batch' || name === 'router') return <ToolIcon tool={name} size={14} />;
  if (name === 'import') return <Download size={14} aria-hidden="true" />;
  if (name === 'export') return <Upload size={14} aria-hidden="true" />;
  return <span aria-hidden="true" className={`flora-add-node-icon flora-add-node-icon-${name}`} style={{ maskImage: `url("${icons[name]}")` }} />;
}

const canvasEntries = [
  { type: 'import', label: '导入', description: '从电脑添加图片或 MP4 视频' },
  { type: 'paste', label: '粘贴', description: '支持从外部粘贴图片' },
] as const;

function normalizeQuantity(value: string) { return Math.max(1, Math.min(20, Math.trunc(Number(value)) || 1)); }

function ActionRoute({ type }: { type: AddNodeType }) {
  if (isTextActionType(type)) return <span className="flora-action-route" role="img" aria-label="文本转文本">
    <AlignLeft size={10} aria-hidden="true" />→<AlignLeft size={10} aria-hidden="true" />
  </span>;
  const dual = type === 'overlay-image';
  return <span className="flora-action-route" role="img" aria-label={dual ? "两张图片合成图片" : "图片转图片"}>
    {dual && <Image size={10} aria-hidden="true" />}
    <Image size={10} aria-hidden="true" />→<Image size={10} aria-hidden="true" />
  </span>;
}

function scrollDescription(row: HTMLElement) {
  const line = row.querySelector<HTMLElement>('.flora-action-description');
  if (!line || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const distance = line.scrollWidth - line.clientWidth;
  if (distance <= 0) return;
  const travel = distance / 42 * 1000;
  const duration = 500 + travel + 5000;
  line.animate([
    { transform: 'translateX(0)', offset: 500 / duration },
    { transform: `translateX(-${distance}px)`, offset: (500 + travel) / duration },
    { transform: `translateX(-${distance}px)` },
  ], { duration, iterations: Infinity });
}

export function AddNodeMenu({ position, onSelect, onClose, triggerRef, allowQuantity = true, allowedTypes, canvasActions, techniques }: AddNodeMenuProps) {
  const panel = useRef<HTMLDivElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState('');
  const [counts, setCounts] = useState<Partial<Record<AddNodeType, string>>>({});
  const [viewport, setViewport] = useState({ width: window.innerWidth, height: window.innerHeight });
  const [page, setPage] = useState<'nodes' | 'actions' | 'techniques'>(techniques?.initial ? 'techniques' : 'nodes');
  const inActions = page === 'actions';
  const inTechniques = page === 'techniques';
  const searchLabel = inTechniques ? '搜索技法' : inActions ? '搜索动作' : '搜索节点、操作和工具';
  const [height, setHeight] = useState(0);
  const quantityTarget = useRef<AddNodeType | null>(null);
  const term = query.trim().toLowerCase();
  const showTechniques = techniques && page === 'nodes' && '技法 technique 可直接运行的创意工作流'.includes(term);
  const actions = canvasEntries.filter(entry => page === 'nodes' && canvasActions?.[entry.type]
    && (entry.type + entry.label + entry.description).toLowerCase().includes(term));
  const filtered = addNodeEntries.filter(entry => {
    if (inTechniques) return false;
    if (allowedTypes && !allowedTypes.includes(entry.type)) return false;
    const effect = isActionType(entry.type);
    if (inActions && !effect) return false;
    const aliases = effect ? `动作 action ${entry.type.replace('-', ' ')} ${entry.type === 'split-text' ? '文本分离 分割文本' : entry.type === 'concat-text' ? '文本拼接 合并文本 join' : 'image'}` : '';
    return `${entry.type} ${entry.label} ${entry.description} ${aliases}`.toLowerCase().includes(term);
  });
  const exportInActions = Boolean(canvasActions);
  const isUtilityNode = (type: AddNodeType) => isActionType(type) || type === 'batch' || type === 'router';
  const topNodes = filtered.filter(entry => !isUtilityNode(entry.type) && (!exportInActions || entry.type !== 'export'));
  const utilityNodes = filtered.filter(entry => isUtilityNode(entry.type));
  const exportEntry = exportInActions ? filtered.find(entry => entry.type === 'export') : undefined;
  const importAction = actions.find(entry => entry.type === 'import');
  const pasteAction = actions.find(entry => entry.type === 'paste');
  const hasActionGroup = Boolean(importAction || exportEntry || pasteAction);
  const showTiles = !inActions && !term;
  const tiles: Tool[] = [];
  if (utilityNodes.some(entry => isActionType(entry.type))) tiles.push('actions');
  if (utilityNodes.some(entry => entry.type === 'batch')) tiles.push('batch');
  if (utilityNodes.some(entry => entry.type === 'router')) tiles.push('router');
  const hasUtilityGroup = tiles.length > 0;
  const width = Math.min(352, Math.max(0, viewport.width - 16));
  const hasTopGroup = topNodes.length > 0 || showTechniques;
  const actionDivider = hasTopGroup && hasActionGroup;
  const utilityDivider = (hasTopGroup || hasActionGroup) && hasUtilityGroup;
  const apple = /Mac|iPhone|iPad/.test(navigator.platform);
  const left = Math.max(8, Math.min(position.x, viewport.width - width - 8));
  const top = Math.max(8, Math.min(position.y, viewport.height - height - 8));

  useLayoutEffect(() => {
    const menu = panel.current!;
    const measure = () => setHeight(menu.offsetHeight);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(menu);
    return () => observer.disconnect();
  }, []);
  useLayoutEffect(() => { search.current?.focus({ preventScroll: true }); }, [page]);
  useLayoutEffect(() => {
    const type = quantityTarget.current;
    if (!type) return;
    quantityTarget.current = null;
    const row = panel.current?.querySelector<HTMLElement>(`[data-type="${type}"]`);
    row?.querySelector<HTMLButtonElement>('.flora-add-node-item')?.focus();
    const input = row?.querySelector<HTMLInputElement>('[role=spinbutton]');
    input?.focus();
    input?.select();
  }, [query, page]);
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

  function select(type: AddNodeType) {
    onSelect({ type, quantity: normalizeQuantity(counts[type] ?? '1') });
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
    panel.current?.querySelector('.flora-add-node-list')?.scrollTo(0, 0);
  }
  function switchPage(next: typeof page) {
    changeQuery('');
    setPage(next);
  }
  // Reuse the full search row for quantity editing without crowding the compact tools.
  function editQuantity(type: AddNodeType) {
    quantityTarget.current = type;
    changeQuery(type);
  }
  function renderNodeRow(entry: typeof addNodeEntries[number]) {
    const quantity = normalizeQuantity(counts[entry.type] ?? '1');
    const effect = isActionType(entry.type);
    const compact = effect && inActions && !term;
    return <div data-type={entry.type} key={entry.type} className={`flora-add-node-row${effect ? ' flora-effect-row' : ''}${compact ? ' flora-effect-compact' : ''}`}
      onContextMenu={() => { if (compact && allowQuantity) editQuantity(entry.type); }}
      onMouseLeave={event => event.currentTarget.querySelector('.flora-action-description')?.getAnimations().forEach(animation => animation.cancel())}
      onMouseEnter={event => {
        if (effect) scrollDescription(event.currentTarget);
        const focusedRow = document.activeElement?.closest('.flora-add-node-row');
        if (focusedRow && focusedRow !== event.currentTarget) event.currentTarget.querySelector<HTMLButtonElement>('.flora-add-node-item')?.focus({ preventScroll: true });
      }}
      onClick={event => {
        if (event.target instanceof Element && !event.target.closest('button, .flora-add-node-quantity')) select(entry.type);
      }}>
      <button type="button" role="menuitem" className="flora-add-node-item" aria-label={`${entry.label} ${entry.description}`}
        aria-description={compact && allowQuantity ? '右键或按方向右键设置创建数量' : undefined}
        aria-keyshortcuts={entry.key || undefined} onClick={() => select(entry.type)}>
        <span className="flora-add-node-badge"><Icon name={entry.type} /></span>
        <span className="flora-add-node-copy">
          <span className="flora-add-node-title">{entry.label}{effect && <ActionRoute type={entry.type} />}{compact && quantity > 1 && ` ×${quantity}`}</span>
          <span className="flora-add-node-description" title={effect ? undefined : entry.description}>
            {effect ? <span className="flora-action-description">{entry.description}</span> : entry.description}
          </span>
        </span>
      </button>
      {entry.key && <kbd className={`flora-add-node-shortcut${allowQuantity ? ' flora-add-node-replaceable' : ''}`}>{entry.key}</kbd>}
      {allowQuantity && !compact && <div className="flora-add-node-quantity" role="group" aria-label={`${entry.label}节点数量`}>
        <button type="button" aria-label={`减少${entry.label}节点数量`} disabled={quantity === 1} onClick={() => changeQuantity(entry.type, quantity - 1)}><Icon name="minus" /></button>
        <input role="spinbutton" inputMode="numeric" aria-label={`${entry.label}节点数量`} aria-valuemin={1} aria-valuemax={20} aria-valuenow={quantity} value={counts[entry.type] ?? '1'}
          onChange={event => { if (/^\d{0,3}$/.test(event.target.value)) setCounts(current => ({ ...current, [entry.type]: event.target.value })); }}
          onBlur={() => changeQuantity(entry.type, quantity)}
          onKeyDown={event => {
            if (['ArrowUp', 'ArrowDown', 'Home', 'End'].includes(event.key)) { event.preventDefault(); changeQuantity(entry.type, event.key === 'Home' ? 1 : event.key === 'End' ? 20 : quantity + (event.key === 'ArrowUp' ? 1 : -1)); }
            if (event.key === 'ArrowLeft') { event.preventDefault(); event.currentTarget.closest('.flora-add-node-row')?.querySelector<HTMLButtonElement>('.flora-add-node-item')?.focus(); }
            if (event.key === 'Enter') { event.preventDefault(); select(entry.type); }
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
    style={{ left, top, width, maxHeight: Math.max(0, viewport.height - 16) }}
    onPointerDown={event => event.stopPropagation()} onContextMenu={event => { event.preventDefault(); event.stopPropagation(); }} onWheel={event => event.stopPropagation()}
    onPaste={event => {
      if (inTechniques) return;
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
      if (inTechniques && (event.key === 'Escape' || (event.key === 'ArrowLeft' && !query))) {
        event.preventDefault(); switchPage('nodes'); return;
      }
      if (event.key === 'Escape') { event.preventDefault(); onClose(true); return; }
      const input = event.target instanceof HTMLInputElement ? event.target : null;
      if (input?.getAttribute('role') === 'spinbutton') return;
      if (!inTechniques && !input && canvasActions?.paste && (event.metaKey || event.ctrlKey) && !event.shiftKey && !event.altKey && event.key.toLowerCase() === 'v') {
        event.preventDefault(); selectAction('paste'); return;
      }
      if (!event.metaKey && !event.ctrlKey && !event.altKey) {
        if (showTechniques && event.shiftKey && event.key.toLowerCase() === 't' && !query) {
          event.preventDefault(); switchPage('techniques'); return;
        }
        if (inTechniques && !query && /^[1-9]$/.test(event.key)) {
          const item = panel.current?.querySelector<HTMLButtonElement>('.flora-technique-item[aria-keyshortcuts="' + event.key + '"]');
          if (item) { event.preventDefault(); item.click(); return; }
        }
        if ((!input || input === search.current && !query) && event.key.toLowerCase() === 'u' && actions.some(entry => entry.type === 'import')) {
          event.preventDefault(); selectAction('import'); return;
        }
        const shortcut = !input && filtered.find(entry => entry.key.toLowerCase() === event.key.toLowerCase());
        if (shortcut) { event.preventDefault(); select(shortcut.type); return; }
      }
      if (event.key === 'ArrowRight' && event.target instanceof HTMLElement && event.target.matches('.flora-add-node-item')) {
        if (event.target.dataset.tool === 'techniques') { event.preventDefault(); switchPage('techniques'); return; }
        if (event.target.dataset.tool === 'actions') { event.preventDefault(); switchPage('actions'); return; }
        const compact = event.target.closest<HTMLElement>('.flora-tool-tile, .flora-effect-compact');
        if (allowQuantity && compact?.dataset.type) {
          event.preventDefault();
          editQuantity(compact.dataset.type as AddNodeType);
          return;
        }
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
    <div className={`flora-add-node-search${page !== 'nodes' ? ' flora-action-search' : ''}`}>
      {page !== 'nodes' ? <>
        <button type="button" className="flora-action-back" aria-label="返回节点菜单" onClick={() => switchPage('nodes')}><ChevronLeft size={16} /></button>
        <span className="flora-action-separator" /><Search size={14} aria-hidden="true" />
      </> : <Icon name="search" />}
      <input ref={search} aria-label={searchLabel} placeholder={page === 'nodes' ? '添加节点、操作和工具' : searchLabel} value={query} onChange={event => changeQuery(event.target.value)}
        onKeyDown={event => {
          if (event.key !== 'Enter' || event.nativeEvent.isComposing) return;
          event.preventDefault();
          panel.current?.querySelector<HTMLButtonElement>(inTechniques ? '.flora-technique-item' : '.flora-add-node-item')?.click();
        }} />
      <button type="button" aria-label="清空搜索" className="flora-add-node-clear" style={{ visibility: query ? 'visible' : 'hidden' }} onClick={() => { changeQuery(''); search.current?.focus(); }}><Icon name="close" /></button>
    </div>
    <ScrollArea className="flora-add-node-list-area" viewportClassName="flora-add-node-list fluid-scroll-fade" viewportProps={{ role: 'menu', 'aria-label': inTechniques ? '技法' : inActions ? '动作' : '节点和操作' }}>
      {inTechniques && techniques && <TechniqueList menu={techniques} term={term} close={() => onClose(true)} />}
      {hasTopGroup && <div role="group" className="flora-add-node-group">
        {topNodes.map(renderNodeRow)}
        {showTechniques && <button type="button" role="menuitem" data-tool="techniques" aria-keyshortcuts="Shift+T"
          className="flora-add-node-item flora-add-node-action" onClick={() => switchPage('techniques')}>
          <span className="flora-add-node-badge"><Joystick size={14} aria-hidden="true" /></span>
          <span className="flora-add-node-copy"><span className="flora-add-node-title">技法</span>
            <span className="flora-add-node-description">可直接运行的创意工作流</span>
          </span>
          <kbd className="flora-add-node-shortcut" aria-hidden="true">⇧T</kbd>
        </button>}
      </div>}
      {actionDivider && <div role="separator" className="flora-add-node-divider" />}
      {hasActionGroup && <div role="group" aria-label="画布操作" className="flora-add-node-group">
        {importAction && renderActionRow(importAction)}
        {exportEntry && renderNodeRow(exportEntry)}
        {pasteAction && renderActionRow(pasteAction)}
      </div>}
      {utilityDivider && <div role="separator" className="flora-add-node-divider" />}
      {hasUtilityGroup && <div role="group" aria-label={inActions ? '图片动作' : '流程工具'} className={showTiles ? 'flora-tool-grid' : 'flora-add-node-group'}>
        {showTiles ? tiles.map(tool => <ToolTile key={tool} tool={tool}
          count={tool === 'actions' ? 1 : normalizeQuantity(counts[tool] ?? '1')}
          onEditQuantity={allowQuantity && tool !== 'actions' ? () => editQuantity(tool) : undefined}
          onSelect={() => tool === 'actions' ? switchPage('actions') : select(tool)} />) : utilityNodes.map(renderNodeRow)}
      </div>}
      {!inTechniques && !hasTopGroup && !hasActionGroup && !hasUtilityGroup && <div className="flora-add-node-empty" role="status">{allowedTypes?.length === 0 ? '没有能同时接入所有所选节点的类型' : inActions ? '未找到匹配的动作' : canvasActions ? '未找到匹配的节点或操作' : '未找到匹配的节点'}</div>}
    </ScrollArea>
    {inTechniques && techniques && <button type="button" className="flora-add-node-item flora-technique-build"
      onClick={() => { onClose(false); techniques.build(); }}>进入构建技法</button>}
  </div>, document.body);
}
