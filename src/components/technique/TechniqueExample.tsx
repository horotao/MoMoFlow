import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useStore } from '@xyflow/react';
import { inputPort } from '../../nodes/techniquePorts';
import { useCanvasNotifications } from '../CanvasNotificationsContext';
import { Media } from './Controls';
import { PortIcon } from './Preview';
import { presetValue, useAddTechniqueInput } from './useTechniqueInput';
import { kindName, type Slot } from './model';

export function ExampleRow({
  id,
  slot,
  output,
  disabled,
  singleExample,
}: {
  id: string;
  slot: Slot;
  output: boolean;
  disabled: boolean;
  singleExample: boolean;
}) {
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null),
    panel = useRef<HTMLDivElement>(null);
  const timer = useRef<number>();
  const wired = useStore((s) => !output && s.edges.some((e) => e.target === id && e.targetHandle === inputPort(slot)));
  const add = useAddTechniqueInput(id);
  const { show } = useCanvasNotifications();
  const reveal = () => {
    clearTimeout(timer.current);
    setOpen(true);
  };
  const leave = () => {
    timer.current = window.setTimeout(() => setOpen(false), 80);
  };
  useEffect(() => () => clearTimeout(timer.current), []);
  useLayoutEffect(() => {
    const el = panel.current,
      button = trigger.current,
      aside = button?.closest('aside');
    if (!open || !el || !button || !aside) return;
    function position() {
      const box = button!.getBoundingClientRect(),
        side = aside!.getBoundingClientRect();
      if (box.bottom < side.top || box.top > side.bottom) {
        setOpen(false);
        return;
      }
      el!.style.left = Math.max(8, side.left - el!.offsetWidth - 8) + 'px';
      el!.style.top = Math.max(8, Math.min(box.top, window.innerHeight - el!.offsetHeight - 16)) + 'px';
    }
    const outside = (e: Event) => {
      if (!button.contains(e.target as Node) && !el.contains(e.target as Node)) setOpen(false);
    };
    const escape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        if (el.contains(document.activeElement)) button.focus();
        setOpen(false);
      }
    };
    const resize = new ResizeObserver(position);
    resize.observe(el);
    resize.observe(aside);
    position();
    window.addEventListener('resize', position);
    document.addEventListener('scroll', position, true);
    document.addEventListener('pointerdown', outside, true);
    document.addEventListener('focusin', outside, true);
    document.addEventListener('keydown', escape, true);
    return () => {
      resize.disconnect();
      window.removeEventListener('resize', position);
      document.removeEventListener('scroll', position, true);
      document.removeEventListener('pointerdown', outside, true);
      document.removeEventListener('focusin', outside, true);
      document.removeEventListener('keydown', escape, true);
    };
  }, [open]);
  const heading = output ? '输出详情' : '输入详情';
  const kind = kindName[slot.kind];
  const typeLabel = kind + (slot.optional ? ' · 可选' : '');
  const hasMediaThumb = slot.presets.length > 0 && (slot.kind === 'image' || slot.kind === 'video');
  return (
    <div className="tb-example-row" onMouseEnter={reveal} onMouseLeave={leave}>
      <button
        type="button"
        className="tb-example-trigger"
        ref={trigger}
        aria-label={slot.name + ' ' + typeLabel}
        aria-expanded={open}
        aria-haspopup="dialog"
        onFocus={reveal}
        onClick={reveal}
        onKeyDown={(e) => {
          if (e.key === 'ArrowLeft' || (e.key === 'Tab' && !e.shiftKey && open)) {
            e.preventDefault();
            panel.current?.focus();
          }
        }}
      >
        <span className="tb-example-thumb" data-kind={hasMediaThumb ? slot.kind : 'icon'}>
          {hasMediaThumb ? <Media kind={slot.kind} value={slot.presets[0]} /> : <PortIcon kind={slot.kind} />}
        </span>
        <div className="tb-example-meta">
          <span className="tb-example-name">{slot.name}</span>
          <small className="tb-example-kind">{typeLabel}</small>
        </div>
      </button>
      {open &&
        createPortal(
          <div
            className="tb-example nodrag nopan nowheel"
            role="dialog"
            aria-label={heading}
            tabIndex={-1}
            ref={panel}
            onMouseEnter={reveal}
            onMouseLeave={leave}
          >
            <header>{heading}</header>
            <section>
              <b>{slot.name}</b>
              {slot.description && <p>{slot.description}</p>}
              {(singleExample ? slot.presets.slice(0, 1) : slot.presets).map((value, i) => (
                <div key={i} className="tb-sample">
                  <Media kind={slot.kind} value={value} />
                  {!output && !wired && (
                    <button
                      disabled={disabled}
                      onClick={() =>
                        void presetValue(slot, value)
                          .then((v) => add(slot, v))
                          .catch(() => show({ kind: 'model-run', description: '无法读取预设素材。' }))
                      }
                    >
                      添加为输入
                    </button>
                  )}
                </div>
              ))}
              <dl>
                <dt>类型</dt>
                <dd>{kind}</dd>
                {!output && ['image', 'video'].includes(slot.kind) && (
                  <>
                    <dt>宽高比</dt>
                    <dd>不限</dd>
                  </>
                )}
              </dl>
            </section>
          </div>,
          document.body
        )}
    </div>
  );
}
