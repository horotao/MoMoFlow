import type { CanvasProject, ProjectFolder } from '@/persistence/projectLibrary';

export type { CanvasProject, ProjectFolder };

export type NavSection = 'projects' | 'home' | 'library' | 'trash';
export type ProjectFilter = 'all' | 'pinned' | 'unfiled';
export type ProjectSort = 'updated' | 'name' | 'created';
export type ViewMode = 'grid' | 'list';

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

export function formatRelativeTime(timestamp: number, now = Date.now()): string {
  if (!timestamp) return '尚未编辑';
  const diff = Math.max(0, now - timestamp);
  if (diff < MINUTE) return '刚刚编辑';
  if (diff < HOUR) return `${Math.floor(diff / MINUTE)} 分钟前编辑`;
  if (diff < DAY) return `${Math.floor(diff / HOUR)} 小时前编辑`;
  const days = Math.floor(diff / DAY);
  if (days === 1) return '昨天编辑';
  if (days < 7) return `${days} 天前编辑`;
  const date = new Date(timestamp);
  return `${date.getMonth() + 1} 月 ${date.getDate()} 日编辑`;
}

export function projectPreviewUrl(project: CanvasProject): string | undefined {
  return project.cover || project.thumbnail;
}
