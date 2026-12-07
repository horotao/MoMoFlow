import { concatControls, concatDefaults, concatKeys, concatSettings } from '../concatText/settings';
import { splitControls, splitDefaults, splitKeys, splitSettings, visibleSplitKeys } from '../splitText/settings';
import { overlayControls, overlayDefaults, overlayKeys, overlaySettings, type Point } from '../overlayImage/settings';
import { snap, type ActionRange } from './range';
import * as Select from '@radix-ui/react-select';
import { useReactFlow, useStore } from '@xyflow/react';
import { ArrowRight, Check, ChevronDown, Image, AlignLeft, RotateCcw, SlidersHorizontal } from 'lucide-react';
import { useContext, useId, useRef, useState } from 'react';
import { CanvasHistoryContext } from '../../../components/useCanvasHistory';
import { ScrollArea } from '../../../components/ui/scroll-area';
import { gradeControls, gradeDefaults, gradeKeys } from '../colorGrade/settings';
import { filterControls, filterKeys, filterSettings, visibleFilterKeys } from '../imageFilter/settings';
import { shaderControls, shaderKeys, shaderSettings, visibleShaderKeys } from '../shaderEffect/settings';
import { tintControls, tintDefaults, tintKeys } from '../colorTint/settings';
import { isCanvasAction, isTextActionType, isActionType, type AppNode, type CanvasAction } from '../../types';
import { canReset, resetAction, controls, defaults, visibleKeys } from '../blur/settings';

type NumericProps = { field: ActionRange; value: number; change: (value: number) => void };
function NumericInput({ field, value, change }: NumericProps) {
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

function NumberControl({ field, value, change }: NumericProps) {
  const history = useContext(CanvasHistoryContext);
  const bounds = { min: field.min, max: field.max, step: field.inputStep ?? field.step };
  return (
    <div
      className="action-range"
      title={
        field === controls.edgeThreshold
          ? '数值越小，越能保留边缘。数值越大，相邻颜色越容易混合。'
          : undefined
      }
    >
      <label>
        {field.label}
        <NumericInput field={field} value={value} change={change} />
      </label>
      <input
        type="range"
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

type Field =
  | (ActionRange & { kind: 'range' | 'point' })
  | { kind: 'select'; label: string; options: Record<string, string> }
  | { kind: 'color' | 'switch' | 'text'; label: string };
type Value = number | string | boolean | Point;

function SelectControl({
  field,
  value,
  change,
  locked,
}: {
  field: Extract<Field, { kind: 'select' }>;
  value: string;
  change: (value: string) => void;
  locked: boolean;
}) {
  const trigger = useRef<HTMLButtonElement>(null);
  const [menu, setMenu] = useState({ open: false, sideOffset: 0, collisionPadding: 0 });

  function toggle(open: boolean) {
    // Radix needs numeric offsets. Keep the same position throughout the exit animation.
    if (!open || !trigger.current) {
      setMenu((current) => ({ ...current, open: false }));
      return;
    }
    const style = getComputedStyle(trigger.current);
    setMenu({
      open: true,
      sideOffset: parseFloat(style.getPropertyValue('--action-menu-offset')),
      collisionPadding: parseFloat(style.getPropertyValue('--action-menu-edge-gap')),
    });
  }

  return (
    <div className="action-choice">
      <span>{field.label}</span>
      <Select.Root disabled={locked} value={value} onValueChange={change} open={menu.open} onOpenChange={toggle}>
        <Select.Trigger ref={trigger} aria-label={field.label} title={field.options[value]}>
          <Select.Value />
          <ChevronDown />
        </Select.Trigger>
        <Select.Portal>
          <Select.Content
            position="popper"
            align="start"
            sideOffset={menu.sideOffset}
            collisionPadding={menu.collisionPadding}
            className="action-menu nodrag nopan nowheel"
            onKeyDown={(e) => e.stopPropagation()}
          >
            <Select.Viewport>
              {Object.entries(field.options).map(([key, label]) => (
                <Select.Item key={key} value={key}>
                  <Select.ItemText>{label}</Select.ItemText>
                  <Select.ItemIndicator>
                    <Check />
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

function Control({
  field,
  value,
  set,
  onColorOpen,
  locked,
}: {
  field: Field;
  value: Value;
  set: (next: Value) => void;
  onColorOpen?: () => void;
  locked: boolean;
}) {
  const history = useContext(CanvasHistoryContext);
  if (field.kind === 'text')
    return <label className="action-string-field">{field.label}
      <input type="text" className="action-string" value={String(value)} onFocus={history.endEditGroup}
        autoComplete="off" spellCheck={false} onChange={event => set(event.target.value)}
        onKeyDown={event => { if (event.key === 'Enter' && !event.nativeEvent.isComposing) event.currentTarget.blur(); }} />
    </label>;
  if (field.kind === 'point' && typeof value === 'object') {
    return (
      <div className="action-range action-point">
        <span>{field.label}</span>
        <div>
          {(['x', 'y'] as const).map(axis => (
            <label key={axis}>
              {axis.toUpperCase()}
              <NumericInput field={{ ...field, label: field.label + ' ' + axis.toUpperCase() }}
                value={Number(value[axis].toFixed(2))} change={n => set({ ...value, [axis]: n })} />
            </label>
          ))}
        </div>
      </div>
    );
  }
  if (field.kind === 'range') return <NumberControl field={field} value={Number(value)} change={set} />;
  if (field.kind === 'select')
    return <SelectControl field={field} value={String(value)} change={set} locked={locked} />;
  if (field.kind === 'color')
    return (
      <label className="action-color">
        {field.label}
        <input type="color" value={String(value)} onClick={onColorOpen} onChange={(e) => set(e.target.value)} />
        <code>{String(value)}</code>
      </label>
    );
  return (
    <label className="action-toggle">
      {field.label}
      <button type="button" role="switch" aria-checked={Boolean(value)} onClick={() => set(!value)} />
    </label>
  );
}

function inspectorData(node: CanvasAction) {
  switch (node.type) {
    case 'concat-text': {
      const values = concatSettings(node.data.settings);
      return {
        label: '拼接文本', title: 'Concat Text',
        description: '拖动输入行调整拼接顺序。分隔符、前缀和后缀支持 \\n 换行和 \\t 制表符。',
        resettable: concatKeys.some(key => values[key] !== concatDefaults[key]),
        fields: concatKeys.map(name => ({ name, field: concatControls[name], value: values[name] })),
      };
    }
    case 'split-text': {
      const values = splitSettings(node.data.settings);
      return {
        label: '分离文本', title: 'Split Text',
        description: '按分隔符、段落、列表项、行数或字符数分离文本，每段输出到一个文本节点。',
        resettable: splitKeys.some(key => values[key] !== splitDefaults[key]),
        fields: visibleSplitKeys(values.splitMode).map(name => ({ name, field: splitControls[name], value: values[name] })),
      };
    }
    case 'overlay-image': {
      const values = overlaySettings(node.data.settings);
      return {
        label: '覆盖图片',
        title: 'Overlay Image',
        description: '将第二张图片叠加到底图上。双击预览可移动、缩放和旋转叠加图。',
        resettable: values.center.x !== overlayDefaults.center.x || values.center.y !== overlayDefaults.center.y
          || values.size.x !== overlayDefaults.size.x || values.size.y !== overlayDefaults.size.y
          || values.rotation !== overlayDefaults.rotation || values.opacity !== overlayDefaults.opacity
          || values.blend !== overlayDefaults.blend,
        fields: overlayKeys.map(name => ({ name, field: overlayControls[name],
          value: name === 'rotation' ? Number(values.rotation.toFixed(2)) : values[name] })),
      };
    }
    case 'image-filter': {
      const values = filterSettings(node.data.settings);
      return {
        label: '图像滤镜',
        title: 'Image Filter',
        description: '选择一种图像滤镜，调整强度和对应参数，实时预览处理结果。',
        resettable: filterKeys.some((k) => values[k] !== filterControls[k].initial),
        fields: visibleFilterKeys(values.filter).map((name) => ({
          name, field: filterControls[name], value: values[name],
        })),
      };
    }
    case 'shader-effect': {
      const values = shaderSettings(node.data.settings);
      return {
        label: '着色器效果',
        title: 'Shader Effect',
        description: '选择一种图片效果，调整强度和对应参数，实时预览处理结果。',
        resettable: shaderKeys.some((k) => values[k] !== shaderControls[k].initial),
        fields: visibleShaderKeys(values.effect).map((name) => ({
          name,
          field: shaderControls[name],
          value: values[name],
        })),
      };
    }
    case 'color-tint': {
      const values = { ...tintDefaults, ...node.data.settings };
      return {
        label: '颜色着色',
        title: 'Color Tint Image',
        description: '选择着色颜色和混合模式，调整颜色融入原图的强度。',
        resettable: tintKeys.some((k) => values[k] !== tintDefaults[k]),
        fields: tintKeys.map((name) => ({ name, field: tintControls[name], value: values[name] })),
      };
    }
    case 'color-grade': {
      const values = { ...gradeDefaults, ...node.data.settings };
      return {
        label: '色彩校正',
        title: 'Color Grade Image',
        description: '调整图片的色温、对比度、饱和度、亮度、高光、阴影、色调和色相。',
        resettable: gradeKeys.some((k) => values[k] !== gradeDefaults[k]),
        fields: gradeKeys.map((name) => ({ name, field: gradeControls[name], value: values[name] })),
      };
    }
    case 'blur': {
      const values = { ...defaults, ...node.data.settings };
      return {
        label: '模糊',
        title: 'Blur',
        description: '模糊整张图片，或用画笔在局部涂抹。支持高斯、动感、径向、移轴和散景等效果。',
        resettable: canReset(node.data),
        fields: visibleKeys(values).map((name) => ({ name, field: controls[name], value: values[name] })),
      };
    }
  }
}

function Inspector({ node, locked }: { node: CanvasAction; locked: boolean }) {
  const [open, setOpen] = useState(true);
  const controlsId = useId();
  const { updateNodeData } = useReactFlow<AppNode>();
  const { label, title, description, resettable, fields } = inspectorData(node);
  const textAction = isTextActionType(node.type);
  const history = useContext(CanvasHistoryContext);
  const editingColor = useRef<string>();
  function startColorEdit() {
    editingColor.current = undefined;
  }
  function change(name: string, kind: Field['kind'], value: Value) {
    if (locked) return;
    if (node.type === 'image-filter') {
      // Split distinct picker sessions, but keep live changes within one picker together.
      if (kind === 'color' && editingColor.current !== name) history.endEditGroup();
      editingColor.current = kind === 'color' ? name : undefined;
    }
    if (kind === 'select' || kind === 'switch') history.endEditGroup();
    const patch = <T extends object>(settings: T) => ({ settings: { ...settings, [name]: value } });
    updateNodeData(node.id, (current) => {
      if (!isCanvasAction(current) || current.type !== node.type) return {};
      return patch(current.data.settings);
    });
  }
  return (
    <aside
      className="action-inspector nodrag nopan nowheel" data-action={node.type}
      aria-label={label + '检查器'}
      onPointerDown={(e) => e.stopPropagation()}
      onDoubleClick={(e) => e.stopPropagation()}
      onWheel={(e) => e.stopPropagation()}
      onKeyDown={(e) => {
        if (!(e.ctrlKey || e.metaKey)) e.stopPropagation();
      }}
    >
      <ScrollArea className="action-scroll" viewportClassName="action-scroll-view">
        <section className="action-info">
          <strong>{title}</strong>
          <p>{description}</p>
          <footer>
            {(resettable || textAction) && (
              <button
                className="action-reset"
                type="button"
                disabled={locked || !resettable}
                title={node.type !== 'blur' ? '恢复默认参数，可撤销' : '恢复默认参数并清除笔迹，可撤销'}
                aria-label="重置动作"
                onClick={(event) => {
                  // Keep undo shortcuts on the canvas after reset.
                  event.currentTarget.closest<HTMLElement>('.react-flow')?.focus({ preventScroll: true });
                  history.endEditGroup();
                  updateNodeData(node.id, node.type !== 'blur' ? { settings: {} } : resetAction());
                }}
              >
                <RotateCcw />
                重置动作
              </button>
            )}
            {textAction ? <><AlignLeft />文本</> : <><Image />图片</>}
            {node.type === 'overlay-image' && <><Image />图片</>}
            <ArrowRight />
            {textAction ? <><AlignLeft />文本</> : <><Image />图片</>}
          </footer>
        </section>
        <section className="action-controls" data-action={node.type}>
          <button
            type="button"
            className="action-disclosure"
            aria-expanded={open}
            aria-controls={controlsId}
            onClick={() => setOpen(!open)}
          >
            <SlidersHorizontal />
            参数
            <ChevronDown />
          </button>
          <div id={controlsId} className="action-fields" aria-hidden={!open} {...(open ? {} : { inert: '' })}>
            <div>
              <fieldset disabled={locked}>
                {fields.map(({ name, field, value }) => (
                  <Control
                    key={name}
                    field={field}
                    value={value}
                    locked={locked}
                    onColorOpen={node.type === 'image-filter' ? startColorEdit : undefined}
                    set={(next) => {
                      if (node.type !== 'image-filter' || next !== value) change(name, field.kind, next);
                    }}
                  />
                ))}
              </fieldset>
            </div>
          </div>
        </section>
      </ScrollArea>
    </aside>
  );
}

export function ActionInspector() {
  const node = useStore((state) => {
    const selected = state.nodes.filter((n) => n.selected);
    return selected.length === 1 && isActionType(selected[0].type)
      ? (selected[0] as CanvasAction)
      : undefined;
  });
  return node ? (
    <Inspector key={node.id} node={node} locked={!!node.data.locked || node.deletable === false} />
  ) : null;
}
