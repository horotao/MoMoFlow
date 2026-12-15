import { ReactFlowProvider, useReactFlow, type ReactFlowInstance } from '@xyflow/react';
import { createRoot } from 'react-dom/client';
import { Flow } from '../src/App';
import { createLibraryNode } from '../src/components/libraryCatalog';
import { ModelTasksProvider } from '../src/components/ModelTasksProvider';
import type { AppNode } from '../src/nodes/types';
import { WorkflowStorage } from '../src/persistence/workflowStorage';
import { canvasHistoryShortcut } from './canvasShortcuts';
import '../src/index.css';

const a = createLibraryNode('text', { x: 0, y: 0 });
const b = createLibraryNode('text', { x: 0, y: 450 });
a.data.textComposer.prompt = 'A,B';
b.data.textComposer.prompt = 'C';
const concat = createLibraryNode('concat-text', { x: 500, y: 100 });
const split = createLibraryNode('split-text', { x: 950, y: 100 });
const nodes = [a, b, concat, split].map(node => ({ ...node, selected: false }));
const edges = [[a, concat], [b, concat], [a, split]].map(([source, target], i) =>
  ({ id: String(i), source: source.id, target: target.id, sourceHandle: 'text', targetHandle: 'text' }));
const storage = new WorkflowStorage('text-actions-' + crypto.randomUUID());
let flow: ReactFlowInstance<AppNode>;
function Probe() {
  flow = useReactFlow<AppNode>();
  return null;
}
createRoot(document.getElementById('root')!).render(<ReactFlowProvider><ModelTasksProvider>
  <Flow storage={storage} saved={{ nodes, edges, viewport: { x: 0, y: 0, zoom: .65 }, colorMode: 'dark' }} />
  <Probe />
</ModelTasksProvider></ReactFlowProvider>);

const results = document.getElementById('results')!;
const get = (selector: string) => document.querySelector<HTMLElement>(selector)!;
const frame = () => new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
const check = (ok: boolean, message: string) => {
  if (!ok) throw new Error(message);
  results.textContent += 'PASS ' + message + '\n';
};
async function until(ready: () => boolean) {
  const end = performance.now() + 5000;
  while (!ready()) {
    if (performance.now() > end) throw new Error('Timed out waiting for ' + ready);
    await frame();
  }
}

async function sort() {
  const row = get('.concat-input'), preview = get('.concat-text-preview');
  const start = row.getBoundingClientRect();
  const pointer = async (type: string, dx: number, dy: number) => {
    row.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, isPrimary: true, pointerType: 'mouse',
      pointerId: 1, button: 0, buttons: type === 'pointerup' ? 0 : 1, clientX: start.x + 12 + dx, clientY: start.y + 10 + dy }));
    await frame();
  };
  await pointer('pointerdown', 0, 0);
  await pointer('pointermove', 5, 0);
  check(!row.dataset.dragging, 'Small movements do not start sorting');
  await pointer('pointermove', 6, 0);
  check(row.dataset.dragging === 'true', 'Sorting starts beyond five screen pixels');
  await pointer('pointermove', 38, 29);
  const held = row.getBoundingClientRect();
  check(Math.abs(held.x - start.x - 38) < 1 && Math.abs(held.y - start.y - 29) < 1 &&
    getComputedStyle(row).opacity === '0.5' && preview.textContent === 'A,B\nC', 'Unselected row follows both axes at 65% without committing');
  await pointer('pointerup', 38, 29);
  check(preview.textContent === 'C\nA,B', 'Drop updates preview');
  canvasHistoryShortcut('undo');
  await frame();
  check(preview.textContent === 'A,B\nC', 'Undo restores order');
  canvasHistoryShortcut('redo');
  await frame();
  check(preview.textContent === 'C\nA,B', 'Redo restores order');
}

async function keyboardSort() {
  const selected = [concat.id, split.id];
  flow.setNodes(all => all.map(n => ({ ...n, selected: selected.includes(n.id) })));
  await frame();
  const positions = () => JSON.stringify(selected.map(id => flow.getNode(id)?.position));
  const before = positions();
  for (const end of ['Escape', 'Space']) {
    const row = get('.concat-input');
    row.focus();
    const press = async (code: string) => {
      for (const type of ['keydown', 'keyup']) {
        row.dispatchEvent(new KeyboardEvent(type, { key: code === 'Space' ? ' ' : code, code, bubbles: true, cancelable: true }));
      }
      await frame();
    };
    await press('Space');
    await until(() => !!row.dataset.dragging);
    await press('ArrowDown');
    check(positions() === before, 'Arrow keys leave both selected nodes in place');
    await press(end);
    await until(() => !row.dataset.dragging);
    check(get('.concat-text-preview').textContent === (end === 'Escape' ? 'C\nA,B' : 'A,B\nC') &&
      positions() === before && selected.every(id => flow.getNode(id)?.selected), end + ' only affects input order');
  }
}

async function emptySlots() {
  const button = get('.react-flow__node-split-text .action-run') as HTMLButtonElement;
  const snapshot = () => JSON.stringify(flow.getEdges().filter(e => e.source === split.id)
    .map(edge => [edge, flow.getNode(edge.target)?.data]));
  const before = snapshot();
  const change = async (prompt: string) => {
    flow.updateNodeData(a.id, { textComposer: { ...a.data.textComposer, prompt } });
    await frame();
  };
  flow.updateNodeData(split.id, { settings: { separator: ',', skipEmpty: false } });
  await change(',,');
  check(document.querySelectorAll('.split-text-preview li').length === 3 && button.disabled &&
    get('.react-flow__node-split-text .action-preview').tabIndex === 0, 'All empty slots remain previewable without enabling run');
  button.click();
  await frame();
  check(button.getAttribute('aria-busy') === 'false' && snapshot() === before, 'Empty slots preserve results, histories and wires');
  await change('X,,Z');
  check(!button.disabled, 'A partial split can still run');
  flow.updateNodeData(split.id, { settings: { separator: ',', skipEmpty: false, trimParts: false } });
  await change(', ,');
  check(!button.disabled, 'Untrimmed spaces are valid output');
}

async function resultFade() {
  const area = get('.split-result-viewport');
  const field = area.querySelector('textarea')!;
  const set = (text: string) => {
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(field, text);
    field.dispatchEvent(new Event('input', { bubbles: true }));
  };
  const original = field.value;
  const top = () => area.hasAttribute('data-scroll-fade-top');
  const bottom = () => area.hasAttribute('data-scroll-fade-bottom');
  set('line\n'.repeat(100));
  await until(bottom);
  check(!top() && getComputedStyle(area).scrollPaddingTop === '32px', 'Long results initially fade only at the bottom');
  area.scrollTop = area.scrollHeight;
  await until(top);
  check(!bottom(), 'Scrolling to the end switches the fade to the top');
  area.style.setProperty('--action-text-result-fade-size', '24px');
  check(getComputedStyle(area).scrollPaddingTop === '24px', 'Result fade tokens work outside the action card');
  set(original);
  await until(() => !top() && !bottom());
  check(field.value === original, 'Short results lose both fades after editing');
}

async function run() {
  await until(() => !!get('.concat-input') && !!get('.split-text-preview'));
  await frame();
  const icon = get('.react-flow__node-split-text .action-source-icon svg');
  const inputs = document.querySelectorAll('.concat-input .action-source-icon');
  check(inputs.length === 2 && Array.from(inputs).every(input =>
    !input.textContent && icon.isEqualNode(input.querySelector('svg'))), 'Connected inputs keep the Split Text icon');
  const titles = Array.from(document.querySelectorAll<HTMLElement>('.concat-input'), row => row.title);
  check(titles[0].endsWith('\nA,B') && titles[1].endsWith('\nC'), 'Same-name rows expose distinct source summaries');
  await sort();
  await keyboardSort();
  flow.updateNodeData(concat.id, { locked: true });
  await frame();
  check(get('.concat-input').getAttribute('aria-disabled') === 'true', 'Locked inputs cannot be reordered');
  flow.updateNodeData(concat.id, { locked: false });
  for (const [zoom, hidden] of [[.399, true], [.45, true], [.501, false], [.45, false]] as const) {
    await flow.setViewport({ x: 0, y: 0, zoom });
    await frame();
    check(['concat', 'split'].every(type => get('.' + type + '-text-preview').hidden === hidden), 'Preview visibility at ' + zoom);
  }
  await flow.setViewport({ x: 0, y: 0, zoom: .65 });
  for (const node of [concat, split]) {
    flow.setNodes(all => all.map(n => ({ ...n, selected: n.id === node.id })));
    await frame();
    const panel = get('.action-inspector');
    const centers = Array.from(panel.querySelectorAll('.action-toggle button'), button => {
      const rect = button.getBoundingClientRect();
      return rect.top + rect.height / 2;
    });
    const input = get('.action-string-field:has(+ .action-toggle) input');
    check(centers.length === (node === concat ? 4 : 2) && centers[0] - input.getBoundingClientRect().bottom === 20 &&
      centers.slice(1).every((center, i) => center - centers[i] === 28), node.type + ' uses compact switch spacing');
    panel.style.setProperty('--action-compact-toggle-height', '34px');
    panel.style.setProperty('--action-control-gap', '11px');
    check(get('.action-toggle').offsetHeight === 34 && getComputedStyle(get('.action-string-field')).gap === '11px',
      node.type + ' responds to shared layout tokens');
    const button = get('.react-flow__node-' + node.type + ' .action-run');
    const instant = matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (instant) {
      flow.updateNodeData(node.id, { label: 'Renamed' });
      await frame();
    }
    button.click();
    await frame();
    if (!instant) {
      check(button.getAttribute('aria-busy') === 'true', node.type + ' is running before rename');
      flow.updateNodeData(node.id, { label: 'Renamed' });
    }
    await until(() => button.getAttribute('aria-busy') === 'false');
    await frame();
    const targets = flow.getEdges().filter(e => e.source === node.id);
    check(targets.length === (node === split ? 2 : 1) && targets.every(e =>
      String(flow.getNode(e.target)?.data.label).endsWith(': Renamed')), node.type + ' finishes with the latest name');
  }
  for (const type of ['concat', 'split']) {
    const preview = get('.' + type + '-text-preview');
    preview.style.setProperty('--action-text-preview-padding', '21px');
    check(getComputedStyle(preview).paddingTop === '21px', type + ' reads the shared preview padding');
    preview.style.removeProperty('--action-text-preview-padding');
  }
  await emptySlots();
  await resultFade();
  flow.updateNodeData(b.id, { text: '灰色薄雾中\n'.repeat(120), label: 'Other' });
  await until(() => !!get('.text-node-output-scroll'));
  check(!get('.concat-input').title && get('.concat-input span').title === a.data.label,
    'Unique inputs keep their original name tooltip');
  const output = get('.text-node-output-scroll');
  output.scrollTop = output.scrollHeight / 2;
  await until(() => output.hasAttribute('data-scroll-fade-top'));
  check(!output.hasAttribute('data-scroll-fade-bottom'), 'Text results avoid stacking the generic bottom fade with line motion');
  const motion = output.querySelector<HTMLElement>('.text-result-lines');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (reduced) {
    check(!motion, 'Reduced motion keeps the native text result');
  } else {
    check(Boolean(motion?.inert && motion.querySelector('[style*="scale("]')),
      'Generated text at 65% canvas zoom shrinks at the top');
    const viewport = output.getBoundingClientRect();
    const entering = Array.from(motion?.children ?? []).filter(row =>
      row.getBoundingClientRect().top >= viewport.top + viewport.height / 2);
    check(entering.some(row => Number(getComputedStyle(row).opacity) < 1) &&
      entering.every(row => getComputedStyle(row).transform === 'none') && output.scrollWidth === output.clientWidth,
      'Bottom lines fade at their original width without horizontal scrolling');
  }
  const unmasked = (element: Element) => getComputedStyle(element).maskImage === 'none';
  const checkFade = (area: HTMLElement, body: Element, enteringEdit: boolean) => {
    const fade = area.getAnimations().find(animation =>
      (animation.effect as KeyframeEffect).getKeyframes().some(key => '--edge-preview' in key));
    if (reduced) return check(!fade, 'Reduced motion skips the edit transition');
    if (!fade) throw new Error('Missing edit transition');
    const start = body.getBoundingClientRect();
    const scroll = area.scrollTop;
    const duration = Number(fade.effect!.getComputedTiming().duration);
    const sample = (progress: number) => {
      fade.currentTime = duration * progress;
      const rect = body.getBoundingClientRect();
      if (scroll !== area.scrollTop || rect.x !== start.x || rect.y !== start.y || rect.width !== start.width) {
        throw new Error('Edit transition moved text');
      }
      return Number(getComputedStyle(area).getPropertyValue('--edge-preview'));
    };
    const first = sample(.25), last = sample(.75);
    check(first > 0 && first < 1 && last > 0 && last < 1 && (enteringEdit ? first > last : first < last),
      'Edge effects fade ' + (enteringEdit ? 'out' : 'in') + ' without moving the text');
  };
  get('.text-node-editable').click();
  await until(() => !!get('.text-node-result-editor'));
  const field = get('.text-node-result-editor');
  checkFade(output, field, true);
  output.scrollTop += 24;
  await until(() => !output.querySelector('.text-result-lines'));
  check(document.activeElement === field && !output.querySelector('.text-result-lines') &&
    unmasked(output) && unmasked(get('.text-result-host > :first-child')),
    'Editing a generated result shows native text without either edge effect');
  field.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  await until(() => !get('.text-node-result-editor'));
  checkFade(output, get('.text-node-editable'), false);
  check(reduced || !!output.querySelector('.text-result-lines > div'), 'Escape restores the result preview');
  output.scrollTop = 0;
  await until(() => !output.hasAttribute('data-scroll-fade-top'));
  flow.updateNodeData(a.id, { textComposer: { ...a.data.textComposer, prompt: '灰色薄雾中\n'.repeat(60) } });
  const prompt = get(`[data-id="${a.id}"] .image-node-composer-viewport`);
  await until(() => prompt.scrollHeight > prompt.clientHeight + 200);
  const editor = prompt.querySelector<HTMLElement>('.image-node-prompt-editor')!;
  prompt.scrollTop = 120;
  await frame();
  editor.focus({ preventScroll: true });
  checkFade(prompt, editor, true);
  prompt.scrollTop = 168;
  await until(() => !prompt.querySelector('.image-prompt-lines'));
  check(document.activeElement === editor && !prompt.querySelector('.image-prompt-lines') &&
    unmasked(prompt) && unmasked(editor), 'Focused prompts stay clear while scrolling');
  const position = prompt.scrollTop;
  editor.blur();
  checkFade(prompt, editor, false);
  await frame();
  check(position > 0 && prompt.scrollTop === position && (reduced ||
    !!prompt.querySelector('.image-prompt-exit > div') && !!prompt.querySelector('.image-prompt-entry > div')),
    'Blur restores both prompt edges at the current scroll position');
  results.dataset.result = 'passed';
}
void run().catch(error => {
  results.dataset.result = 'failed';
  results.textContent += 'FAIL ' + String(error);
});
