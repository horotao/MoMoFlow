import { edgeMask, enteringOpacity, exitingLine, promptBands } from './imagePromptMotion';
import { editFade, paintEdgeLine } from './editFade';
import { bindScrollMotion } from './imagePromptWheel';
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

  function paint() {
    const top = Math.max(0, area.scrollTop);
    if (top === lastTop) return;
    lastTop = top;
    if (!starts.length) starts = paragraphStarts(editor, line);
    const bands = promptBands(top, area.clientHeight, area.scrollHeight, editor.offsetHeight, line);
    const { first, topEnd, bottomStart, bottomEnd } = bands;
    area.style.maskImage = edgeMask(bands, area.scrollHeight);
    host.style.setProperty('--prompt-exit-cut', `${topEnd}px`);
    host.style.setProperty('--prompt-entry-cut', `${bottomStart}px`);
    exit.draw((topEnd - first) / line, first, line, (row, y) => {
      paintEdgeLine(row, exitingLine(bands, y + line / 2 - top));
    });
    let index = 0;
    entry.draw(Math.round((bottomEnd - bottomStart) / line), bottomStart, line, (row, y) => {
      while (index + 1 < starts.length && starts[index + 1] <= y) index++;
      paintEdgeLine(row, enteringOpacity(bands, y, starts[index], line));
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

  measure();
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
  sizes.observe(area, { box: 'border-box' });
  sizes.observe(editor);
  function dispose() {
    sizes.disconnect();
    changes.disconnect();
    area.style.removeProperty('mask-image');
    host.style.removeProperty('--prompt-exit-cut');
    host.style.removeProperty('--prompt-entry-cut');
    exit.remove();
    entry.remove();
  }
  return { paint, dispose };
}

export function bindImagePromptScroll(area: HTMLElement) {
  const editor = area.querySelector<HTMLElement>('.image-node-prompt-editor');
  if (!editor) return;
  return bindScrollMotion(area, () => {
    // Keep wheel easing active, but leave the editable DOM entirely native.
    let preview: ReturnType<typeof animatePrompt> | undefined;
    const editing = () => editor === document.activeElement && editor.isContentEditable;
    const fade = editFade(area, editing(), () => {
      preview?.dispose();
      preview = undefined;
    });
    const sync = () => {
      const active = editing();
      if (!active) preview ??= animatePrompt(area, editor);
      fade.setEditing(active);
    };
    sync();
    editor.addEventListener('focus', sync);
    editor.addEventListener('blur', sync);
    return {
      scroll: () => preview?.paint(),
      dispose() {
        editor.removeEventListener('focus', sync);
        editor.removeEventListener('blur', sync);
        fade.dispose();
        preview?.dispose();
      },
    };
  });
}
