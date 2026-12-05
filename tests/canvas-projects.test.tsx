import { StrictMode, useLayoutEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import App from '../src/App';
import { ProjectLibrary } from '../src/persistence/projectLibrary';
import { preImageMigrationKey, WorkflowStorage, type Workflow } from '../src/persistence/workflowStorage';
import { useWorkflowPersistence } from '../src/persistence/useWorkflowPersistence';
import { canvasImage } from './fixtures/canvasImage';
import { isCanvasImageNode, isSunburstNode, type FileAsset } from '../src/nodes/types';
import '../src/index.css';

const output = document.getElementById('results')!;
let checks = 0;
function assert(value: unknown, message: string): asserts value {
  if (!value) throw new Error(message);
  checks++;
  output.textContent += `PASS ${message}\n`;
}
async function until(condition: () => unknown) {
  const deadline = performance.now() + 8000;
  while (!condition()) {
    if (performance.now() > deadline) throw new Error('等待界面更新超时。');
    await new Promise(resolve => setTimeout(resolve, 20));
  }
}
function button(selector: string) {
  const element = document.querySelector<HTMLButtonElement>(selector);
  if (!element) throw new Error(`按钮不存在：${selector}`);
  return element;
}
const empty: Workflow = { nodes: [], edges: [], viewport: { x: 0, y: 0, zoom: 1 }, colorMode: 'dark' };

function resultOf<T>(request: IDBRequest<T>) {
  return new Promise<T>((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function verifyMigration(database: string, blob: Blob) {
  const request = indexedDB.open(database, 1);
  request.onupgradeneeded = () => {
    request.result.createObjectStore('workflows');
    request.result.createObjectStore('assets');
  };
  const db = await resultOf(request);
  const asset = { id: 'upload', kind: 'image', name: '原图.png', url: 'blob:upload' } as const;
  const original = { version: 1, revision: 'legacy', ...empty, nodes: [
    { id: 'upload-node', type: 'file', position: { x: 2, y: 5 }, data: { asset } },
    { id: 'prompt-node', type: 'text', position: { x: 0, y: 0 }, data: { text: '旧提示词' } },
    canvasImage('model', 500, 100),
    { id: 'retired', type: 'ideogram', position: { x: 100, y: 35 }, data: { results: [{ ...asset, url: 'blob:retired' }] } },
  ], edges: [
    { id: 'ref', source: 'upload-node', sourceHandle: 'file', target: 'model', targetHandle: 'image-0' },
    { id: 'prompt', source: 'prompt-node', sourceHandle: null, target: 'model', targetHandle: 'prompt' },
  ] };
  const seed = db.transaction(['workflows', 'assets'], 'readwrite');
  const done = new Promise<void>((resolve, reject) => {
    seed.oncomplete = () => resolve();
    seed.onabort = () => reject(seed.error);
  });
  seed.objectStore('workflows').put(original, 'current');
  seed.objectStore('assets').put(blob, 'blob:upload');
  seed.objectStore('assets').put(blob, 'blob:retired');
  await done;

  const storage = new WorkflowStorage(database);
  const stale = new WorkflowStorage(database);
  const migrated = await storage.load();
  const staleView = await stale.load();
  assert(migrated?.nodes.length === 2 && migrated.nodes.every(isCanvasImageNode)
    && isCanvasImageNode(migrated.nodes[1]) && migrated.nodes[1].data.composer.prompt === '旧提示词',
  '旧项目只显示迁移后的 Image，保留内联提示词');
  assert(migrated.edges[0]?.id === 'ref' && migrated.edges[0].sourceHandle === 'result', '旧文件连线映射至新版 result 端口');
  await storage.save({ ...migrated, viewport: { x: 18, y: 20, zoom: 0.8 } });
  assert(staleView, '另一个标签页可读取迁移后的画布');
  const conflict = await stale.save(staleView).catch((error: unknown) => error);
  assert(conflict instanceof Error && conflict.name === 'WorkflowConflictError', '迁移写入拒绝旧版本标签页覆盖');
  await storage.save(empty);
  const verify = db.transaction(['workflows', 'assets'], 'readonly');
  const [backup, current, upload, retired] = await Promise.all([
    resultOf(verify.objectStore('workflows').get(preImageMigrationKey)),
    resultOf(verify.objectStore('workflows').get('current')),
    resultOf(verify.objectStore('assets').get('blob:upload')),
    resultOf(verify.objectStore('assets').get('blob:retired')),
  ]);
  assert(JSON.stringify(backup?.workflow) === JSON.stringify(original) && current.nodes.length === 0,
    '后续保存保留同一份原始快照和原有端口');
  assert(upload instanceof Blob && upload.size === blob.size && retired instanceof Blob && retired.size === blob.size,
    '清空已迁移画布仍保留原始快照的图片和未映射节点素材');
  storage.dispose();
  stale.dispose();
  db.close();
}

async function run() {
  const prefix = `momoflow-project-qa-${crypto.randomUUID()}`;
  const library = new ProjectLibrary(prefix, `${prefix}-legacy`);
  const restored = await library.restore();
  assert(restored.projects.length === 1 && restored.active.id === 'current', '首次使用保留旧画布入口');
  const old = library.storage(restored.active);
  await old.load();
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 32;
  const context = canvas.getContext('2d')!;
  context.fillStyle = '#e8a87c'; context.fillRect(0, 0, 32, 32);
  const blob = await new Promise<Blob>(resolve => canvas.toBlob(value => resolve(value!)));
  await verifyMigration(`${prefix}-migration`, blob);
  const url = URL.createObjectURL(blob);
  const workflow: Workflow = { ...empty, viewport: { x: 120, y: 140, zoom: 0.7 }, nodes: [
    canvasImage('source', 0, 0, { results: [{ id: 'local', kind: 'image', name: '本地图片.png', url }] }),
    canvasImage('router', 650, 0), canvasImage('preview', 1100, 0),
  ], edges: [{ id: 'edge', source: 'source', sourceHandle: 'result', target: 'router', targetHandle: 'image-0' }] };
  await old.save(workflow);
  await library.rename('current', '无乳糖牛奶—移除产品与包装的长项目名称');
  await library.updatePreview('current', workflow);
  const list = (await library.restore()).projects;
  assert(list[0].thumbnail?.startsWith('data:image/'), '缩略图持久化为小图，不保存临时 URL');
  const second = await library.create('暖冬直播间');
  assert((await library.restore()).active.id === 'current', '新建列表条目不会改变上次选中的旧画布');
  const next = library.storage(second);
  assert((await next.load())?.nodes.length === 0, '新建项目保存真实空画布');
  await next.save(workflow);
  await next.save(empty);
  next.dispose(); old.dispose();
  const reloaded = library.storage(restored.active);
  const original = await reloaded.load();
  assert(original?.nodes.length === 3 && original.edges.length === 1 && original.viewport.zoom === 0.7, '其他项目清空不影响旧项目节点、连线与视图');
  const file = original.nodes[0];
  assert(isSunburstNode(file) && file.data.results?.[0] && (await (await fetch(file.data.results[0].url)).blob()).size === blob.size,
    '其他项目的素材清理不删除旧项目图片');
  reloaded.dispose();
  await library.select(second.id);
  assert((await library.restore()).active.id === second.id, '刷新时恢复上次选择的项目');
  await library.select('current');
  URL.revokeObjectURL(url);

  // Verify switching can await the current save and any edits arriving during it.
  const holder = document.createElement('div'); document.body.append(holder);
  const writes: Workflow[] = [];
  const releases: (() => void)[] = [];
  let fail = false;
  class ControlledStorage extends WorkflowStorage {
    override async save(snapshot: Workflow) {
      if (fail) throw new DOMException('full', 'QuotaExceededError');
      writes.push(snapshot);
      await new Promise<void>(resolve => releases.push(resolve));
    }
  }
  const controlled = new ControlledStorage();
  let controls: { edit: (snapshot: Workflow) => void; persistence: ReturnType<typeof useWorkflowPersistence> } | undefined;
  function SaveHarness() {
    const [snapshot, edit] = useState(empty);
    const persistence = useWorkflowPersistence(controlled, snapshot);
    useLayoutEffect(() => { controls = { edit, persistence }; }, [persistence]);
    return null;
  }
  const harness = createRoot(holder); harness.render(<SaveHarness />);
  await until(() => controls);
  controls!.edit({ ...empty, viewport: { x: 1, y: 0, zoom: 1 } });
  await until(() => controls!.persistence.status === '等待保存…');
  const first = controls!.persistence.flush();
  assert(first === controls!.persistence.flush(), '切换时等待已在进行的保存');
  controls!.edit({ ...empty, viewport: { x: 2, y: 0, zoom: 1 } });
  await new Promise(resolve => setTimeout(resolve, 20));
  releases.shift()!();
  await until(() => writes.length === 2);
  releases.shift()!();
  assert(await first && writes[1].viewport.x === 2, '保存完成包含保存期间到达的新修改');
  fail = true;
  controls!.edit({ ...empty, viewport: { x: 3, y: 0, zoom: 1 } });
  await until(() => controls!.persistence.status === '等待保存…');
  assert(!await controls!.persistence.flush(), '保存失败返回失败，阻止切换');
  await until(() => controls!.persistence.status === '保存失败');
  harness.unmount(); holder.remove();

  const root = createRoot(document.getElementById('root')!);
  root.render(<StrictMode><App projectLibrary={library} /></StrictMode>);
  const nodeCount = () => document.querySelectorAll('.react-flow__node').length;
  await until(() => nodeCount() === 3);
  const name = document.querySelector<HTMLElement>('.canvas-project-name')!;
  assert(name.scrollWidth > name.clientWidth && getComputedStyle(name).textOverflow === 'ellipsis', '长项目名在左上角截断');
  assert(!document.querySelector('.canvas-project-count, .canvas-project-divider, .canvas-project-status'),
    '项目标题旁不显示节点数、分隔线和保存状态');
  const key = (target: Element, value: string) => target.dispatchEvent(new KeyboardEvent('keydown', { key: value, bubbles: true, cancelable: true }));
  const items = () => Array.from(document.querySelectorAll<HTMLElement>('.canvas-project-menu [role="menuitem"]'));
  const item = (label: string) => items().find(row => row.textContent === label)!;
  function assertMenuStyle(row: HTMLElement) {
    const menu = row.closest('.canvas-project-menu')!;
    const icon = row.querySelector('.canvas-project-icon')!;
    assert(getComputedStyle(menu).borderRadius === '16px'
      && getComputedStyle(row).borderRadius === '12px'
      && getComputedStyle(icon).borderRadius === '6px', '菜单、选项和图标使用 FLORA 的分层圆角');
  }
  async function showMenu() {
    key(button('.canvas-project-trigger'), 'ArrowDown');
    await until(() => item('移动到文件夹')?.matches(':not([data-disabled])'));
  }
  async function openFromHome(projectName: string) {
    await showMenu();
    item('返回首页').click();
    const card = () => Array.from(document.querySelectorAll<HTMLButtonElement>('.projects-card-title, .projects-list-row-main'))
      .find(row => row.textContent === projectName);
    await until(card);
    card()!.click();
    await until(() => document.querySelector('.canvas-project-name'));
  }
  await showMenu();
  assertMenuStyle(item('返回首页'));
  assert(items().map(row => row.firstChild?.nextSibling?.textContent).join('|') ===
    '返回首页|新建项目|复制项目|重命名项目|移动到文件夹|撤销|重做', '菜单只展示分组操作，不列出其他项目');
  await until(() => document.activeElement === item('返回首页'));
  const highlighted = item('返回首页');
  assert(getComputedStyle(highlighted).backgroundColor === 'rgba(250, 250, 242, 0.137)'
    && getComputedStyle(highlighted.querySelector('.canvas-project-icon')!).backgroundColor === getComputedStyle(highlighted).backgroundColor,
  '高亮行与图标使用相同的半透明暖白底色');
  key(document.activeElement!, 'End');
  await until(() => document.activeElement === item('移动到文件夹'));
  key(document.activeElement!, 'Escape');
  await until(() => document.activeElement?.classList.contains('canvas-project-trigger'));
  assert(!document.querySelector('.canvas-project-menu'), 'Esc 关闭并恢复触发按钮焦点');
  await library.saveFolders([{ id: 'design', name: '设计', createdAt: Date.now() }]);
  await showMenu();
  key(item('移动到文件夹'), 'ArrowRight');
  await until(() => item('设计'));
  assertMenuStyle(item('未归类'));
  const search = () => document.querySelector<HTMLInputElement>('[aria-label="搜索文件夹"]')!;
  const filter = (value: string) => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(search(), value);
    search().dispatchEvent(new Event('input', { bubbles: true }));
  };
  await until(() => document.activeElement === search());
  filter('  设计 ');
  await until(() => !item('未归类'));
  assert(item('设计') && item('新建文件夹'), '搜索过滤文件夹并保留新建入口');
  filter('');
  await until(() => item('未归类'));
  item('设计').click();
  await until(() => !document.querySelector('.canvas-project-menu') && !button('.canvas-project-trigger').disabled);
  const locationLabel = () => document.querySelector<HTMLElement>('.canvas-project-location');
  assert(locationLabel()?.textContent === '设计' && locationLabel()?.querySelector('svg'), '移动后项目名下显示文件夹图标和名称');
  assert((await library.restore()).active.folderId === 'design', '移动到文件夹后持久化');
  await showMenu();
  key(item('移动到文件夹'), 'ArrowRight');
  await until(() => item('未归类'));
  await until(() => document.activeElement === search());
  filter('品牌 Studio');
  await until(() => document.querySelector('.canvas-folder-list [role="status"]'));
  item('新建文件夹').click();
  const draft = () => document.querySelector<HTMLInputElement>('.projects-modal input')!;
  await until(() => draft() && document.activeElement === draft());
  assert(draft().value === '品牌 Studio', '无匹配时新建自动带入搜索词并聚焦名称');
  key(draft(), 'Escape');
  await until(() => !draft() && document.activeElement === button('.canvas-project-trigger'));
  assert((await library.listWorkspace()).folders.length === 1, '取消创建不写入文件夹');
  await showMenu();
  key(item('移动到文件夹'), 'ArrowRight');
  await until(() => search() && document.activeElement === search());
  filter('品牌 Studio');
  await until(() => !item('设计'));
  key(search(), 'Enter');
  await until(() => draft() && document.activeElement === draft());
  button('.projects-modal button[type="submit"]').click();
  await until(() => !draft() && document.activeElement === button('.canvas-project-trigger'));
  const workspace = await library.listWorkspace();
  await until(() => locationLabel()?.textContent === '品牌 Studio');
  assert(locationLabel()?.title === '品牌 Studio', '新建并移入后同步显示完整文件夹名');
  const created = workspace.folders.find(folder => folder.name === '品牌 Studio');
  assert(created && workspace.active.folderId === created.id && workspace.folders.length === 2, '创建并移入保留原文件夹，管理页可读到新位置');
  await showMenu();
  key(item('移动到文件夹'), 'ArrowRight');
  await until(() => search() && document.activeElement === search());
  filter('STU');
  await until(() => !item('设计'));
  assert(item('品牌 Studio').querySelector('[aria-label="当前位置"]'), '忽略英文大小写并标记新位置');
  filter('');
  await until(() => item('未归类'));
  assert(item('品牌 Studio').querySelector('[aria-label="当前位置"]'), '子菜单标记当前文件夹');
  item('未归类').click();
  await until(() => !document.querySelector('.canvas-project-menu') && !button('.canvas-project-trigger').disabled);
  assert(!locationLabel(), '未归类时隐藏文件夹行');
  assert(!(await library.restore()).active.folderId, '可移回未归类');
  await showMenu();
  item('复制项目').click();
  await until(() => document.querySelector('.canvas-project-name')?.textContent?.endsWith(' 副本'));
  await until(() => nodeCount() === 3);
  assert(nodeCount() === 3, '副本保留画布节点');
  const copy = (await library.restore()).active;
  await openFromHome(second.name);
  await until(() => nodeCount() === 0);
  assert(document.querySelector('.canvas-project-name')?.textContent === second.name, '首页切换项目同时替换名称与画布');
  await showMenu();
  item('新建项目').click();
  await until(() => document.querySelector('.canvas-project-name')?.textContent === '未命名项目');
  assert(nodeCount() === 0, '新建入口打开空画布');
  const blank = (await library.restore()).active;
  await openFromHome(list[0].name);
  await until(() => document.querySelectorAll('.react-flow__node').length === 3);
  assert((await library.restore()).active.id === 'current', '切回旧项目还原全部节点');
  await library.remove(copy.id);
  await library.remove(second.id);
  await library.remove('current', blank.id);
  const replacement = await library.restore();
  assert(replacement.projects.length === 1 && replacement.active.id === blank.id, '移除项目后保留指定画布');
  const retained = library.storage(restored.active);
  assert((await retained.load())?.nodes.length === 3, '移入回收站后原画布快照保留');
  retained.dispose();
  assert(await library.remove(blank.id).then(() => false, () => true), '不能直接移除最后一个项目');

  const otherSession = new ProjectLibrary(prefix, `${prefix}-legacy`);
  const unnamedId = replacement.active.id;
  assert(!await library.autoName(unnamedId, ' \n '), '空白提示词不用于命名');
  const [firstNamed, secondNamed] = await Promise.all([library.autoName(unnamedId, ' 山间云海\n 晨光 '), otherSession.autoName(unnamedId, '海边日落')]);
  assert(firstNamed && firstNamed.name === secondNamed?.name && ['山间云海 晨光', '海边日落'].includes(firstNamed.name), '并发会话均得到最终保存的标题');
  assert((await otherSession.autoName(unnamedId, '另一次的提示词'))?.name === firstNamed.name
    && (await otherSession.restore()).active.name === firstNamed.name, '按提示词命名后持久化，重新打开项目后不再起名');
  const long = await library.create();
  const prefixText = `${'山'.repeat(30)}👩‍🎨`;
  assert(await library.autoName(long.id, `${prefixText}晨光`)
    && (await library.restore()).projects.find(project => project.id === long.id)?.name === `${prefixText}…`, '长提示词截断到 32 个字符并保留完整表情');
  await otherSession.rename(long.id, '未命名项目');
  const manualName = await library.autoName(long.id, '新的标题');
  assert(manualName?.name === '未命名项目' && manualName.nameStatus === 'manual', '手动标题即使与默认名相同也不会被覆盖');

  root.unmount();
  const archive = new ProjectLibrary(`${prefix}-archive`, `${prefix}-archive-legacy`);
  const archivePeer = new ProjectLibrary(`${prefix}-archive`, `${prefix}-archive-legacy`);
  const firstArchive = (await archive.restore()).active;
  const secondArchive = await archive.create();
  const png = canvas.toDataURL('image/png');
  const result = (id: string, time: number, prompt: string, model: 'Sunburst' | 'Seedream'): FileAsset => ({
    id, name: `${model}-${time}.png`, url: png, kind: 'image',
    generation: { version: 1, inputSignature: JSON.stringify(['model-input-v1', model, { prompt }]), outputSignature: id },
  });
  const newest = result('newest', 1790000000400, '后来运行的提示词', 'Seedream');
  const earliest = result('earliest', 1790000000200, `${prefixText}晨光`, 'Sunburst');
  const olderWithoutPrompt = { ...result('unreadable', 1790000000100, '', 'Sunburst'), generation: undefined };
  const corrupt = result('corrupt', 1790000000150, '损坏记录', 'Sunburst');
  corrupt.generation!.inputSignature = '{broken';
  const firstStorage = archive.storage(firstArchive);
  await firstStorage.save({ ...empty, nodes: [
    canvasImage('newest-model', 20, 120, { results: [newest] }),
    canvasImage('earliest-model', 500, 120, { results: [olderWithoutPrompt, corrupt, earliest], activeResultId: 'unreadable' }),
  ] });
  firstStorage.dispose();
  const secondStorage = archive.storage(secondArchive);
  await secondStorage.load();
  await secondStorage.save({ ...empty, nodes: [canvasImage('another', 20, 120, {
    results: [result('another', 1790000000500, '项目切换补名', 'Sunburst')],
  })] });
  secondStorage.dispose();

  const reopened = createRoot(document.getElementById('root')!);
  reopened.render(<StrictMode><App projectLibrary={archive} /></StrictMode>);
  await until(() => document.querySelector('.canvas-project-name')?.textContent === `${prefixText}…`);
  assert((await archive.restore()).active.name === `${prefixText}…`, '启动时恢复 Image 节点中的最早生图提示词并截断保存');
  await openFromHome(secondArchive.name);
  await until(() => document.querySelector('.canvas-project-name')?.textContent === '项目切换补名');
  assert((await archive.restore()).active.name === '项目切换补名', '从首页打开只保留 Image 生图的旧项目也能补名');
  await archivePeer.rename(secondArchive.id, '另一个标签页手动改名');
  await until(() => document.querySelector('.canvas-project-name')?.textContent === '另一个标签页手动改名');
  assert((await archive.restore()).active.name === '另一个标签页手动改名', '其他会话保存手动标题后同步更新当前项目');

  await archive.rename(firstArchive.id, '未命名项目');
  await openFromHome('未命名项目');
  await until(() => nodeCount() === 2);
  assert((await archive.restore()).active.name === '未命名项目' && document.querySelector('.canvas-project-name')?.textContent === '未命名项目', '重新打开旧项目时保留手动设定的默认名称');
  output.textContent += `\n${checks} checks passed`;
  output.dataset.result = 'passed';
}

void run().catch(cause => { output.dataset.result = 'failed'; output.textContent += `\nFAIL ${String(cause)}`; console.error(cause); });
