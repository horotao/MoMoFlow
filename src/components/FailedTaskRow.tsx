import { useId, useLayoutEffect, useRef, useState } from 'react';
import * as Dropdown from '@radix-ui/react-dropdown-menu';
import { HugeiconsIcon } from '@hugeicons/react';
import { Alert02Icon } from '@hugeicons/core-free-icons';
import type { GenerationFailure } from '../nodes/generationFailure';
import './failed-task-row.css';

type Props = {
  label: string;
  failure: GenerationFailure;
  focus?: () => void;
  retry?: () => void;
  remove?: () => void;
};

export function FailedTaskRow({ label, failure, focus, retry, remove }: Props) {
  const [open, setOpen] = useState(false);
  const [overflows, setOverflows] = useState(false);
  const probe = useRef<HTMLSpanElement>(null);
  const id = useId();
  const { title, reason, advice } = failure;
  useLayoutEffect(() => {
    const element = probe.current;
    if (!element) return;
    const measure = () => setOverflows(element.scrollWidth > element.clientWidth);
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    measure();
    return () => observer.disconnect();
  }, [reason]);
  const expandable = Boolean(advice || overflows || reason.includes('\n'));
  const expanded = expandable && open;

  return <div className="failed-task">
    <button type="button" className="failed-task-icon" title={label} aria-label={`定位 ${label}`} disabled={!focus} onClick={focus}>
      <HugeiconsIcon icon={Alert02Icon} size={14} />
    </button>
    <div className="failed-task-copy" title={label}>
      <strong>{title}</strong>
      <span ref={probe} aria-hidden="true" className="failed-task-probe">{reason}</span>
      <div className="failed-task-detail" data-expanded={expanded}>
        <span id={id} key={String(expanded)} className="failed-task-message">
          <span>{reason}</span>
          {expanded && advice && <span className="failed-task-advice">{advice}</span>}
        </span>
        {expandable && <button type="button" className="failed-task-toggle" aria-controls={id}
          aria-expanded={expanded} onClick={() => setOpen(value => !value)}>{expanded ? '收起' : '更多'}</button>}
      </div>
    </div>
    {(retry || remove) && <Dropdown.Root modal={false}>
      <Dropdown.Trigger className="failed-task-actions" aria-label={`${label} 的操作`}>
        <svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
          {[3.25, 8, 12.75].map(x => <circle key={x} cx={x} cy="8" r="1.1" />)}
        </svg>
      </Dropdown.Trigger>
      <Dropdown.Portal>
        <Dropdown.Content className="failed-task-menu nodrag nopan nowheel" side="top" align="end" sideOffset={4}
          collisionPadding={8} onPointerDown={event => event.stopPropagation()} onKeyDown={event => event.stopPropagation()}>
          {retry && <Dropdown.Item title="重新调用，可能再次计费" onSelect={retry}>重试</Dropdown.Item>}
          {remove && <Dropdown.Item onSelect={remove}>清除此任务</Dropdown.Item>}
        </Dropdown.Content>
      </Dropdown.Portal>
    </Dropdown.Root>}
  </div>;
}
