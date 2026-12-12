import { useContext, useRef, useState } from 'react';
import { CanvasHistoryContext } from '../../../components/useCanvasHistory';
import { snap, type ActionRange } from './range';

type NumericProps = { field: ActionRange; value: number; mixed?: boolean; change: (value: number) => void };
export function NumericInput({ field, value, mixed, change }: NumericProps) {
  const cancel = useRef(false);
  const [draft, setDraft] = useState<string>();
  const history = useContext(CanvasHistoryContext);
  const bounds = { min: field.min, max: field.max, step: field.inputStep ?? field.step };
  return (
    <span className="action-number">
      <input
        type="number"
        aria-label={field.label}
        {...bounds}
        value={draft ?? (mixed ? '' : value)}
        placeholder={mixed ? '各自设置' : undefined}
        onFocus={(e) => {
          history.endEditGroup();
          e.target.select();
        }}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={() => {
          if (cancel.current) {
            cancel.current = false;
            setDraft(undefined);
            return;
          }
          if (draft && Number.isFinite(Number(draft))) change(snap(Number(draft), { ...field, step: bounds.step }));
          setDraft(undefined);
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter') e.currentTarget.blur();
          if (e.key === 'Escape') {
            e.stopPropagation();
            cancel.current = true;
            e.currentTarget.blur();
          }
        }}
      />
    </span>
  );
}

export function NumberControl({ field, value, mixed, change, title }: NumericProps & { title?: string }) {
  const history = useContext(CanvasHistoryContext);
  const bounds = { min: field.min, max: field.max, step: field.inputStep ?? field.step };
  return (
    <div className="action-range" title={title}>
      <label>
        {field.label}
        <NumericInput field={field} value={value} mixed={mixed} change={change} />
      </label>
      <input
        type="range"
        aria-valuetext={mixed ? '各自设置' : undefined}
        aria-label={field.label}
        {...bounds}
        value={value}
        onPointerDown={history.endEditGroup}
        onKeyDown={field.inputStep ? e => {
          const direction = ['ArrowRight', 'ArrowUp'].includes(e.key) ? 1 : ['ArrowLeft', 'ArrowDown'].includes(e.key) ? -1 : 0;
          if (!direction) return;
          e.preventDefault();
          change(Math.max(field.min, Math.min(field.max, value + direction * field.step)));
        } : undefined}
        onChange={(e) => {
          const n = e.target.valueAsNumber;
          change(field.inputStep ? Math.max(field.min, Math.min(field.max, Math.round(n / field.step) * field.step)) : snap(n, field));
        }}
      />
    </div>
  );
}
