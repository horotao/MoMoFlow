import { editFade, paintEdgeLine } from './editFade';
import { edgeMask, enteringOpacity, exitingLine, motionEdges } from './imagePromptMotion';

interface Row { y: number; h: number; paragraph: number; block: Element | null; offset: number }

// Markdown headings and list items have different line heights. Measure once
// per layout, converting the rendered rectangles back to unscaled node pixels.
function linesIn(source: HTMLElement) {
  const bounds = source.getBoundingClientRect();
  const rows: Row[] = [];
  if (!bounds.height) return rows;
  const ratio = source.offsetHeight / bounds.height;
  const range = document.createRange();
  const walker = document.createTreeWalker(source, NodeFilter.SHOW_TEXT);
  let block: Element | null = null;
  let offset = 0;
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const parent = node.parentElement!;
    // Leave horizontally scrollable blocks and table cells on their native surface.
    if (!node.textContent?.trim() || parent.closest('pre, table')) continue;
    const current = parent.closest('.text-node-markdown > *');
    if (block !== current) {
      block = current;
      offset = block ? Math.round((block.getBoundingClientRect().top - bounds.top) * ratio) : 0;
    }
    const h = parseFloat(getComputedStyle(parent.closest('p, li, h1, h2, h3, h4, h5, h6') ?? parent).lineHeight);
    range.selectNodeContents(node);
    for (const rect of range.getClientRects()) {
      if (!rect.width) continue;
      const y = Math.round((rect.top - bounds.top + rect.height / 2) * ratio - h / 2);
      const prev = rows[rows.length - 1];
      if (prev && y < prev.y + prev.h / 2) continue;
      rows.push({ y, h, block, offset, paragraph: prev && y <= prev.y + prev.h + 1 ? prev.paragraph : y });
    }
  }
  return rows;
}

// Markdown becomes plain source on click. Use the field's own line grid during
// the fade so formatted glyphs never overlap the editable text.
function fieldLines(field: HTMLTextAreaElement, top: number, height: number): Row[] {
  const h = parseFloat(getComputedStyle(field).lineHeight);
  const end = Math.min(top + height, field.offsetHeight);
  const rows: Row[] = [];
  for (let y = Math.floor(top / h) * h; y < end; y += h) {
    rows.push({ y, h, block: null, offset: 0, paragraph: 0 });
  }
  return rows;
}

function selectionBounds(source: HTMLElement) {
  const selection = document.getSelection();
  if (!selection?.rangeCount || selection.isCollapsed || !source.contains(selection.anchorNode)) return;
  const rect = selection.getRangeAt(0).getBoundingClientRect();
  const bounds = source.getBoundingClientRect();
  if (!rect.height || !bounds.height) return;
  const ratio = source.offsetHeight / bounds.height;
  return { start: (rect.top - bounds.top) * ratio, end: (rect.bottom - bounds.top) * ratio };
}

export function animateResult(area: HTMLElement, source: HTMLElement) {
  const host = source.parentElement!;
  const overlay = document.createElement('div');
  overlay.className = 'text-result-lines';
  overlay.inert = true;
  overlay.ariaHidden = 'true';
  let rows: Row[] | undefined;
  let showSelection = false;
  let lastScroll = -1;
  const blocks = new WeakMap<Element, Element>();
  const editor = () => source.querySelector<HTMLTextAreaElement>('.text-node-result-editor');
  let field = editor();
  const fade = editFade(area, !!field, () => {
    overlay.remove();
    clear();
  });

  // Reuse one slice per visible edge line. Copy only the containing Markdown
  // block, so a long article doesn't get cloned for every row near the edge.
  function sliceAt(index: number, row: Row) {
    let slice = overlay.children[index] as HTMLElement | undefined;
    if (!slice) {
      slice = document.createElement('div');
      const copy = document.createElement('div');
      if (row.block) copy.className = 'text-node-markdown';
      else if (field) {
        copy.className = 'text-node-output-source';
        copy.textContent = field.value;
      } else {
        const preview = source.querySelector('.text-node-editable') ?? source;
        copy.append(...Array.from(preview.childNodes, node => node.cloneNode(true)));
      }
      slice.append(copy);
      overlay.append(slice);
    }
    if (row.block && blocks.get(slice) !== row.block) {
      slice.firstElementChild!.replaceChildren(row.block.cloneNode(true));
      blocks.set(slice, row.block);
    }
    return slice;
  }

  function clear() {
    source.style.removeProperty('mask-image');
    area.style.removeProperty('mask-image');
    overlay.replaceChildren();
  }

  function paint() {
    if (!overlay.parentNode) return;
    const top = Math.max(0, area.scrollTop);
    const height = area.clientHeight;
    const total = area.scrollHeight;
    if (!height || total <= height + 1) return clear();
    lastScroll = top;
    const visible = field ? fieldLines(field, top, height) : (rows ??= linesIn(source));
    const selection = showSelection && selectionBounds(source);
    const content = source.offsetHeight;
    const base = motionEdges(top, height, total, content, parseFloat(getComputedStyle(source).lineHeight));
    const cuts = ['black 0px'];
    let used = 0;
    for (const row of visible) {
      const { y, h } = row;
      if (y >= base.edge) break;
      if (y + h <= top || (selection && selection.end > y && selection.start < y + h)) continue;
      const center = y + h / 2;
      const exiting = base.topStrength && center - top < base.topDepth;
      if (!exiting && (!base.bottomStrength || !base.depth || base.edge - center >= base.depth)) continue;
      const edges = motionEdges(top, height, total, content, h);
      const slice = sliceAt(used++, row);
      slice.style.setProperty('--line-y', y + 'px');
      slice.style.setProperty('--block-y', row.offset + 'px');
      slice.style.height = h + 'px';
      paintEdgeLine(slice, exiting ? exitingLine(edges, center - top) : enteringOpacity(edges, y, row.paragraph, h));
      cuts.push(`black ${y}px, transparent ${y}px ${y + h}px, black ${y + h}px`);
    }
    while (overlay.children.length > used) overlay.lastElementChild!.remove();
    source.style.maskImage = used ? 'linear-gradient(' + cuts.join(',') + ')' : '';
    area.style.maskImage = edgeMask(base, total);
  }

  function invalidate() {
    const next = editor();
    if (next && next === field) return;
    if (field !== next) {
      field = next;
      showSelection = false;
      fade.setEditing(!!field);
    }
    rows = undefined;
    if (!overlay.parentNode) host.append(overlay);
    overlay.replaceChildren();
    paint();
  }
  function select() {
    if (field) return;
    const selection = document.getSelection();
    const inside = !selection?.isCollapsed && source.contains(selection?.anchorNode ?? null);
    if (!showSelection && !inside) return;
    showSelection = inside;
    paint();
  }
  function scroll() {
    if (area.scrollTop !== lastScroll) paint();
  }
  invalidate();
  const mutations = new MutationObserver(invalidate);
  mutations.observe(source, { childList: true, characterData: true, subtree: true });
  const observer = new ResizeObserver(entries => {
    if (entries.some(e => e.target === source)) invalidate();
    else paint();
  });
  // The toolbar changes height and padding equally, leaving the content box fixed.
  observer.observe(area, { box: 'border-box' });
  observer.observe(source);
  document.addEventListener('selectionchange', select);
  function dispose() {
    fade.dispose();
    observer.disconnect();
    mutations.disconnect();
    document.removeEventListener('selectionchange', select);
    clear();
    overlay.remove();
  }
  return { scroll, dispose };
}
