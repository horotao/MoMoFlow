import { enteringLine, exitingLine, promptBands } from './imagePromptMotion';
import { bindImagePromptWheel } from './imagePromptWheel';
import './imagePromptScroll.css';

// Measure only paragraph boundaries, and only after a layout or text change.
// Convert screen distances back to the editor's coordinates at any canvas zoom.
function paragraphStarts(editor: HTMLElement, height: number) {
  const bounds = editor.getBoundingClientRect();
  const starts = [0];
  if (!bounds.height) return starts;
  const ratio = editor.offsetHeight / bounds.height;
  const range = document.createRange();
  for (const node of editor.childNodes) {
    if (!(node instanceof Text)) continue;
    for (const match of node.data.matchAll(/\n+(?=\S)/g)) {
      const offset = match.index + match[0].length;
      range.setStart(node, offset);
      range.setEnd(node, offset + 1);
      const y = (range.getBoundingClientRect().top - bounds.top) * ratio;
      starts.push(Math.floor(y / height) * height);
    }
  }
  return starts;
}

// Reuse the source's line wrapping without changing its editable DOM.
function makeLayer(editor: HTMLElement, name: string) {
  const layer = document.createElement('div');
  layer.className = `image-prompt-lines ${name}`;
  layer.ariaHidden = 'true';
  layer.inert = true;
  editor.parentElement!.append(layer);
  const rows: HTMLDivElement[] = [];
  function copy(row: HTMLElement) {
    row.firstElementChild!.replaceChildren(...Array.from(editor.childNodes, child => child.cloneNode(true)));
  }
  function draw(count: number, first: number, height: number, style: (row: HTMLDivElement, y: number) => void) {
    while (rows.length > count) rows.pop()!.remove();
    while (rows.length < count) {
      const row = document.createElement('div');
      row.append(document.createElement('div'));
      copy(row);
      layer.append(row);
      rows.push(row);
    }
    rows.forEach((row, index) => {
      const y = first + index * height;
      row.style.setProperty('--line-y', `${y}px`);
      style(row, y);
    });
  }
  return { draw, refresh: () => rows.forEach(copy), remove: () => layer.remove() };
}

function animatePrompt(area: HTMLElement, editor: HTMLElement) {
  const host = editor.parentElement!;
  const exit = makeLayer(editor, 'image-prompt-exit');
  const entry = makeLayer(editor, 'image-prompt-entry');
  let line = 0;
  let starts: number[] = [];
  let lastTop = -1;
  let composing = false;
  let revealSelection = document.activeElement === editor;

  function selectionBounds() {
    const selection = document.getSelection();
    if (!selection?.rangeCount || !editor.contains(selection.anchorNode)) return;
    const rect = selection.getRangeAt(0).getBoundingClientRect();
    const bounds = editor.getBoundingClientRect();
    if (!rect.height || !bounds.height) return;
    const ratio = editor.offsetHeight / bounds.height;
    return { top: (rect.top - bounds.top) * ratio, bottom: (rect.bottom - bounds.top) * ratio };
  }

  function paint() {
    const top = Math.max(0, area.scrollTop);
    if (top === lastTop) return;
    lastTop = top;
    if (!starts.length) starts = paragraphStarts(editor, line);
    const bands = promptBands(top, area.clientHeight, area.scrollHeight, editor.offsetHeight,
      line, revealSelection ? selectionBounds() : undefined);
    const { first, topEnd, topStrength, edge, bottomStart, bottomEnd } = bands;
    area.style.setProperty('--prompt-edge-opacity', String(1 - topStrength));
    host.style.setProperty('--prompt-exit-cut', `${topEnd}px`);
    host.style.setProperty('--prompt-entry-cut', `${bottomStart}px`);
    host.style.setProperty('--prompt-entry-edge', `${edge}px`);
    exit.draw((topEnd - first) / line, first, line, (row, y) => {
      const { scale, blur, opacity } = exitingLine(bands, y + line / 2 - top);
      row.style.transform = `scale(${scale})`;
      row.style.filter = `blur(${blur}px)`;
      row.style.opacity = String(opacity);
    });
    let index = 0;
    entry.draw(Math.round((bottomEnd - bottomStart) / line), bottomStart, line, (row, y) => {
      while (index + 1 < starts.length && starts[index + 1] <= y) index++;
      const { scale, opacity } = enteringLine(bands, y, starts[index], line);
      row.style.transform = `scaleX(${scale})`;
      row.style.opacity = String(opacity);
    });
  }

  function refresh() {
    lastTop = -1;
    paint();
  }
  function measure() {
    line = parseFloat(getComputedStyle(editor).lineHeight);
    starts = [];
    refresh();
  }

  function selectionChanged() {
    revealSelection = true;
    refresh();
  }
  function focus() {
    // ProseMirror restores the caret after focus. The browser's temporary
    // selection at the start of the document must never change the masks.
    document.addEventListener('selectionchange', selectionChanged);
  }
  function blur() {
    document.removeEventListener('selectionchange', selectionChanged);
    composing = false;
    revealSelection = false;
    refresh();
  }
  function compose(event: Event) {
    composing = event.type === 'compositionstart';
    selectionChanged();
  }
  function scroll() {
    if (!composing && revealSelection && document.getSelection()?.isCollapsed) revealSelection = false;
    paint();
  }

  measure();
  if (revealSelection) focus();
  const changes = new MutationObserver(() => {
    starts = [];
    exit.refresh();
    entry.refresh();
    refresh();
  });
  changes.observe(editor, { childList: true, characterData: true, subtree: true });
  const sizes = new ResizeObserver(entries => {
    if (entries.some(item => item.target === editor)) measure();
    else refresh();
  });
  sizes.observe(area);
  sizes.observe(editor);
  const stopWheel = bindImagePromptWheel(area, scroll);
  area.addEventListener('scroll', scroll, { passive: true });
  editor.addEventListener('focus', focus);
  editor.addEventListener('blur', blur);
  editor.addEventListener('compositionstart', compose);
  editor.addEventListener('compositionend', compose);
  return () => {
    stopWheel();
    sizes.disconnect();
    changes.disconnect();
    area.removeEventListener('scroll', scroll);
    editor.removeEventListener('focus', focus);
    editor.removeEventListener('blur', blur);
    editor.removeEventListener('compositionstart', compose);
    editor.removeEventListener('compositionend', compose);
    document.removeEventListener('selectionchange', selectionChanged);
    area.removeAttribute('data-prompt-editing');
    area.style.removeProperty('--prompt-edge-opacity');
    host.style.removeProperty('--prompt-exit-cut');
    host.style.removeProperty('--prompt-entry-cut');
    host.style.removeProperty('--prompt-entry-edge');
    exit.remove();
    entry.remove();
  };
}

export function bindImagePromptScroll(area: HTMLElement) {
  const editor = area.querySelector<HTMLElement>('.image-node-prompt-editor');
  if (!editor) return;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  let stop: (() => void) | undefined;
  const sync = () => {
    stop?.();
    stop = reduced.matches ? undefined : animatePrompt(area, editor);
  };
  sync();
  reduced.addEventListener('change', sync);
  return () => {
    reduced.removeEventListener('change', sync);
    stop?.();
  };
}
