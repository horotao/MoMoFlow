import { useLayoutEffect, useRef } from 'react';
import { HugeiconsIcon } from '@hugeicons/react';
import { Alert02Icon, Cancel01Icon } from '@hugeicons/core-free-icons';
import type { GenerationFailure } from '../../nodes/generationFailure';
import './generation-notice.css';

export function GenerationWarning({ title, expanded, show }: { title: string; expanded: boolean; show: () => void }) {
  return <button type="button" className="generation-warning nodrag nopan" title={title}
    aria-label="查看生成错误" aria-expanded={expanded} onPointerDown={event => event.stopPropagation()}
    onMouseDown={event => event.preventDefault()} onClick={event => { event.stopPropagation(); show(); }}>
    <HugeiconsIcon icon={Alert02Icon} size="1em" />
  </button>;
}

export function GenerationNotice({ failure, compact, close }: {
  failure: GenerationFailure; compact: boolean; close: () => void;
}) {
  const ref = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    const node = ref.current?.parentElement;
    const controls = node?.querySelector<HTMLElement>(compact ? '.image-node-surface' : '.image-node-footer');
    if (!node || !controls) return;
    // Existing results use the entire compact prompt panel. Empty nodes only lift over the footer.
    const measure = () => node.style.setProperty('--notice-lift', Math.max(44, controls.offsetHeight + (compact ? 0 : 4)) + 'px');
    const observer = new ResizeObserver(measure);
    measure();
    observer.observe(controls);
    return () => { observer.disconnect(); node.style.removeProperty('--notice-lift'); };
  }, [compact]);

  return <aside ref={ref} className="generation-notice nodrag nopan nowheel" role="alert"
    onPointerDown={event => event.stopPropagation()} onClick={event => event.stopPropagation()}>
    <HugeiconsIcon icon={Alert02Icon} size={15} strokeWidth={1.8} aria-hidden="true" />
    <div className="generation-notice-copy">
      <strong>{failure.title}</strong>
      <div>{failure.reason}</div>
      {failure.advice && <div className="generation-notice-advice">{failure.advice}</div>}
    </div>
    <div className="generation-notice-dismiss">
      <button type="button" aria-label="关闭错误提示" onMouseDown={event => event.preventDefault()} onClick={close}>
        <HugeiconsIcon icon={Cancel01Icon} size={16} />
      </button>
    </div>
  </aside>;
}
