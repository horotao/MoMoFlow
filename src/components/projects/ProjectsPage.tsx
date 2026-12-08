import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, MotionConfig, motion, useReducedMotion } from 'motion/react';
import { X } from 'lucide-react';
import { ApiSettingsDialog } from '@/components/ApiSettingsDialog';
import { testApiConnection } from '@/components/apiSettings';
import { AnimatedToastStack } from '@/components/ui/AnimatedToastStack';
import { useAnimatedToastStack } from '@/components/ui/useAnimatedToastStack';
import { spring } from '@/lib/springs';
import type { ProjectLibrary } from '@/persistence/projectLibrary';
import './projects-page.css';
import { FolderDialog } from './FolderDialog';
import { ProjectsMain } from './ProjectsMain';
import { ProjectsSidebar } from './ProjectsSidebar';
import type {
  CanvasProject,
  NavSection,
  ProjectFilter,
  ProjectFolder,
  ProjectSort,
  ViewMode,
} from './types';

interface ProjectsPageProps {
  library: ProjectLibrary;
  onOpenProject: (project: CanvasProject) => Promise<void>;
  onProjectsSynced?: (projects: CanvasProject[]) => void;
}

export function ProjectsPage({
  library,
  onOpenProject,
  onProjectsSynced,
}: ProjectsPageProps) {
  const [folders, setFolders] = useState<ProjectFolder[]>([]);
  const [projects, setProjects] = useState<CanvasProject[]>([]);
  const [trashedProjects, setTrashedProjects] = useState<CanvasProject[]>([]);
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

  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [apiSettingsOpen, setApiSettingsOpen] = useState(false);
  const reduceMotion = useReducedMotion() ?? false;

  const searchInputRef = useRef<HTMLInputElement>(null);
  const { toasts, showToast, dismissToast, pause, resume } = useAnimatedToastStack();

  const notify = useCallback(
    (title: string, description?: string, status: 'info' | 'error' = 'info') => {
      showToast({
        title,
        description,
        status,
        duration: 3200,
      });
    },
    [showToast],
  );

  const reload = useCallback(async () => {
    const workspace = await library.listWorkspace();
    setProjects(workspace.projects);
    setTrashedProjects(workspace.trashed);
    setFolders(workspace.folders);
    onProjectsSynced?.(workspace.projects);
  }, [library, onProjectsSynced]);

  useEffect(() => {
    void reload().catch(cause =>
      notify('无法加载项目列表', cause instanceof Error ? cause.message : undefined, 'error'),
    );
  }, [reload, notify]);

  const handleCreateProject = useCallback(
    async (folderId: string | null = activeFolderId) => {
      try {
        const created = await library.create(undefined, folderId);
        await reload();
        await onOpenProject(created);
      } catch (cause) {
        notify('无法新建项目', cause instanceof Error ? cause.message : undefined, 'error');
      }
    },
    [activeFolderId, library, notify, onOpenProject, reload],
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

      if (event.key === 'Escape' && shortcutsOpen) {
        setShortcutsOpen(false);
        return;
      }

      if (!inInput && !event.metaKey && !event.ctrlKey && !event.altKey) {
        if (
          event.key.toLowerCase() === 'n' &&
          !folderDialog.open &&
          !shortcutsOpen &&
          !apiSettingsOpen
        ) {
          event.preventDefault();
          void handleCreateProject();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [apiSettingsOpen, folderDialog.open, handleCreateProject, shortcutsOpen]);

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

    let list = projects;

    if (activeFolderId) {
      list = list.filter(p => p.folderId === activeFolderId);
    } else if (filter === 'pinned') {
      list = list.filter(p => Boolean(p.pinned));
    } else if (filter === 'unfiled') {
      list = list.filter(p => !p.folderId);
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
      sorted.sort((a, b) => (b.createdAt ?? b.updatedAt) - (a.createdAt ?? a.updatedAt));
    } else {
      sorted.sort((a, b) => {
        if (Boolean(a.pinned) !== Boolean(b.pinned)) return a.pinned ? -1 : 1;
        return b.updatedAt - a.updatedAt;
      });
    }
    return sorted;
  }, [
    activeFolderId,
    activeSection,
    filter,
    folders,
    projects,
    searchQuery,
    sort,
    trashedProjects,
  ]);

  const handleOpen = async (project: CanvasProject) => {
    try {
      await onOpenProject(project);
    } catch (cause) {
      notify('无法打开画布', cause instanceof Error ? cause.message : undefined, 'error');
    }
  };

  const handleRenameProject = async (projectId: string, name: string) => {
    try {
      await library.rename(projectId, name);
      await reload();
    } catch (cause) {
      notify('重命名失败', cause instanceof Error ? cause.message : undefined, 'error');
    }
  };

  const handleDuplicateProject = async (projectId: string) => {
    try {
      const copy = await library.duplicate(projectId);
      await reload();
      if (copy) notify(`已创建副本「${copy.name}」`);
    } catch (cause) {
      notify('复制项目失败', cause instanceof Error ? cause.message : undefined, 'error');
    }
  };

  const handleTogglePinProject = async (projectId: string) => {
    const target = projects.find(p => p.id === projectId);
    if (!target) return;
    try {
      await library.updateMeta(projectId, { pinned: !target.pinned });
      await reload();
    } catch (cause) {
      notify('更新固定状态失败', cause instanceof Error ? cause.message : undefined, 'error');
    }
  };

  const handleMoveProject = async (projectId: string, folderId: string | null) => {
    const folder = folders.find(f => f.id === folderId);
    try {
      await library.updateMeta(projectId, { folderId });
      await reload();
      notify(folder ? `已移入文件夹「${folder.name}」` : '已移出文件夹（未归类）');
    } catch (cause) {
      notify('移动项目失败', cause instanceof Error ? cause.message : undefined, 'error');
    }
  };

  const handleTrashProject = async (projectId: string) => {
    const target = projects.find(p => p.id === projectId);
    try {
      await library.remove(projectId);
      await reload();
      if (target) notify(`已将「${target.name}」移至回收站`, '可在左下角回收站恢复');
    } catch (cause) {
      notify(
        cause instanceof Error ? cause.message : '无法删除项目',
        undefined,
        'error',
      );
    }
  };

  const handleRestoreProject = async (projectId: string) => {
    const target = trashedProjects.find(p => p.id === projectId);
    try {
      await library.restoreProject(projectId);
      await reload();
      if (target) notify(`已恢复「${target.name}」`);
    } catch (cause) {
      notify('恢复项目失败', cause instanceof Error ? cause.message : undefined, 'error');
    }
  };

  const handlePermanentDeleteProject = async (projectId: string) => {
    try {
      await library.permanentDelete(projectId);
      await reload();
      notify('已彻底删除项目');
    } catch (cause) {
      notify('删除失败', cause instanceof Error ? cause.message : undefined, 'error');
    }
  };

  const handleEmptyTrash = async () => {
    try {
      await library.emptyTrash();
      await reload();
      notify('回收站已清空');
    } catch (cause) {
      notify('清空回收站失败', cause instanceof Error ? cause.message : undefined, 'error');
    }
  };

  const handleSubmitFolder = async (name: string) => {
    if (!folderDialog.open) return;
    try {
      if (folderDialog.mode === 'create') {
        const created: ProjectFolder = {
          id: `folder-${Date.now()}`,
          name,
          createdAt: Date.now(),
        };
        await library.saveFolders([...folders, created]);
        await reload();
        notify(`已创建文件夹「${name}」`);
      } else {
        const targetId = folderDialog.folder.id;
        await library.saveFolders(
          folders.map(f => (f.id === targetId ? { ...f, name } : f)),
        );
        await reload();
        notify(`已重命名文件夹为「${name}」`);
      }
      setFolderDialog({ open: false });
    } catch (cause) {
      notify('保存文件夹失败', cause instanceof Error ? cause.message : undefined, 'error');
    }
  };

  const handleDeleteFolder = async (folderId: string) => {
    const target = folders.find(f => f.id === folderId);
    try {
      await library.deleteFolder(folderId);
      if (activeFolderId === folderId) setActiveFolderId(null);
      await reload();
      if (target) notify(`已删除文件夹「${target.name}」`, '内部项目已自动保留至“未归类”');
    } catch (cause) {
      notify('删除文件夹失败', cause instanceof Error ? cause.message : undefined, 'error');
    }
  };

  const handleExportWorkspace = () => {
    const payload = JSON.stringify({ folders, projects, trashedProjects }, null, 2);
    const blob = new Blob([payload], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = 'momoflow-projects-index.json';
    anchor.click();
    URL.revokeObjectURL(url);
    notify('已导出项目索引备份');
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
          onCreateProject={() => void handleCreateProject()}
          onOpenProject={project => void handleOpen(project)}
          onFocusSearch={() => {
            setActiveSection('projects');
            searchInputRef.current?.focus();
          }}
          onExportWorkspace={handleExportWorkspace}
          onOpenShortcuts={() => setShortcutsOpen(true)}
          onOpenSettings={() => setApiSettingsOpen(true)}
        />

        <ProjectsMain
          activeSection={activeSection}
          activeFolder={activeFolder}
          folders={folders}
          projects={visibleProjects}
          allActiveProjects={projects}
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
          onCreateProject={folderId => void handleCreateProject(folderId)}
          onOpenProject={project => void handleOpen(project)}
          onRenameProject={(id, name) => void handleRenameProject(id, name)}
          onDuplicateProject={id => void handleDuplicateProject(id)}
          onTogglePinProject={id => void handleTogglePinProject(id)}
          onMoveProject={(id, folderId) => void handleMoveProject(id, folderId)}
          onTrashProject={id => void handleTrashProject(id)}
          onRestoreProject={id => void handleRestoreProject(id)}
          onPermanentDeleteProject={id => void handlePermanentDeleteProject(id)}
          onEmptyTrash={() => void handleEmptyTrash()}
          onCreateFolder={() => setFolderDialog({ open: true, mode: 'create' })}
          onEditFolder={folder =>
            setFolderDialog({ open: true, mode: 'rename', folder })
          }
          onDeleteFolder={id => void handleDeleteFolder(id)}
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
          onSubmit={name => void handleSubmitFolder(name)}
        />

        <AnimatePresence>
          {shortcutsOpen && (
            <motion.div
              className="projects-modal-backdrop"
              role="presentation"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0, transition: spring.moderate.exit }}
              transition={spring.moderate.exit}
              onPointerDown={event => {
                if (event.target === event.currentTarget) setShortcutsOpen(false);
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
                  <h2 className="projects-modal-title">快捷键说明</h2>
                  <button
                    type="button"
                    className="projects-icon-btn"
                    onClick={() => setShortcutsOpen(false)}
                    aria-label="关闭"
                  >
                    <X size={15} />
                  </button>
                </div>
                <div className="projects-modal-body">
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
                </div>
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>

        <ApiSettingsDialog
          open={apiSettingsOpen}
          onClose={() => setApiSettingsOpen(false)}
          onTestConnection={testApiConnection}
        />

        <AnimatedToastStack
          toasts={toasts}
          onDismiss={dismissToast}
          onPause={pause}
          onResume={resume}
          fixed
          position="top-center"
          className="top-8"
        />
      </div>
    </MotionConfig>
  );
}
