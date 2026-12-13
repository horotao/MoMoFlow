import { useLayoutEffect, useRef, type RefObject } from 'react';
import type { groupHistory } from './history';

export type HistoryView = 'masonry' | 'list';

// A single-column span lets grid auto-placement pick the shortest column
// without changing the reading, selection or preview order of each day.
function sizeMasonry(grid: HTMLElement, cards: HTMLElement[]) {
  const style = getComputedStyle(grid);
  const gap = parseFloat(style.columnGap);
  const row = parseFloat(style.gridAutoRows);
  const spans = cards.map(card => Math.ceil((card.offsetHeight + gap) / row));
  cards.forEach((card, index) => card.style.setProperty('--gh-rows', String(spans[index])));
}

function stop(animations: Animation[]) {
  for (const animation of animations) animation.cancel();
  animations.length = 0;
}

function translate(x: number, y: number) {
  return `translate(${x}px, ${y}px)`;
}

// Reserve the final row height. Resizing the card itself keeps the corners,
// selection marks and captions in CSS pixels throughout the transition.
function cardMotion(to: DOMRect, width: number, x: number, y: number, opacity: number): PropertyIndexedKeyframes {
  return {
    height: [to.height + 'px', to.height + 'px'],
    width: [width + 'px', to.width + 'px'],
    transform: [translate(x, y), 'none'],
    opacity: [opacity, 1],
  };
}

export function useHistorySize(viewport: RefObject<HTMLDivElement>, mode: HistoryView, groups: ReturnType<typeof groupHistory>) {
  const running = useRef<Animation[]>([]);
  const pinned = useRef<{ index: number; scrollTop: number }>();
  useLayoutEffect(() => {
    pinned.current = undefined;
    const animations = running.current;
    const view = viewport.current;
    const grid = view?.querySelector<HTMLElement>('.gh-cards');
    let observer: ResizeObserver | undefined;
    if (mode === 'masonry' && view && grid) {
      const cards = Array.from(view.querySelectorAll<HTMLElement>('.gh-result'));
      sizeMasonry(grid, cards);
      // Also handle lazy images with no saved dimensions, fonts and window resizes.
      observer = new ResizeObserver(entries => sizeMasonry(grid, entries.map(entry => entry.target as HTMLElement)));
      for (const card of cards) observer.observe(card);
    }
    return () => {
      observer?.disconnect();
      stop(animations);
    };
  }, [groups, mode, viewport]);

  return (apply: (view: HTMLDivElement) => void) => {
    const view = viewport.current;
    if (!view) return;
    const grid = mode === 'masonry' && view.querySelector<HTMLElement>('.gh-cards');
    if (!grid || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      apply(view);
      return;
    }

    // Read the painted geometry before interrupting a drag or reversing direction.
    const style = getComputedStyle(grid);
    const columns = () => style.gridTemplateColumns.split(' ').length;
    const oldColumns = columns();
    const oldWidth = grid.clientWidth;
    const bounds = view.getBoundingClientRect();
    const targets = Array.from(view.querySelectorAll<HTMLElement>('.gh-day, .gh-result'));
    const before = targets.map(element => element.getBoundingClientRect());
    const scrollTop = view.scrollTop;
    apply(view);
    const newColumns = columns();
    const widthChange = oldWidth - grid.clientWidth;
    if (!widthChange && newColumns === oldColumns) return;

    const animations = running.current;
    const interrupted = animations.some(animation => animation.playState === 'running');
    const opacity = interrupted ? targets.map(element => Number(getComputedStyle(element).opacity)) : [];
    stop(animations);
    sizeMasonry(grid, targets.filter(element => element.classList.contains('gh-result')));

    // Keep the first visible row in view even when many rows above it reflow.
    const anchor = pinned.current?.scrollTop === scrollTop ? pinned.current.index :
      before.findIndex((box, i) => targets[i].classList.contains('gh-result')
        && box.top + Math.min(box.width, box.height) / 2 >= bounds.top && box.right > bounds.left && box.left < bounds.right);
    if (anchor < 0) return;
    if (scrollTop > 0) {
      const shift = targets[anchor].getBoundingClientRect().top - before[anchor].top;
      view.scrollTo({ top: view.scrollTop + shift, behavior: 'instant' });
    }
    pinned.current = { index: anchor, scrollTop: view.scrollTop };
    const after = targets.map(element => element.getBoundingClientRect());
    const delta = before[anchor].width - after[anchor].width;
    const gap = parseFloat(style.columnGap);
    const timing = {
      duration: widthChange ? 380 : Math.min(500, 380 + Math.abs(newColumns - oldColumns) * 30),
      easing: !widthChange && interrupted ? 'cubic-bezier(.22,.46,.19,1)' : 'cubic-bezier(.26,.08,.2,1)',
    };

    let dayStart = 0;
    targets.forEach((element, index) => {
      const from = before[index];
      const to = after[index];
      const y = from.top - to.top;
      const visible = Math.min(from.top, to.top) <= bounds.bottom && Math.max(from.bottom, to.bottom) >= bounds.top;
      if (element.classList.contains('gh-day')) {
        dayStart = index + 1;
        if (visible && (y || widthChange)) {
          animations.push(element.animate({
            transform: [translate(from.left - to.left, y), 'none'],
            width: [from.width + 'px', to.width + 'px'],
          }, timing));
        }
        return;
      }
      if (!visible || !to.width) return;

      const x = from.left - to.left;
      const oldColumn = Math.round((from.left - before[dayStart].left) / (from.width + gap));
      const newColumn = Math.round((to.left - after[dayStart].left) / (to.width + gap));
      const alpha = opacity[index] ?? 1;
      const frames = cardMotion(to, from.width, x, y, alpha);
      // Cards crossing columns fade through the move instead of sweeping over their neighbours.
      if (oldColumn !== newColumn) {
        const shift = before[dayStart].left - after[dayStart].left;
        const exit = x - .4 * (shift + oldColumn * delta);
        const enter = .6 * (shift + newColumn * delta);
        frames.transform = [translate(x, y), translate(exit, y - 8), translate(enter, 8), 'none'];
        frames.offset = [0, .4, .4, 1];
        frames.opacity = [alpha, 0, 0, 1];
      }
      animations.push(element.animate(frames, timing));
    });
  };
}
