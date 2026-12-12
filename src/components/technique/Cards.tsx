import { useId, useState } from 'react';
import { GripVertical, Plus, Trash2, X } from 'lucide-react';
import { DndContext, KeyboardSensor, PointerSensor, closestCenter, useSensor, useSensors } from '@dnd-kit/core';
import {
  SortableContext,
  arrayMove,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import type { Edge } from '@xyflow/react';
import { kindName, canOmit, settingName, type Slot } from './model';
import { Description, Media, Tip, Toggle, Upload } from './Controls';
import './imageInputCard.css';

function Card({
  item,
  input,
  required,
  patch,
  remove,
  url,
}: {
  item: Slot;
  input: boolean;
  required: boolean;
  patch: (p: Partial<Slot>) => void;
  remove: () => void;
  url: (f: File) => string;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: item.id,
    disabled: !input,
  });
  const [draft, set] = useState('');
  const placeholderId = useId();
  const side = input ? '输入' : '输出';
  const imageInput = input && item.kind === 'image';
  const nameInput = (
    <input
      aria-label={side + '名称'}
      placeholder={side + '名称'}
      maxLength={40}
      value={item.name}
      aria-invalid={!item.name.trim()}
      onChange={(e) => patch({ name: e.target.value })}
    />
  );
  const add = () => {
    if (draft.trim() && item.presets.length < 100) {
      patch({ presets: [...item.presets, draft.trim()] });
      set('');
    }
  };
  return (
    <article
      className={
        'tb-card tb-refined-card' +
        (imageInput ? ' tb-image-input' : !input ? ' tb-output-card' : '')
      }
      data-dragging={isDragging ? 'true' : undefined}
      ref={setNodeRef}
      style={{
        transform: transform ? 'translate3d(' + transform.x + 'px,' + transform.y + 'px,0)' : undefined,
        transition,
        zIndex: isDragging ? 2 : undefined,
      }}
    >
      <div className="tb-row tb-title">
        {input && (
          <button {...attributes} {...listeners} className="tb-grip" aria-label={'调整顺序 ' + item.name}>
            <GripVertical size={14} />
          </button>
        )}
        <div className="tb-input-name">
          {nameInput}
          <small aria-hidden="true">{item.name.length} / 40</small>
        </div>
        <button aria-label={'移除' + side + ' ' + item.name} onClick={remove}>
          <Trash2 size={14} />
        </button>
      </div>
      <Description
        side={side}
        value={item.description}
        headerCount
        onChange={(description) => patch({ description })}
      />
      {input && (
        <>
          {!item.promptFor && (
            <div className="tb-row tb-optional-row">
              <span className="tb-field-title">设为可选</span>
              <Toggle
                label="设为可选输入"
                value={item.optional}
                disabled={!item.optional && required}
                onChange={() => patch({ optional: !item.optional })}
              />
            </div>
          )}
          {item.kind !== 'text' && (
            <div className="tb-empty-state">
              <div className="tb-field-label">
                <label className="tb-field-title" htmlFor={placeholderId}>
                  空状态提示
                </label>
                <Tip label="空状态提示说明" text="没有提供素材时，输入框内会显示这段文字。" />
              </div>
              <input
                id={placeholderId}
                placeholder={'添加' + kindName[item.kind]}
                value={item.placeholder}
                onChange={(e) => patch({ placeholder: e.target.value })}
              />
            </div>
          )}
        </>
      )}
      {!input && !!item.settings.length && (
        <section className="tb-settings">
          <div className="tb-field-head tb-settings-head">
            <div className="tb-field-label">
              <span className="tb-field-title">显示输出设置</span>
              <Tip text="选择其他人运行此技法时可以调整的参数。" />
            </div>
            <small className="tb-count-inline" data-active={item.enabled.length > 0 ? 'true' : undefined}>
              {item.enabled.length} / {item.settings.length}
            </small>
          </div>
          <div className="tb-settings-list">
            {item.settings.map((key) => {
              const checked = item.enabled.includes(key);
              return (
                <div className="tb-row tb-setting-row" data-checked={checked ? 'true' : undefined} key={key}>
                  <span className="tb-setting-name">{settingName(key)}</span>
                  <Toggle
                    label={'允许调整' + settingName(key)}
                    value={checked}
                    onChange={() =>
                      patch({
                        enabled: checked ? item.enabled.filter((k) => k !== key) : [...item.enabled, key],
                      })
                    }
                  />
                </div>
              );
            })}
          </div>
        </section>
      )}
      <section className="tb-presets-section">
        <div className="tb-field-head">
          <div className="tb-field-label">
            <span className="tb-field-title">预设</span>
            <Tip text="使用此技法时显示的示例内容。" />
          </div>
          {input && <small className="tb-count-inline">{item.presets.length} / 100</small>}
        </div>
        <div className="tb-presets">
          {item.presets.map((value, i) => (
            <div className={'tb-preset tb-' + item.kind} key={i} title={item.kind === 'text' ? value : undefined}>
              <Media kind={item.kind} value={value} />
              {i > 0 && (
                <button
                  aria-label="移除预设"
                  onClick={() => patch({ presets: item.presets.filter((_, j) => i !== j) })}
                >
                  <X size={12} />
                </button>
              )}
            </div>
          ))}
          {input && item.kind !== 'text' && item.presets.length < 100 && (
            <Upload
              kind={item.kind}
              multiple
              label={'添加' + kindName[item.kind] + '预设'}
              onFiles={(files) =>
                patch({ presets: [...item.presets, ...files.slice(0, 100 - item.presets.length).map(url)] })
              }
            >
              <Plus size={16} />
            </Upload>
          )}
        </div>
        {input && item.kind === 'text' && item.presets.length < 100 && (
          <div className="tb-row tb-add">
            <input
              aria-label="添加文本预设"
              placeholder="添加示例提示词"
              value={draft}
              onChange={(e) => set(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  add();
                }
              }}
            />
            <button disabled={!draft.trim()} onClick={add}>
              添加
            </button>
          </div>
        )}
      </section>
    </article>
  );
}
export function Cards({
  items,
  input,
  edges,
  set,
  url,
}: {
  items: Slot[];
  input: boolean;
  edges: Edge[];
  set: (items: Slot[]) => void;
  url: (f: File) => string;
}) {
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );
  return (
    <DndContext
      accessibility={{
        screenReaderInstructions: {
          draggable: '按空格或回车开始排序，用上下方向键移动，再按空格或回车放下，按 Esc 取消。',
        },
        announcements: {
          onDragStart: ({ active }) => '正在移动' + items.find((i) => i.id === active.id)?.name,
          onDragOver: ({ over }) =>
            over ? '移至第 ' + (items.findIndex((i) => i.id === over.id) + 1) + ' 项' : '已移出列表',
          onDragEnd: () => '排序结束',
          onDragCancel: () => '已取消排序',
        },
      }}
      sensors={sensors}
      collisionDetection={closestCenter}
      onDragEnd={({ active, over }) => {
        if (over && over.id !== active.id)
          set(
            arrayMove(
              items,
              items.findIndex((i) => i.id === active.id),
              items.findIndex((i) => i.id === over.id)
            )
          );
      }}
    >
      <SortableContext items={items} strategy={verticalListSortingStrategy}>
        {items.map((item) => (
          <Card
            key={item.id}
            item={item}
            input={input}
            required={input && !canOmit(item.id, items, edges)}
            patch={(patch) => set(items.map((i) => (i === item ? { ...i, ...patch } : i)))}
            remove={() => set(items.filter((i) => i !== item))}
            url={url}
          />
        ))}
      </SortableContext>
    </DndContext>
  );
}
