import { useLayoutEffect, type RefObject } from 'react';

type Edges = 'top' | 'both';

export function syncScrollFade(area: HTMLElement, edges: Edges = 'top') {
  const { scrollTop } = area;
  area.toggleAttribute('data-scroll-fade-top', scrollTop > 1);
  if (edges === 'both') {
    area.toggleAttribute('data-scroll-fade-bottom', area.scrollHeight - area.clientHeight - scrollTop > 1);
  }
}

export function useScrollFade(viewport: RefObject<HTMLElement>, edges: Edges | false) {
  useLayoutEffect(() => {
    const area = viewport.current;
    if (!area || !edges) return;
    const sync = () => syncScrollFade(area, edges);
    sync();
    area.addEventListener('scroll', sync, { passive: true });
    // Only the bottom fade depends on changes to content and viewport height.
    const observer = edges === 'both' ? new ResizeObserver(sync) : undefined;
    observer?.observe(area);
    if (area.firstElementChild) observer?.observe(area.firstElementChild);
    return () => {
      observer?.disconnect();
      area.removeEventListener('scroll', sync);
    };
  }, [viewport, edges]);
}
