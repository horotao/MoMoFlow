export type FolderColorId = 'neutral' | 'blue' | 'teal' | 'violet' | 'amber' | 'indigo';

export interface ProjectFolder {
  id: string;
  name: string;
  color: FolderColorId;
  createdAt: number;
}

export interface ProjectItem {
  id: string;
  name: string;
  folderId: string | null;
  thumbnail?: string;
  nodeCount: number;
  updatedAt: number;
  createdAt: number;
  pinned?: boolean;
  deletedAt?: number;
}

export type NavSection = 'projects' | 'home' | 'library' | 'trash';

export type ProjectFilter = 'all' | 'pinned' | 'unfiled';
export type ProjectSort = 'updated' | 'name' | 'created';
export type ViewMode = 'grid' | 'list';

export const FOLDER_COLORS: { id: FolderColorId; label: string }[] = [
  { id: 'neutral', label: '暖沙灰' },
  { id: 'blue', label: '雾蓝' },
  { id: 'teal', label: '青瓷' },
  { id: 'violet', label: '灰紫' },
  { id: 'amber', label: '琥珀' },
  { id: 'indigo', label: '靛蓝' },
];

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const NOW = Date.now();

export const INITIAL_FOLDERS: ProjectFolder[] = [
  {
    id: 'folder-brand',
    name: '品牌视觉',
    color: 'amber',
    createdAt: NOW - 14 * DAY,
  },
  {
    id: 'folder-editorial',
    name: '空间与建筑',
    color: 'blue',
    createdAt: NOW - 10 * DAY,
  },
  {
    id: 'folder-product',
    name: '产品静物棚拍',
    color: 'teal',
    createdAt: NOW - 6 * DAY,
  },
  {
    id: 'folder-experiments',
    name: '工作流实验',
    color: 'violet',
    createdAt: NOW - 3 * DAY,
  },
];

export const INITIAL_PROJECTS: ProjectItem[] = [
  {
    id: 'proj-tea',
    name: '晨光陶杯 · 静物光影测试',
    folderId: 'folder-product',
    thumbnail: '/tests/projects-page/assets/cover-tea.jpg',
    nodeCount: 14,
    updatedAt: NOW - 18 * MINUTE,
    createdAt: NOW - 4 * DAY,
    pinned: true,
  },
  {
    id: 'proj-monolith',
    name: '粗野主义几何体 · 海报延展',
    folderId: 'folder-editorial',
    thumbnail: '/tests/projects-page/assets/cover-monolith.jpg',
    nodeCount: 22,
    updatedAt: NOW - 3 * HOUR,
    createdAt: NOW - 7 * DAY,
    pinned: true,
  },
  {
    id: 'proj-rooftop',
    name: '海岸天台日落 · 氛围色板',
    folderId: 'folder-brand',
    thumbnail: '/tests/projects-page/assets/cover-rooftop.jpg',
    nodeCount: 19,
    updatedAt: NOW - 1 * DAY - 2 * HOUR,
    createdAt: NOW - 9 * DAY,
  },
  {
    id: 'proj-bottle',
    name: '烟熏玻璃香氛 · 材质精修',
    folderId: 'folder-product',
    thumbnail: '/tests/projects-page/assets/cover-bottle.jpg',
    nodeCount: 31,
    updatedAt: NOW - 2 * DAY,
    createdAt: NOW - 11 * DAY,
  },
  {
    id: 'proj-market',
    name: '市集光影参考 · 风格反推',
    folderId: 'folder-brand',
    thumbnail: '/describer-qa/market.jpg',
    nodeCount: 9,
    updatedAt: NOW - 3 * DAY,
    createdAt: NOW - 12 * DAY,
  },
  {
    id: 'proj-empty-1',
    name: '批量提示词对比草稿',
    folderId: 'folder-experiments',
    nodeCount: 4,
    updatedAt: NOW - 4 * DAY,
    createdAt: NOW - 4 * DAY,
  },
  {
    id: 'proj-empty-2',
    name: '未命名画布',
    folderId: null,
    nodeCount: 1,
    updatedAt: NOW - 6 * DAY,
    createdAt: NOW - 6 * DAY,
  },
  {
    id: 'proj-trashed',
    name: '旧版 Banner 构图废弃稿',
    folderId: null,
    nodeCount: 6,
    updatedAt: NOW - 9 * DAY,
    createdAt: NOW - 15 * DAY,
    deletedAt: NOW - 1 * DAY,
  },
];

export function formatRelativeTime(timestamp: number, now = Date.now()): string {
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
