import { useRef, useState, type MouseEvent } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  BookOpen,
  ChevronRight,
  Download,
  Folder,
  Home,
  Keyboard,
  LayoutGrid,
  PenLine,
  Pin,
  Plus,
  Search,
  Settings,
  Trash2,
} from 'lucide-react';
import { FluidHoverHighlight } from '@/components/fluid-hover-highlight';
import { ScrollArea } from '@/components/ui/scroll-area';
import { useFluidHover } from '@/hooks/use-fluid-hover';
import { spring } from '@/lib/springs';
import { cn } from '@/lib/utils';
import {
  formatRelativeTime,
  type NavSection,
  type ProjectFolder,
  type ProjectItem,
} from './data';

interface ProjectsSidebarProps {
  activeSection: NavSection;
  activeFolderId: string | null;
  folders: ProjectFolder[];
  projects: ProjectItem[];
  trashedCount: number;
  onSelectSection: (section: NavSection) => void;
  onSelectFolder: (folderId: string | null) => void;
  onCreateProject: () => void;
  onOpenProject: (project: ProjectItem) => void;
  onFocusSearch: () => void;
  onExportWorkspace: () => void;
  onOpenShortcuts: () => void;
  onOpenSettings: () => void;
}

const PRIMARY_NAV: { id: NavSection; label: string; icon: typeof Home }[] = [
  { id: 'home', label: '首页', icon: Home },
  { id: 'projects', label: '项目', icon: LayoutGrid },
  { id: 'library', label: '文件资料库', icon: BookOpen },
];

interface RecentPreviewState {
  project: ProjectItem;
  top: number;
  left: number;
}

export function ProjectsSidebar({
  activeSection,
  activeFolderId,
  folders,
  projects,
  trashedCount,
  onSelectSection,
  onSelectFolder,
  onCreateProject,
  onOpenProject,
  onFocusSearch,
  onExportWorkspace,
  onOpenShortcuts,
  onOpenSettings,
}: ProjectsSidebarProps) {
  const sidebarRef = useRef<HTMLElement>(null);
  const navContainerRef = useRef<HTMLDivElement>(null);
  const pinnedContainerRef = useRef<HTMLDivElement>(null);
  const recentContainerRef = useRef<HTMLDivElement>(null);

  const navHover = useFluidHover(navContainerRef, { axis: 'y', gapClick: false });
  const pinnedHover = useFluidHover(pinnedContainerRef, { axis: 'y', gapClick: false });
  const recentHover = useFluidHover(recentContainerRef, { axis: 'y', gapClick: false });

  const [pinnedExpanded, setPinnedExpanded] = useState(true);
  const [recentPreview, setRecentPreview] = useState<RecentPreviewState | null>(null);
  const reduceMotion = useReducedMotion() ?? false;

  const activeProjects = projects.filter(p => !p.deletedAt);
  const pinnedProjects = activeProjects.filter(p => p.pinned);
  const recentProjects = [...activeProjects]
    .sort((a, b) => b.updatedAt - a.updatedAt)
    .slice(0, 5);

  const folderMap = new Map(folders.map(f => [f.id, f]));

  const canHoverPreview = () =>
    typeof window !== 'undefined' &&
    window.matchMedia('(hover: hover) and (pointer: fine)').matches;

  const showPreview = (project: ProjectItem, target: HTMLElement) => {
    const rowRect = target.getBoundingClientRect();
    const sidebarRect = sidebarRef.current?.getBoundingClientRect();
    const previewHeight = 196;
    const clampedTop = Math.min(
      Math.max(16, rowRect.top + rowRect.height / 2 - previewHeight / 2),
      window.innerHeight - previewHeight - 16,
    );
    setRecentPreview({
      project,
      top: clampedTop,
      left: (sidebarRect?.right ?? rowRect.right) + 12,
    });
  };

  const handleRecentMouseEnter = (project: ProjectItem, event: MouseEvent<HTMLButtonElement>) => {
    if (!canHoverPreview()) return;
    showPreview(project, event.currentTarget);
  };

  return (
    <aside ref={sidebarRef} className="projects-sidebar" aria-label="侧边导航">
      {/* Top: Brand Title + Quick Actions */}
      <div className="projects-sidebar-top">
        <button
          type="button"
          className="projects-brand-button"
          onClick={() => {
            onSelectSection('projects');
            onSelectFolder(null);
          }}
        >
          <span className="projects-brand-name">MoMoFlow</span>
        </button>

        <div className="projects-sidebar-top-actions">
          <button
            type="button"
            className="projects-icon-btn"
            onClick={onFocusSearch}
            title="搜索项目 (⌘K)"
            aria-label="搜索项目"
          >
            <Search size={16} />
          </button>
          <button
            type="button"
            className="projects-icon-btn"
            onClick={onCreateProject}
            title="新建项目"
            aria-label="新建项目"
          >
            <Plus size={16} />
          </button>
        </div>
      </div>

      {/* Quick Create Entry */}
      <div className="projects-sidebar-quick">
        <button
          type="button"
          className="projects-sidebar-create-btn"
          onClick={onCreateProject}
        >
          <Plus size={16} />
          <span>新建项目</span>
          <kbd className="projects-kbd">N</kbd>
        </button>
      </div>

      {/* Scrollable Navigation Body */}
      <ScrollArea
        className="projects-sidebar-scroll"
        viewportClassName="fluid-scroll-fade projects-sidebar-scroll-viewport"
      >
        <div className="projects-sidebar-sections">
          {/* Primary Nav */}
          <div
            ref={navContainerRef}
            className="projects-nav-group"
            {...navHover.handlers}
          >
            <FluidHoverHighlight hover={navHover} className="rounded-sm" />

            {PRIMARY_NAV.map((item, idx) => {
              const Icon = item.icon;
              const isActive = activeSection === item.id && activeFolderId === null;
              return (
                <button
                  key={item.id}
                  ref={el => navHover.registerItem(idx, el)}
                  type="button"
                  className={cn('projects-nav-row', isActive && 'is-active')}
                  onClick={() => {
                    onSelectSection(item.id);
                    onSelectFolder(null);
                  }}
                >
                  <Icon size={16} className="projects-nav-icon" />
                  <span className="projects-nav-label">{item.label}</span>
                  {item.id === 'projects' && (
                    <span className="projects-nav-count tabular-nums">
                      {activeProjects.length}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {/* Pinned Projects with Hover Thumbnail Preview */}
          {pinnedProjects.length > 0 && (
            <div className="projects-sidebar-block">
              <button
                type="button"
                className="projects-sidebar-section-toggle"
                onClick={() => {
                  setPinnedExpanded(prev => !prev);
                  setRecentPreview(null);
                }}
                aria-expanded={pinnedExpanded}
              >
                <span className="projects-sidebar-section-title">已固定</span>
                <ChevronRight
                  size={14}
                  className={cn(
                    'projects-sidebar-chevron',
                    pinnedExpanded && 'is-expanded',
                  )}
                />
              </button>
              {pinnedExpanded && (
                <div
                  ref={pinnedContainerRef}
                  className="projects-nav-group"
                  {...pinnedHover.handlers}
                  onMouseLeave={() => {
                    pinnedHover.handlers.onMouseLeave();
                    setRecentPreview(null);
                  }}
                >
                  <FluidHoverHighlight hover={pinnedHover} className="rounded-sm" />
                  {pinnedProjects.map((project, idx) => (
                    <button
                      key={project.id}
                      ref={el => pinnedHover.registerItem(idx, el)}
                      type="button"
                      className="projects-nav-row"
                      onClick={() => onOpenProject(project)}
                      onMouseEnter={event => handleRecentMouseEnter(project, event)}
                      onFocus={event => showPreview(project, event.currentTarget)}
                      onBlur={() => setRecentPreview(null)}
                    >
                      <Pin size={15} className="projects-nav-icon" />
                      <span className="projects-nav-label">{project.name}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Recents List with Hover Thumbnail Preview */}
          <div className="projects-sidebar-block">
            <div className="projects-sidebar-section-header">
              <span className="projects-sidebar-section-title">最近编辑</span>
            </div>
            <div
              ref={recentContainerRef}
              className="projects-nav-group"
              {...recentHover.handlers}
              onMouseLeave={() => {
                recentHover.handlers.onMouseLeave();
                setRecentPreview(null);
              }}
            >
              <FluidHoverHighlight hover={recentHover} className="rounded-sm" />
              {recentProjects.map((project, idx) => {
                const folder = project.folderId ? folderMap.get(project.folderId) : undefined;
                return (
                  <button
                    key={project.id}
                    ref={el => recentHover.registerItem(idx, el)}
                    type="button"
                    className="projects-nav-row is-recent"
                    onClick={() => onOpenProject(project)}
                    onMouseEnter={event => handleRecentMouseEnter(project, event)}
                    onFocus={event => showPreview(project, event.currentTarget)}
                    onBlur={() => setRecentPreview(null)}
                  >
                    <PenLine size={15} className="projects-nav-icon" />
                    <span className="projects-nav-label">{project.name}</span>
                    {folder && (
                      <span className="projects-recent-tag">
                        <Folder size={11} className="projects-recent-tag-icon" />
                        <span className="projects-recent-tag-label">{folder.name}</span>
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </ScrollArea>

      {/* Bottom: Minimal Utility Toolbar */}
      <div className="projects-sidebar-footer">
        <div className="projects-footer-bar">
          <button
            type="button"
            className={cn(
              'projects-footer-trash',
              activeSection === 'trash' && 'is-active',
            )}
            onClick={() => {
              onSelectSection('trash');
              onSelectFolder(null);
            }}
          >
            <Trash2 size={16} />
            <span>回收站</span>
            {trashedCount > 0 && (
              <span className="projects-nav-count tabular-nums">{trashedCount}</span>
            )}
          </button>

          <div className="projects-footer-icons">
            <button
              type="button"
              className="projects-icon-btn"
              onClick={onExportWorkspace}
              title="导出工作区备份 (JSON)"
              aria-label="导出工作区备份"
            >
              <Download size={16} />
            </button>
            <button
              type="button"
              className="projects-icon-btn"
              onClick={onOpenShortcuts}
              title="快捷键说明"
              aria-label="快捷键说明"
            >
              <Keyboard size={16} />
            </button>
            <button
              type="button"
              className="projects-icon-btn"
              onClick={onOpenSettings}
              title="API 与偏好设置"
              aria-label="API 与偏好设置"
            >
              <Settings size={16} />
            </button>
          </div>
        </div>
      </div>

      {/* Persistent Floating Thumbnail Preview with Damped Vertical Glide */}
      {typeof document !== 'undefined' &&
        createPortal(
          <AnimatePresence>
            {recentPreview && (
              <motion.div
                key="recent-preview-shell"
                className="projects-recent-preview"
                style={{ top: 0, left: recentPreview.left }}
                initial={{
                  opacity: 0,
                  transform: reduceMotion
                    ? `translate3d(0, ${recentPreview.top}px, 0)`
                    : `translate3d(-6px, ${recentPreview.top}px, 0) scale(0.95)`,
                }}
                animate={{
                  opacity: 1,
                  transform: `translate3d(0px, ${recentPreview.top}px, 0) scale(1)`,
                }}
                exit={{
                  opacity: 0,
                  transform: reduceMotion
                    ? `translate3d(0, ${recentPreview.top}px, 0)`
                    : `translate3d(-4px, ${recentPreview.top}px, 0) scale(0.97)`,
                  transition: spring.fast.exit,
                }}
                transition={{
                  transform: reduceMotion
                    ? { duration: 0 }
                    : { type: 'spring', duration: spring.slow.duration, bounce: 0 },
                  opacity: spring.moderate.exit,
                }}
                aria-hidden="true"
              >
                <div className="projects-recent-preview-thumb">
                  <AnimatePresence mode="popLayout" initial={false}>
                    <motion.div
                      key={recentPreview.project.id}
                      className="projects-recent-preview-media"
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      exit={{ opacity: 0, transition: spring.fast.exit }}
                      transition={spring.moderate.exit}
                    >
                      {recentPreview.project.thumbnail ? (
                        <img src={recentPreview.project.thumbnail} alt="" />
                      ) : (
                        <div className="projects-recent-preview-blank" />
                      )}
                    </motion.div>
                  </AnimatePresence>
                </div>
                <div className="projects-recent-preview-meta">
                  <span className="projects-recent-preview-title">
                    {recentPreview.project.name}
                  </span>
                  <span className="projects-recent-preview-time tabular-nums">
                    {formatRelativeTime(recentPreview.project.updatedAt)}
                  </span>
                </div>
              </motion.div>
            )}
          </AnimatePresence>,
          document.body,
        )}
    </aside>
  );
}
