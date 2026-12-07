import { DndContext, KeyboardSensor, PointerSensor, closestCenter, useSensor, useSensors } from '@dnd-kit/core';
import { SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { useReactFlow } from '@xyflow/react';
import { useContext, useMemo } from 'react';
import { CanvasHistoryContext } from '../../../components/useCanvasHistory';
import { ActionInputRow } from '../shared/ActionInput';
import { graphemes } from '../shared/graphemes';
import { reorderInputs, type TextPart } from './settings';

function excerpt(text: string) {
  let summary = '', count = 0;
  for (const { segment } of graphemes(text.trimStart())) {
    if (count === 64) return summary.trimEnd() + '…';
    if (/^\s+$/u.test(segment)) {
      if (summary.endsWith(' ')) continue;
      summary += ' ';
    } else summary += segment;
    count++;
  }
  return summary.trimEnd();
}

function InputRow({ part, duplicate, disabled }: { part: TextPart; duplicate: boolean; disabled: boolean }) {
  const summary = useMemo(() => excerpt(part.text), [part.text]);
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: part.id, disabled });
  // Sortable measures in screen pixels, but the row is inside the canvas transform.
  const translate = transform ? `translate3d(calc(${transform.x}px / var(--canvas-zoom, 1)), calc(${transform.y}px / var(--canvas-zoom, 1)), 0)` : undefined;
  return <ActionInputRow media="text" checked rowRef={setNodeRef} className="concat-input nodrag nopan nokey"
    data-action-interactive={!disabled || undefined} data-action-sortable={!disabled || undefined}
    data-dragging={isDragging || undefined} style={{ transform: translate, transition }}
    {...attributes} {...listeners} aria-label={part.label + ' ' + summary}
    onKeyDownCapture={event => {
      // Keep the canvas selection while the document-level sortable sensor cancels the move.
      if (isDragging && event.key === 'Escape') event.preventDefault();
    }}
    title={duplicate ? part.label + '\n' + summary : undefined} labelTitle={duplicate ? undefined : part.label}>
    {part.label}
  </ActionInputRow>;
}

export function ConcatInputs({ parts, sortable }: { parts: TextPart[]; sortable: boolean }) {
  const { setEdges } = useReactFlow();
  const history = useContext(CanvasHistoryContext);
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }));
  if (!parts.length) return <ActionInputRow media="text" empty>文本片段</ActionInputRow>;
  const counts = new Map<string, number>();
  for (const { label } of parts) counts.set(label, (counts.get(label) ?? 0) + 1);
  const ids = parts.map(part => part.id);
  return <DndContext sensors={sensors} collisionDetection={closestCenter} autoScroll={false}
    onDragEnd={({ active, over }) => {
      if (!sortable || !over || active.id === over.id) return;
      history.endEditGroup();
      setEdges(edges => reorderInputs(edges, ids, String(active.id), String(over.id)));
    }}>
    <SortableContext items={ids} strategy={verticalListSortingStrategy}>
      {parts.map(part => <InputRow key={part.id} part={part} duplicate={counts.get(part.label)! > 1}
        disabled={!sortable || parts.length < 2} />)}
    </SortableContext>
  </DndContext>;
}
