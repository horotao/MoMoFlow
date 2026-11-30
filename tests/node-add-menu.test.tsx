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
  for (const [type, open] of [['image', () => dock.click()], ['text', openContextMenu], ['video', () => dock.click()], ['audio', openContextMenu], ['batch', openContextMenu], ['export', openContextMenu], ['router', () => dock.click()]] as const) {
    open();
    const menu = await element('#canvas-node-menu');
    const rows = menu.querySelectorAll<HTMLElement>('[data-type]');
    if (Array.from(rows, row => row.dataset.type).join(',') !== 'image,text,video,audio,export,batch,router') {
      throw new Error('Expected the Image, Text, Video, Audio, Export, Batch and Router menu entries');
    }
    const canvasActions = menu.querySelector('[role="group"][aria-label="画布操作"]');
    if (open === openContextMenu) {
      const actionItems = canvasActions ? Array.from(canvasActions.querySelectorAll('[role=menuitem]'), item => item.textContent ?? '') : [];
      if (!menu.querySelector('[role="separator"]') || actionItems.length !== 3
        || !actionItems[0].includes('导入') || !actionItems[1].includes('导出') || !actionItems[2].includes('粘贴')) {
        throw new Error('Expected Import, Export and Paste actions on the blank canvas');
      }
    } else if (canvasActions) throw new Error('Dock menu should only offer node creation');
    menu.querySelector<HTMLButtonElement>(`[data-type="${type}"] [role=menuitem]`)!.click();
    await element(`.react-flow__node-${type === 'image' ? 'sunburst' : type}`);
    await new Promise(requestAnimationFrame);
  }
  if (document.querySelectorAll('.react-flow__node').length !== 7) throw new Error('Node creation failed');
  result.dataset.result = 'passed';
  result.textContent = 'PASS · 七种节点可创建，空白画布右键另含导入与粘贴分组';
}
void run().catch(error => { result.dataset.result = 'failed'; result.textContent = String(error); });
