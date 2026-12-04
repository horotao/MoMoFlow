import { useLayoutEffect, type RefObject } from 'react';

export function useCanvasModalPointerBlock(canvas: RefObject<HTMLElement>) {
  useLayoutEffect(() => {
    const element = canvas.current;
    if (!element) return;
    // A descendant selector rooted at body[style*=...] makes Chrome invalidate
    // entire node subtrees whenever their inline drag transforms change.
    // Observe only the body's modal lock, before the next pointer event/paint.
    const sync = () => element.toggleAttribute('data-modal-pointer-blocked', document.body.style.pointerEvents === 'none');
    sync();
    const observer = new MutationObserver(sync);
    observer.observe(document.body, { attributes: true, attributeFilter: ['style'] });
    return () => { observer.disconnect(); element.removeAttribute('data-modal-pointer-blocked'); };
  }, [canvas]);
}
