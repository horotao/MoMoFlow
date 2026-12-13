import * as Dropdown from '@radix-ui/react-dropdown-menu';
import {
  AlignLeft, ArrowDownNarrowWide, ArrowDownWideNarrow, Check, ChevronDown, ChevronLeft, ChevronRight, Circle, CircleCheck, Download, Expand, History, Image as ImageIcon,
  Layers, LayoutDashboard, List, PanelLeftClose, PanelLeftOpen, Search, Square, SquarePlus, X,
} from 'lucide-react';
import { useLayoutEffect, useMemo, useRef, useState, type ComponentPropsWithoutRef, type MouseEvent } from 'react';
import { createPortal, flushSync } from 'react-dom';
import { imageDateLabel } from '../../nodes/imageMetadata';
import type { AppNode } from '../../nodes/types';
import { ScrollArea } from '../ui/scroll-area';
import { Tooltip, TooltipPortalContainer, TooltipProvider, type TooltipProps, type TooltipSide } from '../ui/tooltip';
import { filterHistory, groupHistory, type HistoryFilter, type HistoryItem } from './history';
import { downloadHistory } from './historyActions';
import { useHistorySize, type HistoryView } from './useHistorySize';
import { useProjectHistory, type HistoryWorkspace } from './useProjectHistory';
import './GenerationHistory.css';

type Props = { nodes: AppNode[]; onClose: () => void; onAdd: (items: HistoryItem[]) => void };
const filters = [
  { kind: 'all', name: '全部', icon: Layers },
  { kind: 'image', name: '图片', icon: ImageIcon },
  { kind: 'text', name: '文本', icon: AlignLeft },
] as const;

const views = [
  { value: 'masonry', label: '瀑布流', icon: LayoutDashboard },
  { value: 'list', label: '列表', icon: List },
] as const;

const sortOrders = [
  { value: 'new', label: '最新优先', icon: ArrowDownWideNarrow },
  { value: 'old', label: '最早优先', icon: ArrowDownNarrowWide },
] as const;

function HistorySort({ newest, onChange }: { newest: boolean; onChange: (newest: boolean) => void }) {
  const current = sortOrders[newest ? 0 : 1];
  // The menu belongs in the native dialog's top layer, alongside its trigger.
  return <Dropdown.Root modal={false}>
    <Dropdown.Trigger className="gh-sort" aria-label={`时间排序，${current.label}`}>
      {current.label}<ChevronDown size={14} aria-hidden="true" />
    </Dropdown.Trigger>
    <Dropdown.Content className="gh-sort-menu" align="end" sideOffset={7} collisionPadding={8} aria-label="时间排序">
      <Dropdown.RadioGroup value={current.value} onValueChange={value => onChange(value === 'new')}>
        {sortOrders.map(({ value, label, icon: Icon }) => <Dropdown.RadioItem key={value} value={value}>
          <Icon size={16} aria-hidden="true" />{label}
          <Dropdown.ItemIndicator><Check size={15} strokeWidth={2.2} aria-hidden="true" /></Dropdown.ItemIndicator>
        </Dropdown.RadioItem>)}
      </Dropdown.RadioGroup>
    </Dropdown.Content>
  </Dropdown.Root>;
}

function HistoryDialog({ children, className, onDismiss, onKeyDown, ...props }: ComponentPropsWithoutRef<'dialog'> & {
  onDismiss: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [portal, setPortal] = useState<HTMLDialogElement | null>(null);
  useLayoutEffect(() => {
    const element = ref.current!;
    element.showModal();
    element.focus({ preventScroll: true });
    setPortal(element);
    return () => element.close();
  }, []);
  // Keep tooltips in the active dialog and ignore showModal's automatic focus
  // on the first button before the portal is ready.
  return <dialog ref={ref} className={`${className} nodrag nopan nowheel`} {...props}
    onFocusCapture={portal ? undefined : event => event.stopPropagation()}
    onClick={event => { if (event.target === event.currentTarget) onDismiss(); }}
    onCancel={event => { event.preventDefault(); event.stopPropagation(); onDismiss(); }}
    onKeyDown={event => {
      event.stopPropagation();
      // The expand tooltip can still consume Escape while fading out behind the preview.
      if (event.key === 'Escape' && event.defaultPrevented && !event.nativeEvent.isComposing
        && event.currentTarget.closest('#generation-history')?.querySelector('[role="tooltip"]')
        && !event.currentTarget.querySelector('[role="menu"]')) {
        onDismiss();
      }
      onKeyDown?.(event);
    }}>
    <TooltipPortalContainer value={portal}>
      <TooltipProvider disableHoverableContent>{children}</TooltipProvider>
    </TooltipPortalContainer>
  </dialog>;
}

function HistoryTip(props: TooltipProps) {
  return <Tooltip className="canvas-sidebar-tooltip" contentClassName="canvas-sidebar-tooltip-content" {...props} />;
}

function IconButton({ label, side = 'bottom', ...props }: ComponentPropsWithoutRef<'button'> & {
  label: string; side?: TooltipSide;
}) {
  return <HistoryTip content={label} side={side}>
    <button type="button" aria-label={label} {...props} />
  </HistoryTip>;
}

function Thumbnail({ item, view }: { item: HistoryItem; view: HistoryView }) {
  const [failed, setFailed] = useState(false);
  if (item.kind === 'text') {
    if (view === 'list') return <AlignLeft className="gh-text-icon" size={17} />;
    const excerpt = item.result.text.slice(0, 440);
    return <span className="gh-writing" data-excerpt={excerpt}><span>{excerpt}</span></span>;
  }
  if (failed) return <ImageIcon size={24} />;
  const { url, width, height } = item.asset;
  return <img src={url} width={width} height={height} alt="" decoding="async" loading="lazy" draggable={false} onError={() => setFailed(true)} />;
}

function Result({ item, view, selected, onClick, preview }: {
  item: HistoryItem; view: HistoryView; selected: boolean; onClick: (event: MouseEvent<HTMLButtonElement>) => void; preview: () => void;
}) {
  const time = item.time ? imageDateLabel(item.time).slice(-5) : '';
  const type = item.kind === 'image' ? '图片' : '文本';
  const projects = item.projects?.join('、');
  const SelectionIcon = selected ? CircleCheck : Circle;
  return <div className="gh-result" data-selected={selected}>
    <button className="gh-card" type="button" aria-pressed={selected} aria-label={[type, item.title, time, projects].filter(Boolean).join(' ')}
      onClick={onClick}>
      <span className="gh-thumb" aria-hidden="true">
        <Thumbnail item={item} view={view} />
        <HistoryTip content={selected ? '取消选择' : '选择'}>
          <span className="gh-check"><SelectionIcon size={16} /></span>
        </HistoryTip>
      </span>
      <span className="gh-title" title={item.title}>{item.title}</span>
      <span className="gh-meta">{type}{time && <time>{time}</time>}
        {projects && <span className="gh-project" title={projects}>{projects}</span>}
      </span>
      <span className="gh-model">{item.model}</span>
    </button>
    <IconButton label="预览" side="top" className="gh-expand" aria-label={'预览 ' + item.title} onClick={preview}>
      <Expand size={16} />
    </IconButton>
  </div>;
}

function Actions({ items, onAdd }: Pick<Props, 'onAdd'> & { items: HistoryItem[] }) {
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);
  async function download() {
    setPending(true);
    setFailed(false);
    try { await downloadHistory(items); }
    catch { setFailed(true); }
    finally { setPending(false); }
  }
  return <>
    <button className="gh-action" type="button" onClick={() => onAdd(items)}><SquarePlus size={16} />添加到画布</button>
    <button className="gh-action" type="button" disabled={pending} onClick={download}>
      <Download size={16} />{pending ? '准备中…' : '下载'}
    </button>
    {failed && <span className="gh-error" role="alert">下载失败，请重试</span>}
  </>;
}

function Preview({ item, move, onClose, onAdd }: Omit<Props, 'nodes'> & {
  item: HistoryItem; move?: (step: number) => void;
}) {
  return <HistoryDialog aria-label="历史预览" className="gh-preview" onDismiss={onClose}
    onKeyDown={event => {
      if (event.key === 'ArrowLeft') move?.(-1);
      if (event.key === 'ArrowRight') move?.(1);
    }}>
    <header>
      <strong>{item.title}</strong>
      {move && <>
        <IconButton label="上一项" onClick={() => move(-1)}><ChevronLeft size={18} /></IconButton>
        <IconButton label="下一项" onClick={() => move(1)}><ChevronRight size={18} /></IconButton>
      </>}
      <IconButton label="关闭预览" onClick={onClose}><X size={18} /></IconButton>
    </header>
    {item.kind === 'image' ? <img src={item.asset.url} alt={item.title} />
      : <ScrollArea key={item.id} className="gh-fulltext"><article>{item.result.text}</article></ScrollArea>}
    <footer><small>{[item.projects?.join('、'), item.model, item.time && imageDateLabel(item.time)].filter(Boolean).join(' · ')}</small>
      <Actions items={[item]} onAdd={onAdd} />
    </footer>
  </HistoryDialog>;
}

export function GenerationHistory({ nodes, workspace, onClose, onAdd }: Props & { workspace?: HistoryWorkspace }) {
  const viewport = useRef<HTMLDivElement>(null);
  const anchor = useRef<string>();
  const firstClick = useRef<{ id: string; selected: Set<string>; anchor?: string }>();
  const [filter, setFilter] = useState<HistoryFilter>('all');
  const [query, setQuery] = useState('');
  const [newest, setNewest] = useState(true);
  const [view, setView] = useState<HistoryView>('masonry');
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const sidebarLabel = sidebarOpen ? '收起侧边栏' : '展开侧边栏';
  const SidebarIcon = sidebarOpen ? PanelLeftClose : PanelLeftOpen;
  const [selected, setSelected] = useState(new Set<string>());
  const [previewId, setPreviewId] = useState<string>();
  const { entries, loading, incomplete } = useProjectHistory(nodes, workspace);
  const byId = useMemo(() => new Map(entries.map(item => [item.id, item])), [entries]);
  const groups = useMemo(() => groupHistory(filterHistory(entries, filter, query), newest), [entries, filter, query, newest]);
  const changeLayout = useHistorySize(viewport, view, groups);
  const visible = groups.flatMap(group => group.entries);
  const preview = visible.find(item => item.id === previewId);
  const selection = [...selected].map(id => byId.get(id)).filter(item => item !== undefined);
  useLayoutEffect(() => {
    viewport.current?.scrollTo(0, 0);
    anchor.current = undefined;
  }, [filter, query, newest]);

  function toggleSidebar() {
    // The grid needs both layouts in the same frame, just like a slider change.
    changeLayout(() => flushSync(() => setSidebarOpen(open => !open)));
  }

  function changeView(next: HistoryView) {
    if (view === next) return;
    const area = viewport.current;
    if (!area?.scrollTop) return setView(next);
    if (area.scrollHeight - area.clientHeight - area.scrollTop <= 1) {
      flushSync(() => setView(next));
      return area.scrollTo({ top: area.scrollHeight, behavior: 'instant' });
    }

    // Grid rows can temporarily collapse while the masonry cards are measured.
    // Keep the first visible date or card in place across the layout change.
    const top = area.getBoundingClientRect().top;
    const first = Array.from(area.querySelectorAll('.gh-day, .gh-result')).find(element => {
      const rect = element.getBoundingClientRect();
      return rect.top + rect.height / 2 >= top;
    });
    if (!first) return setView(next);
    const offset = Math.max(top, first.getBoundingClientRect().top);
    flushSync(() => setView(next));
    area.scrollTo({ top: area.scrollTop + first.getBoundingClientRect().top - offset, behavior: 'instant' });
  }

  function toggleMany(items: HistoryItem[], add: boolean) {
    setSelected(previous => {
      const next = new Set(previous);
      for (const item of items) {
        if (add) next.add(item.id);
        else next.delete(item.id);
      }
      return next;
    });
  }

  function clickResult(item: HistoryItem, event: MouseEvent<HTMLButtonElement>) {
    // In list view the check sits over the centre of the image, also a double-click target.
    const cornerCheck = view === 'masonry' && (event.target as Element).closest('.gh-check');
    if (item.kind === 'image' && event.detail === 1 && !event.shiftKey && !cornerCheck) {
      firstClick.current = { id: item.id, selected, anchor: anchor.current };
    }
    const start = visible.findIndex(entry => entry.id === anchor.current);
    if (event.shiftKey && start >= 0) {
      const end = visible.indexOf(item);
      toggleMany(visible.slice(Math.min(start, end), Math.max(start, end) + 1), true);
    } else {
      toggleMany([item], !selected.has(item.id));
      anchor.current = item.id;
    }
  }

  // The selection bar can appear under the pointer between clicks. Catch the
  // second click before it reaches an action and restore the original selection.
  function captureClick(event: MouseEvent) {
    const first = firstClick.current;
    firstClick.current = undefined;
    if (!first || event.detail !== 2 || event.shiftKey) return;
    event.stopPropagation();
    setSelected(first.selected);
    anchor.current = first.anchor;
    setPreviewId(first.id);
  }

  return createPortal(<HistoryDialog id="generation-history" aria-label="生成历史" className="gh"
    onDismiss={onClose}
    onKeyDown={event => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'a' && !(event.target instanceof HTMLInputElement)) {
        event.preventDefault();
        toggleMany(visible, true);
      }
    }}>
    <div className="gh-shell" data-sidebar-open={sidebarOpen} onClickCapture={captureClick}>
      <aside id="gh-sidebar">
        <nav aria-label="历史类型">
          {filters.map(({ kind, name, icon: Icon }) => <HistoryTip key={kind} content={name} side="right"
            forceOpen={sidebarOpen ? false : undefined}>
            <button type="button" aria-label={name} aria-pressed={filter === kind} onClick={() => setFilter(kind)}>
              <span className="gh-filter-icon" aria-hidden="true"><Icon size={16} /></span>
              <span className="gh-filter-label">{name}
                <small>{kind === 'all' ? entries.length : entries.filter(item => item.kind === kind).length}</small>
              </span>
            </button>
          </HistoryTip>)}
        </nav>
        {groups.length > 1 && <div className="gh-dates" {...(sidebarOpen ? {} : { inert: '' })}>
          <h3>按日期</h3>
          <ScrollArea>{groups.map(group => <button type="button" key={group.key}
            onClick={() => viewport.current?.querySelector(`[data-day="${group.key}"]`)?.scrollIntoView({ block: 'start' })}>
            {group.label}<small>{group.entries.length}</small>
          </button>)}</ScrollArea>
        </div>}
      </aside>
      <div className="gh-main">
        <header className="gh-toolbar">
          <label className="gh-search">
            <HistoryTip content="搜索生成历史" side="bottom"><Search size={16} /></HistoryTip>
            <input aria-label="搜索生成历史" placeholder="搜索所有项目的历史" value={query} onChange={event => setQuery(event.target.value)} />
            {query && <IconButton label="清空搜索" onClick={event => {
              event.currentTarget.closest('label')?.control?.focus();
              setQuery('');
            }}><X size={14} /></IconButton>}
          </label>
          <HistoryTip content="预览大小" side="bottom">
            <label className="gh-size">
              <Square size={10} />
              <input type="range" min={96} max={260} step={1} defaultValue={138} aria-label="预览大小"
                onChange={event => changeLayout(element => element.style.setProperty('--gh-size', event.target.value + 'px'))} />
              <Square size={14} />
            </label>
          </HistoryTip>
          <div className="gh-views" role="group" aria-label="显示方式">
            {views.map(({ value, label, icon: Icon }) => <IconButton key={value}
              label={label + '视图'} aria-pressed={view === value} onClick={() => changeView(value)}>
              <Icon size={value === 'list' ? 17 : 16} aria-hidden="true" />
            </IconButton>)}
          </div>
          <HistorySort newest={newest} onChange={setNewest} />
          <IconButton className="gh-sidebar-toggle" aria-controls="gh-sidebar" aria-expanded={sidebarOpen}
            label={sidebarLabel} onClick={toggleSidebar}>
            <SidebarIcon size={18} aria-hidden="true" />
          </IconButton>
          <IconButton label="关闭生成历史" className="gh-close" onClick={onClose}><X size={18} /></IconButton>
        </header>
        {incomplete && <small className="gh-status" role="status">部分项目或图片未能读取，已显示可用的记录。</small>}
        <ScrollArea className="gh-scroll" viewportRef={viewport} viewportClassName="gh-viewport" aria-busy={loading}>
          {groups.length ? <div className="gh-feed" data-view={view} data-selecting={selection.length > 0}>
            {groups.map(({ key, label, entries: day }) => {
              const allSelected = day.every(item => selected.has(item.id));
              return <section key={key} data-day={key}>
                <div className="gh-day">
                  <h3>{label}</h3><small>{day.length}</small>
                  <button type="button" onClick={() => toggleMany(day, !allSelected)}>{allSelected ? '取消全选' : '全选'}</button>
                </div>
                <div className="gh-cards">
                  {day.map(item => <Result key={item.id} item={item} view={view} selected={selected.has(item.id)}
                    onClick={event => clickResult(item, event)} preview={() => setPreviewId(item.id)} />)}
                </div>
              </section>;
            })}
          </div> : loading ? <div className="gh-empty" role="status"><small>正在读取生成历史…</small></div> : <div className="gh-empty">
            {query.trim() ? <Search size={26} /> : <History size={28} />}
            <strong>{query.trim() ? '没有匹配的记录' : filter === 'all' ? '还没有生成记录' : filter === 'image' ? '还没有生成图片' : '还没有生成文本'}</strong>
            {!query.trim() && <small>所有项目生成的图片和文本会显示在这里</small>}
          </div>}
        </ScrollArea>
      </div>
      {selection.length > 0 && <div className="gh-selection" role="group" aria-label="已选记录操作">
        <span className="gh-stack" aria-hidden="true">{selection.slice(0, 3).reverse().map(item =>
          <span key={item.id}>{item.kind === 'image' ? <img src={item.asset.url} alt="" /> : <AlignLeft size={16} />}</span>)}</span>
        <span aria-live="polite">已选 {selection.length} 项</span>
        <Actions items={selection} onAdd={onAdd} />
        <IconButton label="取消选择" side="top" onClick={event => {
          event.currentTarget.closest('dialog')?.focus({ preventScroll: true });
          setSelected(new Set());
          anchor.current = undefined;
        }}><X size={17} /></IconButton>
      </div>}
      {preview && <Preview item={preview} onClose={() => setPreviewId(undefined)} onAdd={onAdd}
        move={visible.length > 1 ? step => setPreviewId(visible[(visible.indexOf(preview) + step + visible.length) % visible.length].id) : undefined} />}
    </div>
  </HistoryDialog>, document.body);
}
