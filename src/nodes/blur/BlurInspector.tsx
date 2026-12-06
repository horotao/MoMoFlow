import * as Select from '@radix-ui/react-select';
import { useReactFlow, useStore } from '@xyflow/react';
import { ArrowRight, Check, ChevronDown, Image, RotateCcw, SlidersHorizontal } from 'lucide-react';
import { useContext, useRef, useState } from 'react';
import { CanvasHistoryContext } from '../../components/useCanvasHistory';
import { ScrollArea } from '../../components/ui/scroll-area';
import { isCanvasBlur, type AppNode, type CanvasBlur } from '../types';
import {
  canReset,
  resetAction,
  controls,
  defaults,
  snap,
  visibleKeys,
  type Key,
  type Settings,
} from './settings';

function NumberControl({
  field,
  value,
  change,
}: {
  field: Extract<(typeof controls)[Key], { kind: 'range' }>;
  value: number;
  change: (value: number) => void;
}) {
  const cancel = useRef(false);
  const [draft, setDraft] = useState<string>();
  const history = useContext(CanvasHistoryContext);
  const bounds = { min: field.min, max: field.max, step: field.step };
  return (
    <div
      className="blur-range"
      title={
        field === controls.edgeThreshold
          ? '数值越小，越能保留边缘。数值越大，相邻颜色越容易混合。'
          : undefined
      }
    >
      <label>
        {field.label}
        <input
          type="number"
          {...bounds}
          value={draft ?? value}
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
            if (draft && Number.isFinite(Number(draft))) change(snap(Number(draft), field));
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
      </label>
      <input
        type="range"
        aria-label={field.label}
        {...bounds}
        value={value}
        onPointerDown={history.endEditGroup}
        onChange={(e) => change(snap(e.target.valueAsNumber, field))}
      />
    </div>
  );
}

function Control({
  name,
  settings,
  change,
  locked,
}: {
  name: Key;
  settings: Settings;
  change: (name: Key, value: Settings[Key]) => void;
  locked: boolean;
}) {
  const field = controls[name],
    value = settings[name];
  const set = (next: Settings[Key]) => change(name, next);
  if (field.kind === 'range') return <NumberControl field={field} value={Number(value)} change={set} />;
  if (field.kind === 'select') {
    const options: Record<string, string> = field.options;
    return (
      <div className="blur-choice">
        <span>{field.label}</span>
        <Select.Root disabled={locked} value={String(value)} onValueChange={set}>
          <Select.Trigger aria-label={field.label} title={options[String(value)]}>
            <Select.Value />
            <ChevronDown size={12} />
          </Select.Trigger>
          <Select.Portal>
            <Select.Content
              position="popper"
              align="end"
              sideOffset={4}
              collisionPadding={8}
              className="blur-menu nodrag nopan nowheel"
              onKeyDown={(e) => e.stopPropagation()}
            >
              <Select.Viewport>
                {Object.entries(options).map(([key, label]) => (
                  <Select.Item key={key} value={key}>
                    <Select.ItemText>{label}</Select.ItemText>
                    <Select.ItemIndicator>
                      <Check size={14} />
                    </Select.ItemIndicator>
                  </Select.Item>
                ))}
              </Select.Viewport>
            </Select.Content>
          </Select.Portal>
        </Select.Root>
      </div>
    );
  }
  if (field.kind === 'color')
    return (
      <label className="blur-color">
        {field.label}
        <input type="color" value={String(value)} onChange={(e) => set(e.target.value)} />
        <code>{value}</code>
      </label>
    );
  return (
    <label className="blur-toggle">
      {field.label}
      <button type="button" role="switch" aria-checked={Boolean(value)} onClick={() => set(!value)} />
    </label>
  );
}

function Inspector({ node, locked }: { node: CanvasBlur; locked: boolean }) {
  const [open, setOpen] = useState(true);
  const { updateNodeData } = useReactFlow<AppNode>();
  const settings = { ...defaults, ...node.data.settings };
  const history = useContext(CanvasHistoryContext);
  function change(name: Key, value: Settings[Key]) {
    if (locked) return;
    const kind = controls[name].kind;
    if (kind === 'select' || kind === 'switch') history.endEditGroup();
    updateNodeData(node.id, (current) =>
      isCanvasBlur(current) ? { settings: { ...current.data.settings, [name]: value } } : {}
    );
  }
  return (
    <aside
      className="blur-inspector nodrag nopan nowheel"
      aria-label="模糊检查器"
      onPointerDown={(e) => e.stopPropagation()}
      onDoubleClick={(e) => e.stopPropagation()}
      onWheel={(e) => e.stopPropagation()}
      onKeyDown={(e) => {
        if (!(e.ctrlKey || e.metaKey)) e.stopPropagation();
      }}
    >
      <ScrollArea className="blur-scroll" viewportClassName="blur-scroll-view">
        <section className="blur-info">
          <strong>Blur</strong>
          <p>模糊整张图片，或用画笔在局部涂抹。支持高斯、动感、径向、移轴和散景等效果。</p>
          <footer>
            {canReset(node.data) && (
              <button
                className="blur-reset"
                type="button"
                disabled={locked}
                title="恢复默认参数并清除笔迹，可撤销"
                aria-label="重置动作"
                onClick={(event) => {
                  // The button disappears on reset. Keep undo shortcuts on the canvas.
                  event.currentTarget.closest<HTMLElement>('.react-flow')?.focus({ preventScroll: true });
                  history.endEditGroup();
                  updateNodeData(node.id, resetAction());
                }}
              >
                <RotateCcw size={12} />
                重置动作
              </button>
            )}
            <Image size={12} />
            图片
            <ArrowRight size={12} />
            <Image size={12} />
            图片
          </footer>
        </section>
        <section className="blur-controls">
          <button
            type="button"
            className="blur-disclosure"
            aria-expanded={open}
            onClick={() => setOpen(!open)}
          >
            <SlidersHorizontal size={12} />
            参数
            <ChevronDown size={14} />
          </button>
          {open && (
            <fieldset disabled={locked}>
              {visibleKeys(settings).map((name) => (
                <Control key={name} name={name} settings={settings} change={change} locked={locked} />
              ))}
            </fieldset>
          )}
        </section>
      </ScrollArea>
    </aside>
  );
}

export function BlurInspector() {
  const node = useStore((state) => {
    const selected = state.nodes.filter((n) => n.selected);
    return selected.length === 1 && selected[0].type === 'blur' ? (selected[0] as CanvasBlur) : undefined;
  });
  return node ? (
    <Inspector key={node.id} node={node} locked={!!node.data.locked || node.deletable === false} />
  ) : null;
}
