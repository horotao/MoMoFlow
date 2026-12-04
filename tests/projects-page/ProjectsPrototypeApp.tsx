import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, MotionConfig, motion, useReducedMotion } from 'motion/react';
import { X } from 'lucide-react';
import { AnimatedToastStack } from '@/components/ui/AnimatedToastStack';
import { useAnimatedToastStack } from '@/components/ui/useAnimatedToastStack';
import { spring } from '@/lib/springs';
import {
  INITIAL_FOLDERS,
  INITIAL_PROJECTS,
  type NavSection,
  type ProjectFilter,
  type ProjectFolder,
  type ProjectItem,
  type ProjectSort,
  type ViewMode,
} from './data';
import { FolderDialog } from './FolderDialog';
import { ProjectsMain } from './ProjectsMain';
import { ProjectsSidebar } from './ProjectsSidebar';

export function ProjectsPrototypeApp() {
  const [folders, setFolders] = useState<ProjectFolder[]>(INITIAL_FOLDERS);
  const [projects, setProjects] = useState<ProjectItem[]>(INITIAL_PROJECTS);
  const [activeSection, setActiveSection] = useState<NavSection>('projects');
  const [activeFolderId, setActiveFolderId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [filter, setFilter] = useState<ProjectFilter>('all');
  const [sort, setSort] = useState<ProjectSort>('updated');
  const [viewMode, setViewMode] = useState<ViewMode>('grid');

  const [folderDialog, setFolderDialog] = useState<
    | { open: false }
    | { open: true; mode: 'create' }
    | { open: true; mode: 'rename'; folder: ProjectFolder }
  >({ open: false });

  const [infoModal, setInfoModal] = useState<'shortcuts' | 'settings' | null>(null);
  const reduceMotion = useReducedMotion() ?? false;

  const searchInputRef = useRef<HTMLInputElement>(null);
  const { toasts, showToast, dismissToast } = useAnimatedToastStack();

  const notify = useCallback(
    (title: string, description?: string) => {
      showToast({
        title,
        description,
        status: 'info',
        duration: 3200,
      });
    },
    [showToast],
  );

  const handleCreateProject = useCallback(
    (folderId: string | null = activeFolderId) => {
      const now = Date.now();
      const index = projects.filter(p => !p.deletedAt).length + 1;
      const created: ProjectItem = {
        id: `proj-${now}`,
        name: `未命名项目 ${index}`,
        folderId,
        nodeCount: 1,
        updatedAt: now,
        createdAt: now,
      };
      setProjects(prev => [created, ...prev]);
      setActiveSection('projects');
      notify(`已创建「${created.name}」`, '隔离设计原型：点击卡片可模拟进入画布');
    },
    [activeFolderId, notify, projects],
  );

  // Global keyboard shortcuts: Cmd/Ctrl+K search, N new project
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const inInput =
        target instanceof HTMLInputElement ||
        target instanceof HTMLTextAreaElement ||
        target?.isContentEditable;

      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setActiveSection('projects');
        searchInputRef.current?.focus();
        searchInputRef.current?.select();
        return;
      }

      if (event.key === 'Escape' && infoModal) {
        setInfoModal(null);
        return;
      }

      if (!inInput && !event.metaKey && !event.ctrlKey && !event.altKey) {
        if (event.key.toLowerCase() === 'n' && !folderDialog.open && !infoModal) {
          event.preventDefault();
          handleCreateProject();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [folderDialog.open, handleCreateProject, infoModal]);

  const activeProjects = useMemo(
    () => projects.filter(p => !p.deletedAt),
    [projects],
  );

  const trashedProjects = useMemo(
    () => projects.filter(p => Boolean(p.deletedAt)),
    [projects],
  );

  const activeFolder = useMemo(
    () => folders.find(f => f.id === activeFolderId) ?? null,
    [activeFolderId, folders],
  );

  const visibleProjects = useMemo(() => {
    if (activeSection === 'trash') {
      return [...trashedProjects].sort(
        (a, b) => (b.deletedAt ?? 0) - (a.deletedAt ?? 0),
      );
    }

    let list = activeProjects;

    if (activeFolderId) {
      list = list.filter(p => p.folderId === activeFolderId);
    } else if (filter === 'pinned') {
      list = list.filter(p => Boolean(p.pinned));
    } else if (filter === 'unfiled') {
      list = list.filter(p => p.folderId === null);
    }

    const q = searchQuery.trim().toLowerCase();
    if (q) {
      const folderNameById = new Map(folders.map(f => [f.id, f.name.toLowerCase()]));
      list = list.filter(p => {
        const folderName = p.folderId ? (folderNameById.get(p.folderId) ?? '') : '';
        return p.name.toLowerCase().includes(q) || folderName.includes(q);
      });
    }

    const sorted = [...list];
    if (sort === 'name') {
      sorted.sort((a, b) => a.name.localeCompare(b.name, 'zh-CN'));
    } else if (sort === 'created') {
      sorted.sort((a, b) => b.createdAt - a.createdAt);
    } else {
      sorted.sort((a, b) => {
        if (Boolean(a.pinned) !== Boolean(b.pinned)) return a.pinned ? -1 : 1;
        return b.updatedAt - a.updatedAt;
      });
    }
    return sorted;
  }, [
    activeFolderId,
    activeProjects,
    activeSection,
    filter,
    folders,
    searchQuery,
    sort,
    trashedProjects,
  ]);

  const handleOpenProject = (project: ProjectItem) => {
    setProjects(prev =>
      prev.map(p => (p.id === project.id ? { ...p, updatedAt: Date.now() } : p)),
    );
    notify(`进入画布「${project.name}」`, '隔离环境仅模拟打开动作，未连接正式画布');
  };

  const handleRenameProject = (projectId: string, name: string) => {
    setProjects(prev =>
      prev.map(p => (p.id === projectId ? { ...p, name, updatedAt: Date.now() } : p)),
    );
  };

  const handleDuplicateProject = (projectId: string) => {
    const source = projects.find(p => p.id === projectId);
    if (!source) return;
    const now = Date.now();
    const copy: ProjectItem = {
      ...source,
      id: `proj-${now}`,
      name: `${source.name} 副本`,
      updatedAt: now,
      createdAt: now,
      pinned: false,
    };
    setProjects(prev => [copy, ...prev]);
    notify(`已创建副本「${copy.name}」`);
  };

  const handleTogglePinProject = (projectId: string) => {
    setProjects(prev =>
      prev.map(p => (p.id === projectId ? { ...p, pinned: !p.pinned } : p)),
    );
  };

  const handleMoveProject = (projectId: string, folderId: string | null) => {
    const folder = folders.find(f => f.id === folderId);
    setProjects(prev =>
      prev.map(p => (p.id === projectId ? { ...p, folderId } : p)),
    );
    notify(folder ? `已移入文件夹「${folder.name}」` : '已移出文件夹（未归类）');
  };

  const handleTrashProject = (projectId: string) => {
    const target = projects.find(p => p.id === projectId);
    setProjects(prev =>
      prev.map(p => (p.id === projectId ? { ...p, deletedAt: Date.now() } : p)),
    );
    if (target) notify(`已将「${target.name}」移至回收站`, '可在左下角回收站恢复');
  };

  const handleRestoreProject = (projectId: string) => {
    const target = projects.find(p => p.id === projectId);
    setProjects(prev =>
      prev.map(p => (p.id === projectId ? { ...p, deletedAt: undefined } : p)),
    );
    if (target) notify(`已恢复「${target.name}」`);
  };

  const handlePermanentDeleteProject = (projectId: string) => {
    setProjects(prev => prev.filter(p => p.id !== projectId));
    notify('已彻底删除项目');
  };

  const handleEmptyTrash = () => {
    setProjects(prev => prev.filter(p => !p.deletedAt));
    notify('回收站已清空');
  };

  const handleSubmitFolder = (name: string) => {
    if (!folderDialog.open) return;
    if (folderDialog.mode === 'create') {
      const created: ProjectFolder = {
        id: `folder-${Date.now()}`,
        name,
        color: 'neutral',
        createdAt: Date.now(),
      };
      setFolders(prev => [...prev, created]);
      notify(`已创建文件夹「${name}」`);
    } else {
      const targetId = folderDialog.folder.id;
      setFolders(prev =>
        prev.map(f => (f.id === targetId ? { ...f, name } : f)),
      );
      notify(`已重命名文件夹为「${name}」`);
    }
    setFolderDialog({ open: false });
  };

  const handleDeleteFolder = (folderId: string) => {
    const target = folders.find(f => f.id === folderId);
    setFolders(prev => prev.filter(f => f.id !== folderId));
    setProjects(prev =>
      prev.map(p => (p.folderId === folderId ? { ...p, folderId: null } : p)),
    );
    if (activeFolderId === folderId) setActiveFolderId(null);
    if (target) notify(`已删除文件夹「${target.name}」`, '内部项目已自动保留至“未归类”');
  };

  const handleExportWorkspace = () => {
    const payload = JSON.stringify({ folders, projects }, null, 2);
    const blob = new Blob([payload], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = 'momoflow-workspace-backup.json';
    anchor.click();
    URL.revokeObjectURL(url);
    notify('已导出工作区 JSON 备份');
  };

  return (
    <MotionConfig reducedMotion="user">
      <div className="projects-shell">
        <ProjectsSidebar
          activeSection={activeSection}
          activeFolderId={activeFolderId}
          folders={folders}
          projects={projects}
          trashedCount={trashedProjects.length}
          onSelectSection={setActiveSection}
          onSelectFolder={setActiveFolderId}
          onCreateProject={() => handleCreateProject()}
          onOpenProject={handleOpenProject}
          onFocusSearch={() => {
            setActiveSection('projects');
            searchInputRef.current?.focus();
          }}
          onExportWorkspace={handleExportWorkspace}
          onOpenShortcuts={() => setInfoModal('shortcuts')}
          onOpenSettings={() => setInfoModal('settings')}
        />

        <ProjectsMain
          activeSection={activeSection}
          activeFolder={activeFolder}
          folders={folders}
          projects={visibleProjects}
          allActiveProjects={activeProjects}
          trashedProjects={trashedProjects}
          searchQuery={searchQuery}
          filter={filter}
          sort={sort}
          viewMode={viewMode}
          searchInputRef={searchInputRef}
          onSearchChange={setSearchQuery}
          onFilterChange={setFilter}
          onSortChange={setSort}
          onViewModeChange={setViewMode}
          onSelectFolder={setActiveFolderId}
          onCreateProject={handleCreateProject}
          onOpenProject={handleOpenProject}
          onRenameProject={handleRenameProject}
          onDuplicateProject={handleDuplicateProject}
          onTogglePinProject={handleTogglePinProject}
          onMoveProject={handleMoveProject}
          onTrashProject={handleTrashProject}
          onRestoreProject={handleRestoreProject}
          onPermanentDeleteProject={handlePermanentDeleteProject}
          onEmptyTrash={handleEmptyTrash}
          onCreateFolder={() => setFolderDialog({ open: true, mode: 'create' })}
          onEditFolder={folder =>
            setFolderDialog({ open: true, mode: 'rename', folder })
          }
          onDeleteFolder={handleDeleteFolder}
        />

        <FolderDialog
          open={folderDialog.open}
          mode={folderDialog.open ? folderDialog.mode : 'create'}
          initialName={
            folderDialog.open && folderDialog.mode === 'rename'
              ? folderDialog.folder.name
              : ''
          }
          onClose={() => setFolderDialog({ open: false })}
          onSubmit={handleSubmitFolder}
        />

        <AnimatePresence>
          {infoModal && (
            <motion.div
              className="projects-modal-backdrop"
              role="presentation"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0, transition: spring.moderate.exit }}
              transition={spring.moderate.exit}
              onPointerDown={event => {
                if (event.target === event.currentTarget) setInfoModal(null);
              }}
            >
              <motion.div
                className="projects-modal"
                role="dialog"
                aria-modal="true"
                initial={{
                  opacity: 0,
                  transform: reduceMotion ? 'scale(1)' : 'scale(0.96)',
                }}
                animate={{ opacity: 1, transform: 'scale(1)' }}
                exit={{
                  opacity: 0,
                  transform: reduceMotion ? 'scale(1)' : 'scale(0.97)',
                  transition: spring.moderate.exit,
                }}
                transition={spring.moderate}
              >
                <div className="projects-modal-header">
                  <h2 className="projects-modal-title">
                    {infoModal === 'shortcuts' ? '快捷键说明' : '本地工作区与 API 状态'}
                  </h2>
                  <button
                    type="button"
                    className="projects-icon-btn"
                    onClick={() => setInfoModal(null)}
                    aria-label="关闭"
                  >
                    <X size={15} />
                  </button>
                </div>
                <div className="projects-modal-body">
                  {infoModal === 'shortcuts' ? (
                    <div className="projects-shortcut-list">
                      <div className="projects-shortcut-row">
                        <span>聚焦搜索项目或文件夹</span>
                        <kbd className="projects-kbd">⌘K</kbd>
                      </div>
                      <div className="projects-shortcut-row">
                        <span>新建画布项目</span>
                        <kbd className="projects-kbd">N</kbd>
                      </div>
                      <div className="projects-shortcut-row">
                        <span>关闭弹窗 / 取消编辑</span>
                        <kbd className="projects-kbd">Esc</kbd>
                      </div>
                    </div>
                  ) : (
                    <div className="projects-shortcut-list">
                      <div className="projects-shortcut-row">
                        <span>持久化存储</span>
                        <span className="text-foreground">IndexedDB · 本地自动保存</span>
                      </div>
                      <div className="projects-shortcut-row">
                        <span>画布项目数</span>
                        <span className="text-foreground tabular-nums">
                          {activeProjects.length} 个活跃 / {trashedProjects.length} 个回收站
                        </span>
                      </div>
                      <div className="projects-shortcut-row">
                        <span>模型引擎配置</span>
                        <span className="text-state-success-text">API Key 已就绪</span>
                      </div>
                    </div>
                  )}
                </div>
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>

        <AnimatedToastStack
          toasts={toasts}
          onDismiss={dismissToast}
          fixed
          position="top-center"
          className="top-8"
        />
      </div>
    </MotionConfig>
  );
}
