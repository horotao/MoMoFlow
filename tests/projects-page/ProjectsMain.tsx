import { useRef, useState, type DragEvent, type RefObject } from 'react';
import * as DropdownMenu from '@radix-ui/react-dropdown-menu';
import { motion } from 'motion/react';
import {
  ArrowDownUp,
  ChevronDown,
  ChevronRight,
  Copy,
  Folder,
  FolderInput,
  FolderPlus,
  LayoutGrid,
  List,
  MoreHorizontal,
  PenLine,
  Pin,
  PinOff,
  Plus,
  RotateCcw,
  Search,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { FluidHoverHighlight } from '@/components/fluid-hover-highlight';
import { Button } from '@/components/ui/button';
import { ScrollArea } from '@/components/ui/scroll-area';
import { useFluidHover } from '@/hooks/use-fluid-hover';
import { spring } from '@/lib/springs';
import { cn } from '@/lib/utils';
import {
  formatRelativeTime,
  type NavSection,
  type ProjectFilter,
  type ProjectFolder,
  type ProjectItem,
  type ProjectSort,
  type ViewMode,
} from './data';

interface ProjectsMainProps {
  activeSection: NavSection;
  activeFolder: ProjectFolder | null;
  folders: ProjectFolder[];
  projects: ProjectItem[];
  allActiveProjects: ProjectItem[];
  trashedProjects: ProjectItem[];
  searchQuery: string;
  filter: ProjectFilter;
  sort: ProjectSort;
  viewMode: ViewMode;
  searchInputRef: RefObject<HTMLInputElement>;
  onSearchChange: (value: string) => void;
  onFilterChange: (filter: ProjectFilter) => void;
  onSortChange: (sort: ProjectSort) => void;
  onViewModeChange: (mode: ViewMode) => void;
  onSelectFolder: (folderId: string | null) => void;
  onCreateProject: (folderId?: string | null) => void;
  onOpenProject: (project: ProjectItem) => void;
  onRenameProject: (projectId: string, name: string) => void;
  onDuplicateProject: (projectId: string) => void;
  onTogglePinProject: (projectId: string) => void;
  onMoveProject: (projectId: string, folderId: string | null) => void;
  onTrashProject: (projectId: string) => void;
  onRestoreProject: (projectId: string) => void;
  onPermanentDeleteProject: (projectId: string) => void;
  onEmptyTrash: () => void;
  onCreateFolder: () => void;
  onEditFolder: (folder: ProjectFolder) => void;
  onDeleteFolder: (folderId: string) => void;
}

const FILTER_TABS: { id: ProjectFilter; label: string }[] = [
  { id: 'all', label: '全部' },
  { id: 'pinned', label: '已固定' },
  { id: 'unfiled', label: '未归类' },
];

const SORT_LABELS: Record<ProjectSort, string> = {
  updated: '最近编辑',
  name: '项目名称',
  created: '创建时间',
};

export function ProjectsMain({
  activeSection,
  activeFolder,
  folders,
  projects,
  allActiveProjects,
  trashedProjects,
  searchQuery,
  filter,
  sort,
  viewMode,
  searchInputRef,
  onSearchChange,
  onFilterChange,
  onSortChange,
  onViewModeChange,
  onSelectFolder,
  onCreateProject,
  onOpenProject,
  onRenameProject,
  onDuplicateProject,
  onTogglePinProject,
  onMoveProject,
  onTrashProject,
  onRestoreProject,
  onPermanentDeleteProject,
  onEmptyTrash,
  onCreateFolder,
  onEditFolder,
  onDeleteFolder,
}: ProjectsMainProps) {
  const [foldersCollapsed, setFoldersCollapsed] = useState(false);
  const [projectsCollapsed, setProjectsCollapsed] = useState(false);
  const [dragOverFolderId, setDragOverFolderId] = useState<string | null>(null);
  const [editingProjectId, setEditingProjectId] = useState<string | null>(null);
  const [editingDraft, setEditingDraft] = useState('');

  const listRef = useRef<HTMLDivElement>(null);
  const listHover = useFluidHover(listRef, { axis: 'y', gapClick: false });

  const folderMap = new Map(folders.map(f => [f.id, f]));

  const startRename = (project: ProjectItem) => {
    setEditingProjectId(project.id);
    setEditingDraft(project.name);
  };

  const commitRename = (projectId: string) => {
    const trimmed = editingDraft.trim();
    if (trimmed) onRenameProject(projectId, trimmed);
    setEditingProjectId(null);
  };

  const handleCardDragStart = (event: DragEvent, projectId: string) => {
    event.dataTransfer.setData('application/x-momoflow-project', projectId);
    event.dataTransfer.effectAllowed = 'move';
  };

  const handleFolderDragOver = (event: DragEvent, folderId: string) => {
    if (!event.dataTransfer.types.includes('application/x-momoflow-project')) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = 'move';
    setDragOverFolderId(folderId);
  };

  const handleFolderDrop = (event: DragEvent, folderId: string) => {
    event.preventDefault();
    setDragOverFolderId(null);
    const projectId = event.dataTransfer.getData('application/x-momoflow-project');
    if (projectId) onMoveProject(projectId, folderId);
  };

  const getFolderProjects = (folderId: string) =>
    allActiveProjects.filter(p => p.folderId === folderId);

  const visibleFolders = searchQuery.trim()
    ? folders.filter(f => f.name.toLowerCase().includes(searchQuery.trim().toLowerCase()))
    : folders;

  const isTrashView = activeSection === 'trash';
  const showFoldersSection = !isTrashView && !activeFolder && filter === 'all';

  const sectionHeading =
    activeSection === 'home'
      ? '首页'
      : activeSection === 'library'
        ? '文件资料库'
        : isTrashView
          ? '回收站'
          : '项目';

  return (
    <main className="projects-main">
      {/* Sticky Top Header Bar */}
      <header className="projects-topbar">
        <div className="projects-topbar-left">
          {activeFolder ? (
            <nav className="projects-breadcrumb" aria-label="文件夹路径">
              <button
                type="button"
                className="projects-breadcrumb-link"
                onClick={() => onSelectFolder(null)}
              >
                项目
              </button>
              <ChevronRight size={14} className="projects-breadcrumb-sep" />
              <span className="projects-breadcrumb-current">
                <Folder size={15} className="projects-folder-glyph" />
                <span>{activeFolder.name}</span>
              </span>
              <DropdownMenu.Root>
                <DropdownMenu.Trigger asChild>
                  <button
                    type="button"
                    className="projects-icon-btn"
                    aria-label="文件夹操作"
                  >
                    <MoreHorizontal size={15} />
                  </button>
                </DropdownMenu.Trigger>
                <DropdownMenu.Portal>
                  <DropdownMenu.Content
                    className="projects-dropdown"
                    align="start"
                    sideOffset={6}
                  >
                    <DropdownMenu.Item
                      className="projects-dropdown-item"
                      onSelect={() => onEditFolder(activeFolder)}
                    >
                      <span className="projects-dropdown-icon">
                        <PenLine size={13} />
                      </span>
                      <span>重命名文件夹</span>
                    </DropdownMenu.Item>
                    <DropdownMenu.Separator className="projects-dropdown-sep" />
                    <DropdownMenu.Item
                      className="projects-dropdown-item is-danger"
                      onSelect={() => onDeleteFolder(activeFolder.id)}
                    >
                      <span className="projects-dropdown-icon">
                        <Trash2 size={13} />
                      </span>
                      <span>删除文件夹</span>
                    </DropdownMenu.Item>
                  </DropdownMenu.Content>
                </DropdownMenu.Portal>
              </DropdownMenu.Root>
            </nav>
          ) : (
            <div className="projects-title-group">
              <h1 className="projects-page-title">{sectionHeading}</h1>
              {!isTrashView && (
                <div className="projects-filter-tabs" role="tablist" aria-label="项目筛选">
                  {FILTER_TABS.map(tab => {
                    const active = filter === tab.id;
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        role="tab"
                        aria-selected={active}
                        className={cn('projects-filter-tab', active && 'is-active')}
                        onClick={() => onFilterChange(tab.id)}
                      >
                        {active && (
                          <motion.span
                            layoutId="projects-filter-pill"
                            className="projects-filter-tab-bg"
                            transition={spring.moderate}
                          />
                        )}
                        <span className="relative z-10">{tab.label}</span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Center Search */}
        {!isTrashView && (
          <div className="projects-search-wrap">
            <Search size={14} className="projects-search-icon" />
            <input
              ref={searchInputRef}
              type="text"
              className="projects-search-input"
              placeholder="搜索项目或文件夹"
              value={searchQuery}
              onChange={event => onSearchChange(event.target.value)}
              aria-label="搜索项目或文件夹"
            />
            {searchQuery ? (
              <button
                type="button"
                className="projects-search-clear"
                onClick={() => onSearchChange('')}
                aria-label="清除搜索"
              >
                <X size={13} />
              </button>
            ) : (
              <kbd className="projects-kbd">⌘K</kbd>
            )}
          </div>
        )}

        {/* Right Actions */}
        <div className="projects-topbar-right">
          {isTrashView ? (
            trashedProjects.length > 0 && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="text-state-error-text hover:bg-state-error-bg"
                onClick={onEmptyTrash}
              >
                <Trash2 size={14} />
                清空回收站
              </Button>
            )
          ) : (
            <>
              <DropdownMenu.Root>
                <DropdownMenu.Trigger asChild>
                  <button
                    type="button"
                    className="projects-subtle-btn"
                    title="排序方式"
                  >
                    <ArrowDownUp size={13} />
                    <span>{SORT_LABELS[sort]}</span>
                  </button>
                </DropdownMenu.Trigger>
                <DropdownMenu.Portal>
                  <DropdownMenu.Content
                    className="projects-dropdown"
                    align="end"
                    sideOffset={6}
                  >
                    {(Object.keys(SORT_LABELS) as ProjectSort[]).map(key => (
                      <DropdownMenu.Item
                        key={key}
                        className={cn(
                          'projects-dropdown-item',
                          sort === key && 'is-checked',
                        )}
                        onSelect={() => onSortChange(key)}
                      >
                        <span>{SORT_LABELS[key]}</span>
                      </DropdownMenu.Item>
                    ))}
                  </DropdownMenu.Content>
                </DropdownMenu.Portal>
              </DropdownMenu.Root>

              <div className="projects-view-toggle" role="group" aria-label="视图模式">
                <button
                  type="button"
                  className={cn('projects-icon-btn', viewMode === 'grid' && 'is-active')}
                  onClick={() => onViewModeChange('grid')}
                  title="网格视图"
                  aria-label="网格视图"
                  aria-pressed={viewMode === 'grid'}
                >
                  <LayoutGrid size={14} />
                </button>
                <button
                  type="button"
                  className={cn('projects-icon-btn', viewMode === 'list' && 'is-active')}
                  onClick={() => onViewModeChange('list')}
                  title="列表视图"
                  aria-label="列表视图"
                  aria-pressed={viewMode === 'list'}
                >
                  <List size={14} />
                </button>
              </div>

              <Button
                type="button"
                size="sm"
                className="projects-primary-cta"
                onClick={() => onCreateProject(activeFolder?.id ?? null)}
              >
                <Plus size={15} />
                <span>新建项目</span>
              </Button>
            </>
          )}
        </div>
      </header>

      {/* Main Scrollable Content */}
      <ScrollArea
        className="projects-main-scroll"
        viewportClassName="fluid-scroll-fade projects-main-scroll-viewport"
      >
        <div className="projects-content-inner">
          {/* Folders Section */}
          {showFoldersSection && (
            <section className="projects-section" aria-label="文件夹">
              <div className="projects-section-head">
                <button
                  type="button"
                  className="projects-section-toggle"
                  onClick={() => setFoldersCollapsed(prev => !prev)}
                  aria-expanded={!foldersCollapsed}
                >
                  <span className="projects-section-title">文件夹</span>
                  <span className="projects-section-count tabular-nums">
                    {visibleFolders.length}
                  </span>
                  <ChevronDown
                    size={14}
                    className={cn(
                      'projects-section-chevron',
                      foldersCollapsed && 'is-collapsed',
                    )}
                  />
                </button>
              </div>

              {!foldersCollapsed && (
                <div className="projects-folder-grid">
                  <button
                    type="button"
                    className="projects-folder-add-card"
                    onClick={onCreateFolder}
                  >
                    <span className="projects-folder-add-icon">
                      <FolderPlus size={16} />
                    </span>
                    <span className="projects-folder-add-copy">
                      <span className="projects-folder-name">新建文件夹</span>
                      <span className="projects-folder-meta">按主题归类画布</span>
                    </span>
                  </button>

                  {visibleFolders.map(folder => {
                    const items = getFolderProjects(folder.id);
                    const isDragOver = dragOverFolderId === folder.id;

                    return (
                      <div
                        key={folder.id}
                        className={cn(
                          'projects-folder-card',
                          isDragOver && 'is-drag-over',
                        )}
                        onDragOver={event => handleFolderDragOver(event, folder.id)}
                        onDragLeave={() =>
                          setDragOverFolderId(current =>
                            current === folder.id ? null : current,
                          )
                        }
                        onDrop={event => handleFolderDrop(event, folder.id)}
                      >
                        <button
                          type="button"
                          className="projects-folder-card-trigger"
                          onClick={() => onSelectFolder(folder.id)}
                        >
                          <div className="projects-folder-emblem">
                            <Folder size={18} className="projects-folder-glyph" />
                          </div>

                          <div className="projects-folder-copy">
                            <span className="projects-folder-name">{folder.name}</span>
                            <span className="projects-folder-meta tabular-nums">
                              {items.length} 个项目
                            </span>
                          </div>
                        </button>

                        <DropdownMenu.Root>
                          <DropdownMenu.Trigger asChild>
                            <button
                              type="button"
                              className="projects-folder-more"
                              aria-label={`${folder.name} 更多操作`}
                            >
                              <MoreHorizontal size={14} />
                            </button>
                          </DropdownMenu.Trigger>
                          <DropdownMenu.Portal>
                            <DropdownMenu.Content
                              className="projects-dropdown"
                              align="end"
                              sideOffset={6}
                            >
                              <DropdownMenu.Item
                                className="projects-dropdown-item"
                                onSelect={() => onEditFolder(folder)}
                              >
                                <span className="projects-dropdown-icon">
                                  <PenLine size={13} />
                                </span>
                                <span>重命名文件夹</span>
                              </DropdownMenu.Item>
                              <DropdownMenu.Separator className="projects-dropdown-sep" />
                              <DropdownMenu.Item
                                className="projects-dropdown-item is-danger"
                                onSelect={() => onDeleteFolder(folder.id)}
                              >
                                <span className="projects-dropdown-icon">
                                  <Trash2 size={13} />
                                </span>
                                <span>删除文件夹</span>
                              </DropdownMenu.Item>
                            </DropdownMenu.Content>
                          </DropdownMenu.Portal>
                        </DropdownMenu.Root>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          )}

          {/* Projects Section */}
          <section className="projects-section" aria-label="项目列表">
            <div className="projects-section-head">
              <button
                type="button"
                className="projects-section-toggle"
                onClick={() => setProjectsCollapsed(prev => !prev)}
                aria-expanded={!projectsCollapsed}
              >
                <span className="projects-section-title">
                  {isTrashView
                    ? '已删除项目'
                    : activeFolder
                      ? '文件夹内的项目'
                      : '项目'}
                </span>
                <span className="projects-section-count tabular-nums">
                  {projects.length}
                </span>
                <ChevronDown
                  size={14}
                  className={cn(
                    'projects-section-chevron',
                    projectsCollapsed && 'is-collapsed',
                  )}
                />
              </button>
            </div>

            {!projectsCollapsed && (
              <>
                {projects.length === 0 ? (
                  <div className="projects-empty-state">
                    <div className="projects-empty-icon">
                      <Sparkles size={18} />
                    </div>
                    <p className="projects-empty-title">
                      {isTrashView
                        ? '回收站是空的'
                        : searchQuery.trim()
                          ? `未找到匹配“${searchQuery.trim()}”的项目`
                          : activeFolder
                            ? `“${activeFolder.name}”还没有画布`
                            : '还没有项目'}
                    </p>
                    <p className="projects-empty-desc">
                      {isTrashView
                        ? '删除的项目会暂存在这里，支持随时恢复。'
                        : searchQuery.trim()
                          ? '试试更短的关键词，或清空筛选查看全部项目。'
                          : '创建一个新画布，最新生成的图片会自动作为封面缩略图。'}
                    </p>
                    {!isTrashView && (
                      <div className="projects-empty-actions">
                        {searchQuery.trim() ? (
                          <Button
                            type="button"
                            variant="secondary"
                            size="sm"
                            onClick={() => onSearchChange('')}
                          >
                            清除搜索
                          </Button>
                        ) : (
                          <Button
                            type="button"
                            size="sm"
                            onClick={() => onCreateProject(activeFolder?.id ?? null)}
                          >
                            <Plus size={14} />
                            <span>新建项目</span>
                          </Button>
                        )}
                      </div>
                    )}
                  </div>
                ) : viewMode === 'grid' ? (
                  <div className="projects-grid">
                    {projects.map(project => {
                      const folder = project.folderId
                        ? folderMap.get(project.folderId)
                        : undefined;
                      const isEditing = editingProjectId === project.id;

                      return (
                        <article
                          key={project.id}
                          className="projects-card"
                          draggable={!isTrashView && !isEditing}
                          onDragStart={event => handleCardDragStart(event, project.id)}
                        >
                          {/* Thumbnail Surface — no outer card border */}
                          <div
                            className="projects-card-cover"
                            role="button"
                            tabIndex={0}
                            onClick={() => {
                              if (!isTrashView) onOpenProject(project);
                            }}
                            onKeyDown={event => {
                              if (
                                !isTrashView &&
                                (event.key === 'Enter' || event.key === ' ')
                              ) {
                                event.preventDefault();
                                onOpenProject(project);
                              }
                            }}
                          >
                            {project.thumbnail ? (
                              <img
                                src={project.thumbnail}
                                alt={project.name}
                                className="projects-card-image"
                                loading="lazy"
                              />
                            ) : (
                              <div className="projects-card-blank" aria-hidden="true" />
                            )}
                          </div>

                          {/* Borderless Meta Below Thumbnail */}
                          <div className="projects-card-meta">
                            <div className="projects-card-row">
                              {isEditing ? (
                                <input
                                  type="text"
                                  className="projects-inline-input"
                                  value={editingDraft}
                                  autoFocus
                                  onChange={event => setEditingDraft(event.target.value)}
                                  onBlur={() => commitRename(project.id)}
                                  onKeyDown={event => {
                                    if (event.key === 'Enter') commitRename(project.id);
                                    if (event.key === 'Escape') setEditingProjectId(null);
                                  }}
                                />
                              ) : (
                                <button
                                  type="button"
                                  className="projects-card-title"
                                  onClick={() => {
                                    if (!isTrashView) onOpenProject(project);
                                  }}
                                  title={project.name}
                                >
                                  {project.name}
                                </button>
                              )}

                              <div className="projects-card-row-right">
                                {folder && !activeFolder && !isTrashView && (
                                  <button
                                    type="button"
                                    className="projects-card-folder-tag"
                                    onClick={() => onSelectFolder(folder.id)}
                                  >
                                    {folder.name}
                                  </button>
                                )}

                                <ProjectCardMenu
                                  project={project}
                                  folders={folders}
                                  isTrashView={isTrashView}
                                  onOpen={() => onOpenProject(project)}
                                  onStartRename={() => startRename(project)}
                                  onDuplicate={() => onDuplicateProject(project.id)}
                                  onTogglePin={() => onTogglePinProject(project.id)}
                                  onMove={folderId => onMoveProject(project.id, folderId)}
                                  onTrash={() => onTrashProject(project.id)}
                                  onRestore={() => onRestoreProject(project.id)}
                                  onPermanentDelete={() =>
                                    onPermanentDeleteProject(project.id)
                                  }
                                />
                              </div>
                            </div>

                            <div className="projects-card-time tabular-nums">
                              <span>{formatRelativeTime(project.updatedAt)}</span>
                            </div>
                          </div>
                        </article>
                      );
                    })}
                  </div>
                ) : (
                  <div
                    ref={listRef}
                    className="projects-list"
                    {...listHover.handlers}
                  >
                    <FluidHoverHighlight hover={listHover} className="rounded-sm" />
                    {projects.map((project, idx) => {
                      const folder = project.folderId
                        ? folderMap.get(project.folderId)
                        : undefined;
                      return (
                        <div
                          key={project.id}
                          ref={el => listHover.registerItem(idx, el)}
                          className="projects-list-row"
                          draggable={!isTrashView}
                          onDragStart={event => handleCardDragStart(event, project.id)}
                        >
                          <button
                            type="button"
                            className="projects-list-row-main"
                            onClick={() => {
                              if (!isTrashView) onOpenProject(project);
                            }}
                          >
                            <div className="projects-list-thumb">
                              {project.thumbnail ? (
                                <img src={project.thumbnail} alt="" />
                              ) : (
                                <div className="projects-list-thumb-blank" />
                              )}
                            </div>
                            <span className="projects-list-name">{project.name}</span>
                            {project.pinned && (
                              <Pin size={12} className="projects-list-pin-icon" />
                            )}
                          </button>

                          <div className="projects-list-cols">
                            <span className="projects-list-folder">
                              {folder ? (
                                <button
                                  type="button"
                                  className="projects-card-folder-tag"
                                  onClick={() => onSelectFolder(folder.id)}
                                >
                                  {folder.name}
                                </button>
                              ) : (
                                <span className="projects-list-unfiled">未归类</span>
                              )}
                            </span>
                            <span className="projects-list-time tabular-nums">
                              {formatRelativeTime(project.updatedAt)}
                            </span>
                            <ProjectCardMenu
                              project={project}
                              folders={folders}
                              isTrashView={isTrashView}
                              onOpen={() => onOpenProject(project)}
                              onStartRename={() => startRename(project)}
                              onDuplicate={() => onDuplicateProject(project.id)}
                              onTogglePin={() => onTogglePinProject(project.id)}
                              onMove={folderId => onMoveProject(project.id, folderId)}
                              onTrash={() => onTrashProject(project.id)}
                              onRestore={() => onRestoreProject(project.id)}
                              onPermanentDelete={() =>
                                onPermanentDeleteProject(project.id)
                              }
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </>
            )}
          </section>
        </div>
      </ScrollArea>
    </main>
  );
}

interface ProjectCardMenuProps {
  project: ProjectItem;
  folders: ProjectFolder[];
  isTrashView: boolean;
  onOpen: () => void;
  onStartRename: () => void;
  onDuplicate: () => void;
  onTogglePin: () => void;
  onMove: (folderId: string | null) => void;
  onTrash: () => void;
  onRestore: () => void;
  onPermanentDelete: () => void;
}

function ProjectCardMenu({
  project,
  folders,
  isTrashView,
  onOpen,
  onStartRename,
  onDuplicate,
  onTogglePin,
  onMove,
  onTrash,
  onRestore,
  onPermanentDelete,
}: ProjectCardMenuProps) {
  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger asChild>
        <button
          type="button"
          className="projects-card-more"
          aria-label={`${project.name} 更多操作`}
        >
          <MoreHorizontal size={14} />
        </button>
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          className="projects-dropdown"
          align="end"
          sideOffset={6}
        >
          {isTrashView ? (
            <>
              <DropdownMenu.Item className="projects-dropdown-item" onSelect={onRestore}>
                <span className="projects-dropdown-icon">
                  <RotateCcw size={13} />
                </span>
                <span>恢复项目</span>
              </DropdownMenu.Item>
              <DropdownMenu.Separator className="projects-dropdown-sep" />
              <DropdownMenu.Item
                className="projects-dropdown-item is-danger"
                onSelect={onPermanentDelete}
              >
                <span className="projects-dropdown-icon">
                  <Trash2 size={13} />
                </span>
                <span>彻底删除</span>
              </DropdownMenu.Item>
            </>
          ) : (
            <>
              <DropdownMenu.Item className="projects-dropdown-item" onSelect={onOpen}>
                <span className="projects-dropdown-icon">
                  <LayoutGrid size={13} />
                </span>
                <span>进入画布</span>
              </DropdownMenu.Item>
              <DropdownMenu.Item
                className="projects-dropdown-item"
                onSelect={onTogglePin}
              >
                <span className="projects-dropdown-icon">
                  {project.pinned ? <PinOff size={13} /> : <Pin size={13} />}
                </span>
                <span>{project.pinned ? '取消固定' : '固定项目'}</span>
              </DropdownMenu.Item>
              <DropdownMenu.Item
                className="projects-dropdown-item"
                onSelect={onStartRename}
              >
                <span className="projects-dropdown-icon">
                  <PenLine size={13} />
                </span>
                <span>重命名</span>
              </DropdownMenu.Item>
              <DropdownMenu.Item
                className="projects-dropdown-item"
                onSelect={onDuplicate}
              >
                <span className="projects-dropdown-icon">
                  <Copy size={13} />
                </span>
                <span>创建副本</span>
              </DropdownMenu.Item>

              <DropdownMenu.Sub>
                <DropdownMenu.SubTrigger className="projects-dropdown-item">
                  <span className="projects-dropdown-icon">
                    <FolderInput size={13} />
                  </span>
                  <span>移动到文件夹</span>
                  <ChevronRight size={13} className="ml-auto opacity-60" />
                </DropdownMenu.SubTrigger>
                <DropdownMenu.Portal>
                  <DropdownMenu.SubContent
                    className="projects-dropdown"
                    sideOffset={12}
                    alignOffset={-6}
                  >
                    <DropdownMenu.Item
                      className={cn(
                        'projects-dropdown-item',
                        project.folderId === null && 'is-checked',
                      )}
                      onSelect={() => onMove(null)}
                    >
                      <span>未归类</span>
                    </DropdownMenu.Item>
                    {folders.length > 0 && (
                      <DropdownMenu.Separator className="projects-dropdown-sep" />
                    )}
                    {folders.map(folder => (
                      <DropdownMenu.Item
                        key={folder.id}
                        className={cn(
                          'projects-dropdown-item',
                          project.folderId === folder.id && 'is-checked',
                        )}
                        onSelect={() => onMove(folder.id)}
                      >
                        <span className="projects-dropdown-icon">
                          <Folder size={13} className="projects-folder-glyph" />
                        </span>
                        <span>{folder.name}</span>
                      </DropdownMenu.Item>
                    ))}
                  </DropdownMenu.SubContent>
                </DropdownMenu.Portal>
              </DropdownMenu.Sub>

              <DropdownMenu.Separator className="projects-dropdown-sep" />
              <DropdownMenu.Item
                className="projects-dropdown-item is-danger"
                onSelect={onTrash}
              >
                <span className="projects-dropdown-icon">
                  <Trash2 size={13} />
                </span>
                <span>移至回收站</span>
              </DropdownMenu.Item>
            </>
          )}
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}
