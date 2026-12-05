import { useContext, useEffect, useRef, useState, type CSSProperties } from 'react';
import { Panel } from '@xyflow/react';
import * as Menu from '@radix-ui/react-dropdown-menu';
import { Check, ChevronRight, CopyPlus, Folder, FolderInput, FolderPlus, Home, MoreHorizontal, Pencil, Plus, Redo2, Search, Undo2, type LucideIcon } from 'lucide-react';
import type { CanvasProject, ProjectFolder } from '../persistence/projectLibrary';
import { spring } from '../lib/springs';
import { CanvasHistoryContext } from './useCanvasHistory';
import './CanvasProjectHeader.css';

const menuMotionStyle = { '--node-menu-duration': `${spring.moderate.duration}s` } as CSSProperties;

// Radix measures from the row, inset by 4px of padding and a 1px menu border.
const folderMenuGap = 4;
const folderMenuOffset = 4 + 1 + folderMenuGap;

export type CanvasProjectActions = {
  project: CanvasProject;
  loadFolders: () => Promise<ProjectFolder[]>;
  newFolder: (initialName: string, restoreFocus: () => void) => void;
  moveToFolder: (folderId: string | null) => Promise<void>;
  create: () => Promise<void>;
  duplicate: () => Promise<void>;
  rename: (name: string) => Promise<void>;
  goHome: () => Promise<void>;
};

function Icon({ icon: Glyph }: { icon: LucideIcon }) {
  return <span className="canvas-project-icon" aria-hidden="true"><Glyph size={14} /></span>;
}

function FolderChoices({ folders, current, move, create }: {
  folders: ProjectFolder[];
  current?: string | null;
  move: (id: string | null) => void;
  create: (name: string) => void;
}) {
  const [query, setQuery] = useState('');
  const search = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const add = useRef<HTMLDivElement>(null);
  const term = query.trim().toLowerCase();
  const matches = [...folders, { id: '', name: '未归类' }]
    .filter(folder => folder.name.toLowerCase().includes(term));

  useEffect(() => {
    // Let Radix finish positioning and focusing the submenu before accepting text.
    const frame = requestAnimationFrame(() => search.current?.focus({ preventScroll: true }));
    return () => cancelAnimationFrame(frame);
  }, []);

  return <>
    <label className="canvas-folder-search">
      <Search size={16} aria-hidden="true" />
      <input ref={search} aria-label="搜索文件夹" placeholder="搜索文件夹" value={query} autoComplete="off"
        onChange={event => { setQuery(event.target.value); list.current?.scrollTo(0, 0); }}
        onKeyDown={event => {
          event.stopPropagation();
          if (event.nativeEvent.isComposing) return;
          const first = list.current?.querySelector<HTMLElement>('[role="menuitem"]');
          if (event.key === 'ArrowDown' || event.key === 'Tab' || event.key === 'ArrowUp') {
            event.preventDefault();
            (event.key === 'ArrowUp' || event.shiftKey ? add.current : first ?? add.current)?.focus();
          } else if (event.key === 'Enter' && term) {
            event.preventDefault();
            (first ?? add.current)?.click();
          }
        }} />
    </label>
    <Menu.Separator />
    <div ref={list} className="canvas-folder-list" onKeyDown={event => {
      if (event.key === 'ArrowUp' && event.target === list.current?.querySelector('[role="menuitem"]')) {
        event.preventDefault(); event.stopPropagation(); search.current?.focus();
      }
    }}>
      <Menu.Label>工作区</Menu.Label>
      {matches.map(folder => <Menu.Item key={folder.id} title={folder.name} onSelect={() => move(folder.id || null)}>
        <Icon icon={Folder} /><span className="canvas-project-folder-name">{folder.name}</span>
        {folder.id === (current ?? '') && <Check size={14} aria-label="当前位置" />}
      </Menu.Item>)}
      {!matches.length && <div role="status">未找到文件夹</div>}
    </div>
    <Menu.Separator />
    <Menu.Item ref={add} onSelect={() => create(query.trim().slice(0, 36))}>
      <Icon icon={FolderPlus} />新建文件夹
    </Menu.Item>
  </>;
}

export function CanvasProjectHeader({ project, loadFolders, moveToFolder, newFolder, create, duplicate, rename, goHome, nodeCount, status }: CanvasProjectActions & {
  nodeCount: number;
  status: string;
}) {
  const history = useContext(CanvasHistoryContext);
  const [open, setOpen] = useState(false);
  const [folders, setFolders] = useState<ProjectFolder[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(project.name);
  const trigger = useRef<HTMLButtonElement>(null);
  const title = useRef<HTMLButtonElement>(null);
  const openingDialog = useRef(false);
  const request = useRef(0);
  const run = async (action: () => Promise<void>) => {
    setBusy(true); setError('');
    try { await action(); }
    catch (cause) { setError(cause instanceof Error ? cause.message : '无法操作项目，请重试。'); }
    finally { setBusy(false); }
  };
  const changeOpen = (next: boolean) => {
    setOpen(next);
    const id = ++request.current;
    if (!next) return;
    setError('');
    setFolders(null);
    void loadFolders().then(items => {
      if (request.current === id) setFolders(items);
    }).catch(() => {
      if (request.current === id) setError('无法读取文件夹，请重新打开菜单。');
    });
  };
  const edit = () => { changeOpen(false); setName(project.name); setEditing(true); };
  const shortcut = /Mac|iPhone|iPad/.test(navigator.platform) ? ['⌘ Z', '⇧ ⌘ Z'] : ['Ctrl Z', 'Ctrl ⇧ Z'];

  return <Panel position="top-left" className="canvas-project-panel">
    <div className="canvas-project-header nodrag nopan nowheel"
      onPointerDown={event => event.stopPropagation()}
      onKeyDown={event => {
        event.stopPropagation();
        if (editing || event.nativeEvent.isComposing || !(event.metaKey || event.ctrlKey) || event.key.toLowerCase() !== 'z') return;
        event.preventDefault();
        changeOpen(false);
        if (event.shiftKey) history.redo(); else history.undo();
      }}
      onContextMenu={event => {
        if (editing || busy) return;
        event.preventDefault(); event.stopPropagation(); changeOpen(true);
      }}>
      <div className="canvas-project-info">
        {editing ? <input className="canvas-project-name-input" aria-label="项目名称" value={name} autoFocus maxLength={200}
          onFocus={event => event.currentTarget.select()} onChange={event => setName(event.target.value)}
          onBlur={() => {
            setEditing(false);
            if (name.trim() && name.trim() !== project.name) void run(() => rename(name.trim()));
          }}
          onKeyDown={event => {
            if (event.nativeEvent.isComposing) return;
            if (event.key === 'Enter') event.currentTarget.blur();
            if (event.key === 'Escape') { event.preventDefault(); setEditing(false); requestAnimationFrame(() => trigger.current?.focus()); }
          }} /> : <>
          <button ref={title} type="button" className="canvas-project-name" title={`${project.name}（双击重命名）`}
            disabled={busy} aria-haspopup="menu" aria-expanded={open} onClick={() => changeOpen(!open)} onDoubleClick={edit}
            onKeyDown={event => { if (['ArrowDown', 'ArrowUp'].includes(event.key)) { event.preventDefault(); changeOpen(true); } }}>
            {project.name}
          </button>
          <Menu.Root modal={false} open={open} onOpenChange={changeOpen}>
            <Menu.Trigger ref={trigger} className="canvas-project-trigger" aria-label="更多项目操作" disabled={busy}>
              <MoreHorizontal size={16} strokeWidth={2.5} aria-hidden="true" />
            </Menu.Trigger>
            <Menu.Portal>
              <Menu.Content className="canvas-project-menu nodrag nopan nowheel" aria-label="项目操作" align="start" sideOffset={4}
                collisionPadding={8} style={menuMotionStyle}
                onInteractOutside={event => { if (title.current?.contains(event.target as Node)) event.preventDefault(); }}
                onCloseAutoFocus={event => {
                  if (openingDialog.current || !trigger.current) event.preventDefault();
                  openingDialog.current = false;
                }}>
                <Menu.Item onSelect={() => void run(goHome)}><Icon icon={Home} />返回首页</Menu.Item>
                <Menu.Separator />
                <Menu.Item onSelect={() => void run(create)}><Icon icon={Plus} />新建项目</Menu.Item>
                <Menu.Item onSelect={() => void run(duplicate)}><Icon icon={CopyPlus} />复制项目</Menu.Item>
                <Menu.Item onSelect={edit}><Icon icon={Pencil} />重命名项目</Menu.Item>
                <Menu.Sub>
                  <Menu.SubTrigger disabled={!folders}><Icon icon={FolderInput} />移动到文件夹<ChevronRight size={14} /></Menu.SubTrigger>
                  <Menu.Portal>
                    <Menu.SubContent className="canvas-project-menu canvas-project-folders nodrag nopan nowheel" sideOffset={folderMenuOffset} collisionPadding={8}>
                      <FolderChoices folders={folders ?? []} current={project.folderId}
                        create={initialName => {
                          openingDialog.current = true;
                          newFolder(initialName, () => trigger.current?.focus({ preventScroll: true }));
                        }}
                        move={id => void run(() => moveToFolder(id))} />
                    </Menu.SubContent>
                  </Menu.Portal>
                </Menu.Sub>
                <Menu.Item disabled={!history.canUndo} onSelect={history.undo}><Icon icon={Undo2} />撤销<kbd>{shortcut[0]}</kbd></Menu.Item>
                <Menu.Item disabled={!history.canRedo} onSelect={history.redo}><Icon icon={Redo2} />重做<kbd>{shortcut[1]}</kbd></Menu.Item>
                {error && <div className="canvas-project-error" role="alert">{error}</div>}
              </Menu.Content>
            </Menu.Portal>
          </Menu.Root>
        </>}
        <span className="canvas-project-count">节点 {nodeCount}</span>
        <span className="canvas-project-divider" aria-hidden="true" />
        <span className="canvas-project-status" role="status" title={status}>{status === '已保存到此浏览器' ? '已保存' : status}</span>
      </div>
      {error && !open && <div className="canvas-project-error" role="alert">{error}</div>}
    </div>
  </Panel>;
}
