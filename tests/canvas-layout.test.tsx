import { canvasImage } from './fixtures/canvasImage';
import { createRoot } from 'react-dom/client';
import { ReactFlowProvider, useReactFlow, type ReactFlowInstance } from '@xyflow/react';
import { Flow } from '../src/App';
import { useModelTaskStore } from '../src/components/useModelTasks';
import { ModelTasksProvider } from '../src/components/ModelTasksProvider';
import { normalMapTemplate } from '../src/components/technique/normalMap';
import { WorkflowStorage, type Workflow } from '../src/persistence/workflowStorage';
import { groupSelectedNodes } from '../src/nodes/canvasGroups';
import type { AppNode } from '../src/nodes/types';
import { canvasHistoryShortcut } from './canvasShortcuts';
import '../src/index.css';
let api: ReactFlowInstance<AppNode>;
let tasks: ReturnType<typeof useModelTaskStore>;
function Probe() {
  api = useReactFlow<AppNode>();
  tasks = useModelTaskStore();
  return null;
}
const storage = new WorkflowStorage(`momoflow-layout-qa-${crypto.randomUUID()}`);
const saved: Workflow = { nodes: [
  { ...canvasImage('a', 500, 50, { composer: { prompt: '', quantity: 1, ratio: '21:9' } }), selected: true },
  { ...canvasImage('b', 50, 400), selected: true },
  { ...canvasImage('c', 2000, 1000), selected: true },
  { ...canvasImage('d', 2500, 1250), selected: true },
  { ...canvasImage('isolated', -500.3, -600.7), selected: true },
  { ...canvasImage('fixed', 1100, 700), selected: false },
], edges: [{ id: 'ab', source: 'a', target: 'b', sourceHandle: 'result', targetHandle: 'image-0' }, { id: 'cd', source: 'c', target: 'd', sourceHandle: 'result', targetHandle: 'image-0' }], viewport: { x: 0, y: 0, zoom: 0.63 }, colorMode: 'dark' };
createRoot(document.getElementById('root')!).render(<ReactFlowProvider><ModelTasksProvider><Flow storage={storage} saved={saved} /><Probe /></ModelTasksProvider></ReactFlowProvider>);
const settle = () => new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
const result = document.getElementById('results')!;
function check(value: unknown, message: string) { if (!value) throw new Error(message); result.textContent += `\nPASS ${message}`; }
const positions = () => JSON.stringify(api.getNodes().map(n => n.position));
async function checkHoverToolbarLayer() {
  const original = api.getNodes(), viewport = api.getViewport();
  const back = canvasImage('hover-back', 40, 340);
  const front = { ...canvasImage('hover-front', 80, 50), selected: true };
  api.setNodes([...original.map(node => ({ ...node, selected: false })), back, front]);
  await api.setViewport({ x: 0, y: 0, zoom: .6 });
  await settle();
  const card = document.querySelector('[data-id="hover-back"] .image-node-card')!;
  card.dispatchEvent(new PointerEvent('pointerover', { bubbles: true, pointerType: 'mouse' }));
  await settle();
  const button = document.querySelector('[data-id="hover-back"] .image-node-tools-label')!;
  const rect = button.getBoundingClientRect(), x = rect.left + rect.width / 2, y = rect.top + rect.height / 2;
  const cover = document.querySelector('.react-flow__node[data-id="hover-front"]')!;
  const frontRect = cover.getBoundingClientRect(), backRect = card.getBoundingClientRect();
  const overlap = document.elementFromPoint(frontRect.left + 10, backRect.top + 10);
  check(x > frontRect.left && x < frontRect.right && y > frontRect.top && y < frontRect.bottom
    && button.contains(document.elementFromPoint(x, y)) && cover.contains(overlap),
  'The hovered toolbar receives input above a selected neighbour while the overlapping cards keep their order');
  api.setNodes(original);
  await api.setViewport(viewport);
  await settle();
}
async function checkTechniqueToolbar() {
  const technique = { ...normalMapTemplate(location.origin), position: { x: 600, y: 320 } };
  api.setEdges([]);
  api.setNodes([technique]);
  await api.setViewport({ x: 0, y: 0, zoom: .63 });
  await settle();
  const card = document.querySelector('.tb-live .tb-node-preview')!;
  card.dispatchEvent(new PointerEvent('pointerover', { bubbles: true, pointerType: 'mouse' }));
  await settle();
  const floating = document.querySelector('.canvas-hover-toolbar[data-active=true]')!;
  const toolbar = floating.querySelector('[role=toolbar]')!;
  const buttons = toolbar.querySelectorAll('button');
  check(buttons.length === 2 && !toolbar.querySelector('[title]'), 'Technique hover shows both actions without native tooltips');
  card.dispatchEvent(new PointerEvent('pointerout', { bubbles: true, pointerType: 'mouse', relatedTarget: document.body }));
  for (let i = 0; i < 30 && floating.matches('[data-active=true]'); i++) await settle();
  check(toolbar.isConnected && floating.matches('[data-active=false]') && getComputedStyle(toolbar).pointerEvents === 'none',
    'The exiting technique toolbar stays mounted for its transition without blocking clicks');
  card.dispatchEvent(new PointerEvent('pointerover', { bubbles: true, pointerType: 'mouse' }));
  await settle();
  check(toolbar.isConnected && floating.matches('[data-active=true]'), 'Moving back during exit reuses the technique toolbar');
  for (const button of buttons) {
    button.focus({ preventScroll: true });
    await settle();
    const label = document.getElementById(button.getAttribute('aria-describedby') ?? '');
    check(label?.textContent === button.getAttribute('aria-label'), `Focused technique action shows the ${button.getAttribute('aria-label')} tooltip`);
  }
  buttons[1].click();
  await settle();
  const preview = document.querySelector<HTMLDialogElement>('.tb-dialog[open]')!;
  preview.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
  await settle();
  check(!preview.open, 'Escape closes the workflow after opening it from the toolbar');
  api.setNodes([{ ...technique, selected: true }, { ...canvasImage('other', 1100, 320), selected: true }]);
  await settle();
  check(!document.querySelector('.tb-tools'), 'Multi-selection hides the individual technique toolbar');
}
async function checkImagePromptScroll() {
  const prompt = Array.from({ length: 32 }, (_, i) => `第 ${i + 1} 行，林间的光与影`).join('\n');
  api.setEdges([]);
  api.setNodes([canvasImage('prompt', 300, 100)]);
  await settle();
  const area = document.querySelector<HTMLElement>('[data-id="prompt"] .image-node-composer-viewport')!;
  const editor = area.querySelector<HTMLElement>('[role="textbox"]')!;
  const line = parseFloat(getComputedStyle(editor).lineHeight);
  editor.focus({ preventScroll: true });
  for (const ratio of ['4:5', '9:16', '16:9']) {
    api.updateNodeData('prompt', { composer: { prompt, quantity: 1, ratio } });
    await settle();
    area.scrollTop = area.scrollHeight;
    await settle();
    const available = area.clientHeight - parseFloat(getComputedStyle(area).paddingBottom);
    check(document.activeElement === editor && area.scrollTop > 0 && area.scrollTop % line === 0
      && editor.offsetHeight - area.scrollTop === Math.floor(available / line) * line,
      `Image ${ratio} ends on a full prompt line while editing`);
    area.scrollTop = 7;
    await settle();
    check(area.scrollTop === 7, `Image ${ratio} allows partial-line scrolling away from the end`);
  }
  api.addNodes(canvasImage('source', 900, 100));
  api.setEdges([{ id: 'ref', source: 'source', sourceHandle: 'result', target: 'prompt', targetHandle: 'image-0' }]);
  editor.blur();
  const fit = prompt.split('\n').slice(0, 14).join('\n');
  api.updateNodeData('prompt', { composer: { prompt: fit, quantity: 1, ratio: '4:5' } });
  await settle();
  editor.focus({ preventScroll: true });
  check(area.scrollHeight === area.clientHeight, 'Fourteen lines fit above the Image reference strip');
  for (const n of [1, 2]) {
    editor.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
    await settle();
    check(area.scrollTop === n * line && area.scrollTop === area.scrollHeight - area.clientHeight,
      `Appending line ${14 + n} follows the new Image scroll limit`);
  }
  const paste = async (text: string) => {
    const clipboardData = new DataTransfer();
    clipboardData.setData('text/plain', text);
    editor.dispatchEvent(new ClipboardEvent('paste', { clipboardData, bubbles: true, cancelable: true }));
    await settle();
  };
  await paste('联系 artist+print@example.com');
  check(editor.textContent?.endsWith('artist+print@example.com') && !document.querySelector('.image-mention-menu'),
    'An email address in the Image prompt does not open the mention picker');
  area.closest('.image-node')!.querySelector<HTMLButtonElement>('[aria-label="提及节点"]')!.click();
  await settle();
  check(document.querySelector('.image-mention-menu'), 'The explicit mention button still works after Latin text');
  editor.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
  await paste('参考@');
  check(document.querySelector('.image-mention-menu'), 'Typing @ directly after Chinese still opens the picker');
  editor.blur();
  api.updateNodeData('prompt', { composer: { prompt: `@Image\n@Image\n${prompt}`, quantity: 1, ratio: '4:5',
    mentions: [{ nodeId: 'source', from: 0, to: 6 }, { nodeId: 'source', from: 7, to: 13 }] } });
  await settle();
  area.scrollTop = area.scrollHeight;
  const [first, second] = editor.querySelectorAll<HTMLElement>('.mention-chip');
  check(first && second && editor.offsetHeight === 34 * line && area.scrollTop % line === 0,
    'Inline Image mentions preserve the line height and scroll limit');
  const chipStyle = getComputedStyle(first);
  check(second.offsetTop - first.offsetTop === line && first.offsetHeight === line
    && chipStyle.backgroundClip === 'padding-box' && chipStyle.borderBottomWidth === '1px',
    'Consecutive Image mention fills have a gap inside their full-height hit areas');
  area.closest<HTMLElement>('.image-node')!.style.setProperty('--type-doc-body-line', '28px');
  api.updateNodeData('prompt', { results: [{ id: 'result', kind: 'image', name: 'result.png',
    url: new URL('./snapshots/image-prompt-node-2026-11-20-v1/tests/generation-preview.png', import.meta.url).href }] });
  await settle();
  area.scrollTop = area.scrollHeight;
  check(area.isConnected && area.clientHeight === 3 * 28 && area.scrollTop % 28 === 0,
    'The compact Image prompt keeps three complete lines when the line height changes');
}
async function run() {
  for (let i = 0; i < 240; i++) { await settle(); if (api?.getNodes().every(n => n.measured?.width)) break; }
  const canvas = document.querySelector<HTMLElement>('.react-flow')!;
  const press = (options: KeyboardEventInit = {}, target = canvas) => target.dispatchEvent(new KeyboardEvent('keydown', { key: 'L', code: 'KeyL', shiftKey: true, bubbles: true, cancelable: true, ...options }));
  await checkHoverToolbarLayer();
  const before = positions(); const viewport = JSON.stringify(api.getViewport()); const edges = JSON.stringify(api.getEdges());
  canvas.focus(); press(); await settle();
  const arranged = positions();
  check(api.getInternalNode('c')!.internals.positionAbsolute.x === 2000 && api.getNode('c')!.position.y === 1000, 'Second workflow preserves its original area and vertical separation');
  const connectedBottom = Math.max(...['a', 'b', 'c', 'd'].map(id => {
    const node = api.getInternalNode(id)!;
    return node.internals.positionAbsolute.y + node.measured.height!;
  }));
  const isolated = api.getInternalNode('isolated')!.internals.positionAbsolute;
  check(isolated.x === -500.3 && isolated.y === connectedBottom + 64, 'Selected isolated node moves below connected workflows with a 64-unit gap');
  check(arranged !== before && api.getNode('a')!.position.x < api.getNode('b')!.position.x, 'Shift+L arranges dependency left to right at 63% zoom');
  check(api.getInternalNode('fixed')!.internals.positionAbsolute.x === 1100 && JSON.stringify(api.getEdges()) === edges && JSON.stringify(api.getViewport()) === viewport, 'Unselected node, edges and viewport unchanged');
  press(); await settle(); check(positions() === arranged, 'Repeated arrange is idempotent');
  canvasHistoryShortcut('undo'); await settle(); check(positions() === before, 'One undo restores whole selection');
  canvasHistoryShortcut('redo'); await settle(); check(positions() === arranged, 'Redo restores layout');
  canvasHistoryShortcut('undo'); await settle();
  for (const options of [{ repeat: true }, { isComposing: true }, { ctrlKey: true }, { shiftKey: false }]) { press(options); await settle(); check(positions() === before, 'Guarded key does not arrange'); }
  const input = document.createElement('input'); canvas.append(input); input.focus(); press({}, input); await settle(); check(positions() === before, 'Typing is protected'); input.remove();
  const dialog = document.createElement('div'); dialog.setAttribute('role', 'dialog'); document.body.append(dialog); canvas.focus(); press(); await settle(); check(positions() === before, 'Open dialog blocks shortcut'); dialog.remove();
  api.setNodes(nodes => nodes.map(n => ({ ...n, selected: false }))); await settle(); press(); await settle(); check(positions() === before, 'Empty selection does not rearrange whole canvas');
  api.updateNodeData('b', { results: [{ id: 'prior', kind: 'image', name: 'prior.png',
    url: new URL('./snapshots/image-prompt-node-2026-11-20-v1/tests/generation-preview.png', import.meta.url).href }] });
  api.setNodes(nodes => nodes.map(node => ({ ...node, selected: node.id === 'a' || node.id === 'b' })));
  await settle();
  tasks.update(() => ['a', 'b'].map(nodeId => ({
    id: nodeId, batchId: 'layout', nodeId, model: 'image', createdAt: Date.now(),
    started: Date.now(), progress: 10, state: 'Running',
  })));
  await settle();
  const wire = document.querySelector<SVGPathElement>('.react-flow__edge[data-id="ab"] .workflow-wire')!;
  for (const [id, selector, side, distance] of [
    ['a', '.image-node-output-visual', 'right', 0],
    ['b', '[data-connection-port="image"] .image-node-port', 'left', wire.getTotalLength()],
  ] as const) {
    const node = document.querySelector(`[data-id="${id}"] .image-node[aria-busy="true"]`)!;
    const card = node.querySelector('.image-node-card')!.getBoundingClientRect();
    const port = node.querySelector(selector)!.getBoundingClientRect();
    const end = wire.getPointAtLength(distance).matrixTransform(wire.getScreenCTM()!);
    check(port.width > 0 && Math.hypot(end.x - card[side], end.y - port.y - port.height / 2) < 1,
      `Selected generating Image ${id} anchors its wire at the ${side} card edge on the port row`);
  }
  for (const id of ['a', 'b']) {
    const running = document.querySelector(`[data-id="${id}"] .image-node[aria-busy="true"]`)!;
    const surface = running.querySelector('.image-node-surface')!;
    check(running.classList.contains('is-selected') && running.querySelector<HTMLElement>('[role="textbox"]')!.isContentEditable
      && getComputedStyle(surface).visibility === 'visible' && surface.getBoundingClientRect().height > 0
      && !running.querySelector('.image-node-toolbar'), `Multi-selected generating Image ${id} hides its toolbar and keeps its prompt editable`);
  }
  api.setNodes(nodes => nodes.map(node => ({ ...node, selected: node.id === 'a' })));
  await settle();
  const toolbar = document.querySelector('[data-id="a"] .image-node-toolbar-bridge')!;
  check(getComputedStyle(toolbar).visibility === 'visible' && toolbar.getBoundingClientRect().height > 0,
    'Returning to a single generating Image shows its toolbar again');
  const wideRing = document.querySelector<HTMLElement>('[data-id="a"] .image-node-generation-ring')!;
  const sweep = wideRing.querySelector<HTMLElement>('.image-node-generation-light')!;
  check(wideRing.offsetWidth === 896 && wideRing.offsetHeight === 384 && sweep.offsetWidth === sweep.offsetHeight
    && sweep.offsetWidth >= Math.hypot(wideRing.offsetWidth, wideRing.offsetHeight),
  'The rotating sweep covers all corners of a 21:9 Image');
  tasks.update(() => []);
  api.setNodes(nodes => [...nodes, ...Array.from({ length: 3 }, (_, i) => canvasImage(`mention-${i}`, 3200 + i * 500, 1600))]);
  await settle();
  document.querySelector<HTMLButtonElement>('[data-id="a"] [aria-label="提及节点"]')!.click();
  await settle();
  const picker = document.querySelector<HTMLElement>('.image-mention-menu')!;
  check(picker && picker.getBoundingClientRect().width === 256 && picker.getBoundingClientRect().height <= 278,
    'Image @ uses Flora’s 256px picker with a bounded scroll viewport');
  const scroller = picker.querySelector<HTMLElement>('.image-mention-scroll')!;
  const shellBounds = picker.getBoundingClientRect(), scrollBounds = scroller.getBoundingClientRect();
  check(scrollBounds.right <= shellBounds.right - 3 && scrollBounds.top >= shellBounds.top + 3
    && getComputedStyle(picker).overflow === 'hidden' && getComputedStyle(scroller.parentElement!).overflow === 'hidden',
    'The scrollbar stays inset inside both rounded clipping layers');
  const track = picker.querySelector<HTMLElement>('[data-slot="scroll-area-scrollbar"][data-orientation="vertical"][data-overflow]');
  const thumb = track?.querySelector<HTMLElement>('[data-slot="scroll-area-thumb"]');
  check(track?.offsetWidth === 14 && track.getBoundingClientRect().right === scrollBounds.right
    && scroller.clientWidth === scrollBounds.width,
    'The overflowing mention list has a 14px overlay track without a native scrollbar gutter');
  check(thumb?.offsetWidth === 4 && scrollBounds.right - thumb.getBoundingClientRect().right === 4,
    'The resting mention scrollbar thumb is 4px wide and inset 4px from the viewport edge');
  const optionBounds = picker.querySelector<HTMLElement>('[role=option]')!.getBoundingClientRect();
  check(scrollBounds.right - optionBounds.right === 16,
    'Mention options leave 16px of clearance at the scrollbar edge');
  const flowViewport = document.querySelector<HTMLElement>('.react-flow__viewport')!;
  const transform = flowViewport.style.transform;
  flowViewport.style.transform = transform;
  scroller.dispatchEvent(new WheelEvent('wheel', { deltaY: 120, bubbles: true, cancelable: true }));
  scroller.scrollTop = 90;
  await settle();
  check(document.querySelector('.image-mention-menu') === picker && scroller.scrollTop > 0,
    'Scrolling an ungenerated Image picker and rewriting the same viewport transform keep the picker open');
  // The result log sits above the canvas; let its newly appended line settle
  // before measuring whether keyboard navigation scrolls the page.
  await settle();
  const pageTop = document.documentElement.scrollTop;
  const prompt = document.querySelector<HTMLElement>('[data-id="a"] [role="textbox"]')!;
  prompt.dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true, cancelable: true }));
  await settle();
  const last = picker.querySelector<HTMLElement>('[aria-selected="true"]')!.getBoundingClientRect();
  check(last.bottom <= picker.getBoundingClientRect().bottom && document.documentElement.scrollTop === pageTop && flowViewport.style.transform === transform,
    'Keyboard scrolling keeps the selected row visible without scrolling or zooming the canvas');
  prompt.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
  await settle();
  check(!document.querySelector('.image-mention-menu'), 'Escape still dismisses the Image picker');

  const groupId = 'auto-arrange-group';
  const groupMembers = [
    canvasImage('group-a', 420, 220), canvasImage('group-b', 420, 740), canvasImage('group-target', 1000, 360),
  ].map(node => ({ ...node, selected: true }));
  api.setNodes(groupSelectedNodes(groupMembers, groupId).map(node => ({ ...node, selected: node.id === groupId })));
  api.setEdges(groupMembers.slice(0, 2).map((node, index) => ({
    id: `${node.id}-target`, source: node.id, sourceHandle: 'result', target: 'group-target', targetHandle: `image-${index}`,
  })));
  await settle();
  const alignment = document.querySelector<HTMLButtonElement>('.canvas-group-toolbar [aria-label="对齐与分布"]')!;
  alignment.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
  await settle();
  const automatic = Array.from(document.querySelectorAll<HTMLElement>('[role="menuitem"]'))
    .find(item => item.textContent?.trim() === '自动整理')!;
  automatic.click();
  await settle();
  const [first, second, target] = groupMembers.map(node => api.getInternalNode(node.id)!);
  const firstPosition = first.internals.positionAbsolute;
  const secondPosition = second.internals.positionAbsolute;
  check(firstPosition.x === secondPosition.x && secondPosition.y - firstPosition.y === first.measured.height! + 64
    && target.internals.positionAbsolute.x - firstPosition.x === Math.max(first.measured.width!, second.measured.width!) + 64,
    'Group Auto stacks two upstream nodes without overlap and puts their shared target to the right');
  await checkTechniqueToolbar();
  await checkImagePromptScroll();
  result.dataset.result = 'passed';
}
void run().catch(error => { result.dataset.result = 'failed'; result.textContent += `\nFAIL ${String(error)}`; });
