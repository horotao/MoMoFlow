/// <reference lib="es2022.intl" />
import { mapAssets, WorkflowStorage, type Workflow } from './workflowStorage.ts';
import { earliestSavedImagePrompt } from '../nodes/executionGraph.ts';

export type ProjectFolder = {
  id: string;
  name: string;
  createdAt: number;
};

export type CanvasProject = {
  id: string;
  name: string;
  updatedAt: number;
  createdAt?: number;
  thumbnail?: string;
  cover?: string;
  folderId?: string | null;
  pinned?: boolean;
  deletedAt?: number;
  nameStatus?: 'manual' | 'automatic' | 'auto-attempted';
};

const untitledProjectName = '未命名项目';
const maxAutomaticNameLength = 32;
const legacyProject: CanvasProject = { id: 'current', name: untitledProjectName, updatedAt: 0 };

function canAutoName(project: CanvasProject) {
  return project.name === untitledProjectName && project.nameStatus !== 'manual' && project.nameStatus !== 'automatic';
}

function nameFromPrompt(prompt: string) {
  const name = prompt.trim().replace(/\s+/g, ' ');
  if (name.length <= maxAutomaticNameLength) return name;
  const characters = typeof Intl.Segmenter === 'function'
    ? Array.from(new Intl.Segmenter().segment(name), ({ segment }) => segment)
    : Array.from(name);
  if (characters.length <= maxAutomaticNameLength) return name;
  return `${characters.slice(0, maxAutomaticNameLength - 1).join('').trimEnd()}…`;
}

function completed(transaction: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onabort = transaction.onerror = () => reject(transaction.error ?? new Error('无法保存项目列表。'));
  });
}

async function previews(workflow: Workflow): Promise<{ thumbnail?: string; cover?: string }> {
  // Prefer the latest image asset in the workflow so the card reflects the most recent image.
  let source: string | undefined;
  mapAssets(workflow.nodes, asset => {
    if (asset.kind === 'image' && asset.url) source = asset.url;
    return asset;
  });
  if (!source) return {};
  // Persist compact previews, never temporary blob URLs or full-resolution images.
  try {
    const image = new Image();
    image.crossOrigin = 'anonymous';
    image.src = source;
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      await Promise.race([image.decode(), new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error('预览读取超时。')), 1500);
      })]);
    } finally { clearTimeout(timer); }

    const squareCanvas = document.createElement('canvas');
    squareCanvas.width = squareCanvas.height = 48;
    const squareCtx = squareCanvas.getContext('2d');
    let small: string | undefined;
    if (squareCtx) {
      const size = Math.min(image.naturalWidth, image.naturalHeight);
      squareCtx.drawImage(image, (image.naturalWidth - size) / 2, (image.naturalHeight - size) / 2, size, size, 0, 0, 48, 48);
      small = squareCanvas.toDataURL('image/webp', 0.75);
    }

    const coverWidth = 480;
    const coverHeight = 300;
    const coverCanvas = document.createElement('canvas');
    coverCanvas.width = coverWidth;
    coverCanvas.height = coverHeight;
    const coverCtx = coverCanvas.getContext('2d');
    let cover: string | undefined;
    if (coverCtx) {
      const targetRatio = coverWidth / coverHeight;
      const sourceRatio = image.naturalWidth / image.naturalHeight;
      let sx = 0;
      let sy = 0;
      let sw = image.naturalWidth;
      let sh = image.naturalHeight;
      if (sourceRatio > targetRatio) {
        sw = image.naturalHeight * targetRatio;
        sx = (image.naturalWidth - sw) / 2;
      } else {
        sh = image.naturalWidth / targetRatio;
        sy = (image.naturalHeight - sh) / 2;
      }
      coverCtx.drawImage(image, sx, sy, sw, sh, 0, 0, coverWidth, coverHeight);
      cover = coverCanvas.toDataURL('image/webp', 0.8);
    }

    return { thumbnail: small, cover };
  } catch { return {}; }
}

/** Project metadata is separate from graph databases so asset cleanup stays project-local. */
export class ProjectLibrary {
  private database?: Promise<IDBDatabase>;
  constructor(private databaseName = 'momoflow-projects', private legacyDatabaseName = 'momoflow-canvas') {}

  private open() {
    this.database ??= new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open(this.databaseName, 1);
      request.onupgradeneeded = () => {
        request.result.createObjectStore('projects', { keyPath: 'id' });
        request.result.createObjectStore('preferences');
      };
      request.onsuccess = () => {
        const db = request.result;
        db.onversionchange = () => { db.close(); this.database = undefined; };
        resolve(db);
      };
      request.onerror = () => reject(request.error);
      request.onblocked = () => reject(new Error('请关闭其他 MoMoFlow 页面后重试。'));
    }).catch(error => { this.database = undefined; throw error; });
    return this.database;
  }

  async restore(): Promise<{ projects: CanvasProject[]; active: CanvasProject }> {
    const db = await this.open();
    const transaction = db.transaction(['projects', 'preferences'], 'readwrite');
    const done = completed(transaction);
    const projects = transaction.objectStore('projects');
    const all = projects.getAll();
    const active = transaction.objectStore('preferences').get('active');
    all.onsuccess = () => {
      if (!all.result.length) {
        projects.put(legacyProject);
        transaction.objectStore('preferences').put(legacyProject.id, 'active');
      }
    };
    await done;
    const list = ((all.result.length ? all.result : [legacyProject]) as CanvasProject[]).filter(project => !project.deletedAt);
    if (!list.length) throw new Error('没有可用的画布项目，原有数据已保留。');
    list.sort((a, b) => b.updatedAt - a.updatedAt);
    return { projects: list, active: list.find(project => project.id === active.result) ?? list[0] };
  }

  async select(id: string) {
    const db = await this.open();
    const transaction = db.transaction('preferences', 'readwrite');
    const done = completed(transaction);
    transaction.objectStore('preferences').put(id, 'active');
    await done;
  }

  async create(name = untitledProjectName, folderId: string | null = null): Promise<CanvasProject> {
    const now = Date.now();
    const project: CanvasProject = {
      id: crypto.randomUUID(),
      name: name.trim() || untitledProjectName,
      updatedAt: now,
      createdAt: now,
      folderId,
    };
    // A real empty snapshot prevents a new project from inheriting initial/demo nodes.
    const storage = this.storage(project);
    try { await storage.save({ nodes: [], edges: [], viewport: { x: 0, y: 0, zoom: 1 }, colorMode: 'dark' }); }
    finally { storage.dispose(); }
    try { await this.put(project); }
    catch (cause) { indexedDB.deleteDatabase(`${this.databaseName}-${project.id}`); throw cause; }
    return project;
  }

  private async put(project: CanvasProject) {
    const db = await this.open();
    const transaction = db.transaction('projects', 'readwrite');
    const done = completed(transaction);
    transaction.objectStore('projects').put(project);
    await done;
  }

  private nameChannel() {
    if (typeof BroadcastChannel === 'function') return new BroadcastChannel(`${this.databaseName}:project-names`);
  }

  watchNames(onChange: () => void) {
    const channel = this.nameChannel();
    if (channel) channel.onmessage = onChange;
    return () => channel?.close();
  }

  private async updateName(id: string, change: (project: CanvasProject) => Pick<CanvasProject, 'name' | 'nameStatus'> | undefined) {
    const db = await this.open();
    const transaction = db.transaction('projects', 'readwrite');
    const done = completed(transaction);
    const store = transaction.objectStore('projects');
    const request = store.get(id);
    let current: CanvasProject | undefined;
    let updated = false;
    request.onsuccess = () => {
      const project = request.result as CanvasProject | undefined;
      if (!project || project.deletedAt) return;
      const patch = change(project);
      current = patch ? { ...project, ...patch } : project;
      if (!patch) return;
      store.put(current);
      updated = true;
    };
    await done;
    if (updated) {
      const channel = this.nameChannel();
      channel?.postMessage(null);
      channel?.close();
    }
    return current;
  }

  async rename(id: string, name: string) {
    await this.updateName(id, () => ({ name: name.trim() || untitledProjectName, nameStatus: 'manual' }));
  }

  autoName(id: string, prompt: string) {
    if (!prompt.trim()) return Promise.resolve(undefined);
    // Check and write together so concurrent runs and tabs cannot overwrite another name.
    return this.updateName(id, project => {
      if (!canAutoName(project)) return;
      return { name: nameFromPrompt(prompt), nameStatus: 'automatic' };
    });
  }

  async backfillName(project: CanvasProject, workflow: Workflow) {
    if (!canAutoName(project)) return;
    const prompt = earliestSavedImagePrompt(workflow.nodes);
    if (prompt) return this.autoName(project.id, prompt);
  }

  async remove(id: string, nextActiveId?: string) {
    const db = await this.open();
    const transaction = db.transaction(['projects', 'preferences'], 'readwrite');
    const done = completed(transaction);
    const store = transaction.objectStore('projects');
    const preferences = transaction.objectStore('preferences');
    const active = preferences.get('active');
    const request = store.getAll();
    let failure: unknown;
    request.onsuccess = () => {
      const projects = (request.result as CanvasProject[]).filter(project => !project.deletedAt);
      const target = projects.find(project => project.id === id);
      if (!target) return;
      const remaining = projects.filter(project => project.id !== id);
      if (!remaining.length) {
        failure = new Error('请先新建一个画布项目，再删除此项目。');
        transaction.abort();
        return;
      }
      // Retain the graph and its assets; removal from the menu is reversible.
      store.put({ ...target, deletedAt: Date.now() });
      if (active.result === id || nextActiveId) {
        preferences.put(remaining.find(project => project.id === nextActiveId)?.id ?? remaining[0].id, 'active');
      }
    };
    await done.catch(cause => { throw failure ?? cause; });
  }

  async updatePreview(id: string, workflow: Workflow) {
    const { thumbnail, cover } = await previews(workflow);
    const db = await this.open();
    const transaction = db.transaction('projects', 'readwrite');
    const done = completed(transaction);
    const store = transaction.objectStore('projects');
    const request = store.get(id);
    request.onsuccess = () => {
      if (request.result) {
        store.put({
          ...request.result,
          thumbnail,
          cover,
          updatedAt: Date.now(),
        });
      }
    };
    await done;
  }

  async listWorkspace(): Promise<{
    projects: CanvasProject[];
    trashed: CanvasProject[];
    folders: ProjectFolder[];
    active: CanvasProject;
  }> {
    const restored = await this.restore();
    const db = await this.open();
    const transaction = db.transaction(['projects', 'preferences'], 'readonly');
    const done = completed(transaction);
    const allReq = transaction.objectStore('projects').getAll();
    const foldersReq = transaction.objectStore('preferences').get('folders');
    await done;
    const all = (allReq.result as CanvasProject[]) ?? [];
    const trashed = all
      .filter(project => Boolean(project.deletedAt))
      .sort((a, b) => (b.deletedAt ?? 0) - (a.deletedAt ?? 0));
    const folders = Array.isArray(foldersReq.result)
      ? (foldersReq.result as ProjectFolder[])
      : [];
    return {
      projects: restored.projects,
      trashed,
      folders,
      active: restored.active,
    };
  }

  async createFolderAndMove(projectId: string, name: string) {
    const trimmed = name.trim();
    if (!trimmed) throw new Error('请输入文件夹名称。');
    const db = await this.open();
    // Read the latest folder list and commit both changes together, even across tabs.
    const transaction = db.transaction(['projects', 'preferences'], 'readwrite');
    const done = completed(transaction);
    const projects = transaction.objectStore('projects');
    const preferences = transaction.objectStore('preferences');
    const projectRequest = projects.get(projectId);
    const foldersRequest = preferences.get('folders');
    foldersRequest.onsuccess = () => {
      const project = projectRequest.result as CanvasProject | undefined;
      if (!project || project.deletedAt) return;
      const folders = (foldersRequest.result ?? []) as ProjectFolder[];
      const folder = { id: crypto.randomUUID(), name: trimmed, createdAt: Date.now() };
      preferences.put([...folders, folder], 'folders');
      projects.put({ ...project, folderId: folder.id });
    };
    await done;
    if (!projectRequest.result || projectRequest.result.deletedAt) throw new Error('项目已不存在。');
  }

  async saveFolders(folders: ProjectFolder[]) {
    const db = await this.open();
    const transaction = db.transaction('preferences', 'readwrite');
    const done = completed(transaction);
    transaction.objectStore('preferences').put(folders, 'folders');
    await done;
  }

  async updateMeta(
    id: string,
    patch: Partial<Pick<CanvasProject, 'folderId' | 'pinned' | 'updatedAt'>>,
  ) {
    const db = await this.open();
    const transaction = db.transaction('projects', 'readwrite');
    const done = completed(transaction);
    const store = transaction.objectStore('projects');
    const request = store.get(id);
    request.onsuccess = () => {
      const project = request.result as CanvasProject | undefined;
      if (project) store.put({ ...project, ...patch });
    };
    await done;
  }

  async duplicate(id: string): Promise<CanvasProject | undefined> {
    const db = await this.open();
    const readTx = db.transaction('projects', 'readonly');
    const readDone = completed(readTx);
    const req = readTx.objectStore('projects').get(id);
    await readDone;
    const source = req.result as CanvasProject | undefined;
    if (!source || source.deletedAt) return undefined;

    const now = Date.now();
    const copy: CanvasProject = {
      ...source,
      id: crypto.randomUUID(),
      name: `${source.name} 副本`,
      updatedAt: now,
      createdAt: now,
      pinned: false,
      deletedAt: undefined,
      nameStatus: 'manual',
    };

    const sourceStorage = this.storage(source);
    const copyStorage = this.storage(copy);
    try {
      const saved = await sourceStorage.load();
      await copyStorage.save(
        saved ?? { nodes: [], edges: [], viewport: { x: 0, y: 0, zoom: 1 }, colorMode: 'dark' },
      );
    } finally {
      sourceStorage.dispose();
      copyStorage.dispose();
    }
    try { await this.put(copy); }
    catch (cause) { indexedDB.deleteDatabase(`${this.databaseName}-${copy.id}`); throw cause; }
    return copy;
  }

  async restoreProject(id: string) {
    const db = await this.open();
    const transaction = db.transaction('projects', 'readwrite');
    const done = completed(transaction);
    const store = transaction.objectStore('projects');
    const request = store.get(id);
    request.onsuccess = () => {
      const project = request.result as CanvasProject | undefined;
      if (!project || !project.deletedAt) return;
      const restored = { ...project, updatedAt: Date.now() };
      delete restored.deletedAt;
      store.put(restored);
    };
    await done;
  }

  async permanentDelete(id: string) {
    const db = await this.open();
    const transaction = db.transaction('projects', 'readwrite');
    const done = completed(transaction);
    transaction.objectStore('projects').delete(id);
    await done;
    if (id !== 'current') {
      indexedDB.deleteDatabase(`${this.databaseName}-${id}`);
    }
  }

  async emptyTrash() {
    const db = await this.open();
    const transaction = db.transaction('projects', 'readwrite');
    const done = completed(transaction);
    const store = transaction.objectStore('projects');
    const allReq = store.getAll();
    const deletedIds: string[] = [];
    allReq.onsuccess = () => {
      const all = (allReq.result as CanvasProject[]) ?? [];
      for (const project of all) {
        if (project.deletedAt) {
          store.delete(project.id);
          deletedIds.push(project.id);
        }
      }
    };
    await done;
    for (const id of deletedIds) {
      if (id !== 'current') indexedDB.deleteDatabase(`${this.databaseName}-${id}`);
    }
  }

  async deleteFolder(folderId: string) {
    const db = await this.open();
    const transaction = db.transaction(['projects', 'preferences'], 'readwrite');
    const done = completed(transaction);
    const store = transaction.objectStore('projects');
    const prefs = transaction.objectStore('preferences');
    const foldersReq = prefs.get('folders');
    const projectsReq = store.getAll();
    foldersReq.onsuccess = () => {
      const existing = Array.isArray(foldersReq.result) ? (foldersReq.result as ProjectFolder[]) : [];
      prefs.put(existing.filter(f => f.id !== folderId), 'folders');
    };
    projectsReq.onsuccess = () => {
      const all = (projectsReq.result as CanvasProject[]) ?? [];
      for (const project of all) {
        if (project.folderId === folderId) {
          store.put({ ...project, folderId: null });
        }
      }
    };
    await done;
  }

  storage(project: CanvasProject) {
    return new WorkflowStorage(project.id === 'current' ? this.legacyDatabaseName : `${this.databaseName}-${project.id}`);
  }
}
