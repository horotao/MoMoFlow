import { createRoot } from 'react-dom/client';
import { ReactFlowProvider } from '@xyflow/react';
import { Flow } from '../src/App';
import { WorkflowStorage } from '../src/persistence/workflowStorage';
import '../src/index.css';

const result = document.querySelector<HTMLElement>('#results')!;
const storage = new WorkflowStorage('image-menu-test-' + crypto.randomUUID());
createRoot(document.querySelector('#root')!).render(<ReactFlowProvider><Flow storage={storage} saved={null} /></ReactFlowProvider>);

async function element(selector: string) {
  for (let i = 0; i < 180; i++) {
    const item = document.querySelector<HTMLElement>(selector);
    if (item) return item;
    await new Promise(requestAnimationFrame);
  }
  throw new Error('Missing ' + selector);
}

async function run() {
  const pane = await element('.react-flow__pane');
  const dock = await element('.canvas-sidebar-add');
  const openContextMenu = () => {
    const options = { view: window, button: 2, bubbles: true, cancelable: true, clientX: 340, clientY: 240 };
    pane.dispatchEvent(new MouseEvent('mousedown', { ...options, buttons: 2 }));
    pane.dispatchEvent(new MouseEvent('mouseup', options));
  };
  for (const [type, open] of [['image', () => dock.click()], ['text', openContextMenu], ['video', () => dock.click()], ['audio', openContextMenu], ['batch', openContextMenu], ['export', openContextMenu], ['router', () => dock.click()], ['blur', openContextMenu], ['color-grade', () => dock.click()], ['color-tint', openContextMenu], ['shader-effect', () => dock.click()], ['image-filter', openContextMenu], ['overlay-image', () => dock.click()]] as const) {
    open();
    const menu = await element('#canvas-node-menu');
    const rows = menu.querySelectorAll<HTMLElement>('[data-type]');
    if (Array.from(rows, row => row.dataset.type).join(',') !== 'image,text,video,audio,export,batch,router') {
      throw new Error('Unexpected primary node list');
    }
    const canvasActions = menu.querySelector('[role="group"][aria-label="画布操作"]');
    const actionItems = Array.from(canvasActions?.querySelectorAll('.flora-add-node-title') ?? [], item => item.textContent);
    const expectedActions = open === openContextMenu ? '导入,导出,粘贴' : '导入,导出';
    if (menu.querySelectorAll('[role="separator"]').length !== 2 || actionItems.join(',') !== expectedActions) {
      throw new Error(`Expected canvas actions ${expectedActions}, got ${actionItems.join(',')}`);
    }
    const tiles = [...menu.querySelectorAll<HTMLElement>('[data-tool]')];
    if (tiles.map(item => item.dataset.tool).join(',') !== 'actions,batch,router') throw new Error('Incorrect tool order');
    if (['blur', 'color-grade', 'color-tint', 'shader-effect', 'image-filter', 'overlay-image'].includes(type)) {
      tiles[0].click();
      await element('[aria-label="搜索动作"]');
      if (document.activeElement !== menu.querySelector('[aria-label="搜索动作"]')) throw new Error('Action search did not receive focus');
      if ([...menu.querySelectorAll<HTMLElement>('[data-type]')].map(row => row.dataset.type).join(',') !== 'blur,color-grade,color-tint,shader-effect,image-filter,overlay-image'
        || menu.querySelectorAll('.flora-action-route').length !== 6) throw new Error('Incorrect action list');
    }
    menu.querySelector<HTMLButtonElement>(`button[data-type="${type}"], [data-type="${type}"] [role=menuitem]`)!.click();
    await element(`.react-flow__node-${type === 'image' ? 'sunburst' : type}`);
    await new Promise(requestAnimationFrame);
  }
  if (document.querySelectorAll('.react-flow__node').length !== 13) throw new Error('Node creation failed');
  dock.click();
  (await element('[data-tool=actions]')).click();
  (await element('[aria-label="返回节点菜单"]')).click();
  await element('[data-tool=batch]');
  const input = document.querySelector<HTMLInputElement>('#canvas-node-menu input')!;
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, 'Color Tint Image');
  input.dispatchEvent(new Event('input', { bubbles: true }));
  await element('[data-type=color-tint]');
  if (document.querySelectorAll('#canvas-node-menu [role=menuitem]').length !== 1) throw new Error('Direct action search failed');
  input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  await new Promise(requestAnimationFrame);
  if (document.querySelector('#canvas-node-menu')) throw new Error('Escape did not close the menu');
  dock.click();
  const actionTile = await element('[data-tool=actions]');
  actionTile.focus();
  const key = (value: string) => document.activeElement?.dispatchEvent(new KeyboardEvent('keydown', { key: value, bubbles: true, cancelable: true }));
  key('ArrowRight');
  await element('[aria-label="搜索动作"]');
  key('ArrowDown');
  key('ArrowRight');
  const count = await element('[role=spinbutton][aria-label="模糊节点数量"]');
  if (document.activeElement !== count) throw new Error('Quantity did not receive focus');
  key('ArrowUp');
  await new Promise(requestAnimationFrame);
  key('Enter');
  await new Promise(requestAnimationFrame);
  if (document.querySelectorAll('.react-flow__node-blur').length !== 3) throw new Error('Action quantity was ignored');

  openContextMenu();
  const search = await element('#canvas-node-menu input');
  const clipboardData = new DataTransfer();
  const image = await (await fetch('./fixtures/image-node-1.png')).blob();
  clipboardData.items.add(new File([image], 'menu-paste.png', { type: 'image/png' }));
  const paste = new ClipboardEvent('paste', { clipboardData, bubbles: true, cancelable: true });
  search.dispatchEvent(paste);
  if (!paste.defaultPrevented) throw new Error('Menu did not handle image paste');
  await element('.react-flow__node:nth-child(16)');
  if (document.querySelector('#canvas-node-menu')) throw new Error('Paste did not close the menu');
  result.dataset.result = 'passed';
  result.textContent = 'PASS · 十三种节点可创建，动作分组、返回、搜索、退出、数量和图片粘贴正常，侧栏和右键均有导入与导出，右键另有粘贴';
}
void run().catch(error => { result.dataset.result = 'failed'; result.textContent = String(error); });
