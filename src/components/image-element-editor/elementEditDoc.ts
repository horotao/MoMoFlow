import { Schema, type Node as ProseNode } from '@tiptap/pm/model';
import { TextSelection, type EditorState, type Transaction } from '@tiptap/pm/state';
import { normalizeOpaqueHex } from '../../lib/color.ts';

export type ElementRefAction = import('../../nodes/elementEditImages').ElementBoxAction;

export interface ElementRefItem {
  id: number;
  label: string;
  moving: boolean;
  action?: ElementRefAction;
  color?: string;
}

export const ELEMENT_EDIT_MAX_LENGTH = 12000;
export const ELEMENT_REF_SYNC_META = 'element-ref-sync';

export const normalizeEditLineEndings = (value: string) => value.replace(/\r\n?/g, '\n');

export const parseElementRefColor = (value: unknown): string | undefined =>
  typeof value === 'string' ? (normalizeOpaqueHex(value) ?? undefined) : undefined;

export const elementRefChipLabel = (item: Pick<ElementRefItem, 'label' | 'moving' | 'action' | 'color'>) =>
  item.action === 'extract' ? `提取“${item.label}”`
  : item.action === 'remove' ? `移除“${item.label}”`
  : item.moving ? `移动“${item.label}”`
  : item.color ? `改色“${item.label}”`
  : `@${item.label}`;

export const elementRefText = (item: Pick<ElementRefItem, 'label' | 'moving' | 'action' | 'color'>) =>
  item.action === 'extract' ? `提取“${item.label}”`
  : item.action === 'remove' ? `移除“${item.label}”`
  : item.moving && item.color ? `移动“${item.label}”并改色为 ${item.color}`
  : item.moving ? `移动“${item.label}”`
  : item.color ? `将“${item.label}”改色为 ${item.color}`
  : `@${item.label}`;

const parseElementRefAction = (value: unknown): ElementRefAction | undefined =>
  value === 'extract' || value === 'remove' ? value : undefined;

export const elementEditSchema = new Schema({
  nodes: {
    doc: { content: 'inline*', whitespace: 'pre' },
    text: { group: 'inline' },
    elementRef: {
      inline: true,
      group: 'inline',
      atom: true,
      selectable: true,
      attrs: {
        id: {},
        label: {},
        moving: { default: false },
        action: { default: null },
        color: { default: null },
      },
      toDOM: node => [
        'span',
        {
          class: 'element-move-ref',
          'data-element-ref-id': String(node.attrs.id),
          contenteditable: 'false',
        },
        elementRefText({
          label: String(node.attrs.label),
          moving: Boolean(node.attrs.moving),
          action: parseElementRefAction(node.attrs.action),
          color: parseElementRefColor(node.attrs.color),
        }),
      ],
      leafText: node => elementRefText({
        label: String(node.attrs.label),
        moving: Boolean(node.attrs.moving),
        action: parseElementRefAction(node.attrs.action),
        color: parseElementRefColor(node.attrs.color),
      }),
    },
  },
});

export function createElementEditDoc(references: readonly ElementRefItem[] = [], text = ''): ProseNode {
  const content: ProseNode[] = references.map(item =>
    elementEditSchema.nodes.elementRef.create({
      id: item.id,
      label: item.label,
      moving: item.moving,
      action: item.action ?? null,
      color: parseElementRefColor(item.color) ?? null,
    }),
  );
  const normalized = normalizeEditLineEndings(text);
  if (normalized) content.push(elementEditSchema.text(normalized));
  return elementEditSchema.nodes.doc.create(null, content);
}

export function hasAnyTypedText(doc: ProseNode): boolean {
  let found = false;
  doc.forEach(node => {
    if (node.isText && (node.text?.length ?? 0) > 0) found = true;
  });
  return found;
}

export function docElementRefIds(doc: ProseNode): Set<number> {
  const ids = new Set<number>();
  doc.forEach(node => {
    if (node.type.name === 'elementRef') ids.add(Number(node.attrs.id));
  });
  return ids;
}

export function serializeElementEditPrompt(doc: ProseNode): string {
  let hasContent = false;
  doc.forEach(node => {
    if (node.isText && /\S/.test(node.text ?? '')) hasContent = true;
  });
  if (!hasContent) return '';

  let out = '';
  let previousWasRef = false;
  doc.forEach(node => {
    if (node.type.name === 'elementRef') {
      const token = elementRefText({
        label: String(node.attrs.label),
        moving: Boolean(node.attrs.moving),
        action: parseElementRefAction(node.attrs.action),
        color: parseElementRefColor(node.attrs.color),
      });
      if (out && !/\s$/.test(out)) out += ' ';
      out += token;
      previousWasRef = true;
      return;
    }
    if (node.isText && node.text) {
      if (previousWasRef && !/^\s/.test(node.text)) out += ' ';
      out += node.text;
      previousWasRef = false;
    }
  });
  return out;
}

export function syncElementRefsTransaction(
  state: EditorState,
  references: readonly ElementRefItem[],
): Transaction | null {
  const refById = new Map<number, ElementRefItem>();
  for (const item of references) refById.set(item.id, item);

  const existing: { pos: number; id: number; label: string; moving: boolean; action: ElementRefAction | null; color: string | null }[] = [];
  const existingIds = new Set<number>();
  state.doc.forEach((node, offset) => {
    if (node.type.name !== 'elementRef') return;
    const id = Number(node.attrs.id);
    existing.push({
      pos: offset,
      id,
      label: String(node.attrs.label),
      moving: Boolean(node.attrs.moving),
      action: parseElementRefAction(node.attrs.action) ?? null,
      color: parseElementRefColor(node.attrs.color) ?? null,
    });
    existingIds.add(id);
  });

  const removed = existing.filter(item => !refById.has(item.id));
  const kept = existing.filter(item => refById.has(item.id));
  const added = references.filter(item => !existingIds.has(item.id));
  const attrsChanged = kept.some(item => {
    const next = refById.get(item.id)!;
    return (
      item.label !== next.label
      || item.moving !== next.moving
      || item.action !== (next.action ?? null)
      || item.color !== (parseElementRefColor(next.color) ?? null)
    );
  });

  if (!removed.length && !added.length && !attrsChanged) return null;

  const tr = state.tr.setMeta(ELEMENT_REF_SYNC_META, true);

  for (const item of kept) {
    const next = refById.get(item.id)!;
    const nextAction = next.action ?? null;
    const nextColor = parseElementRefColor(next.color) ?? null;
    if (item.label !== next.label || item.moving !== next.moving || item.action !== nextAction || item.color !== nextColor) {
      tr.setNodeMarkup(item.pos, undefined, {
        id: next.id,
        label: next.label,
        moving: next.moving,
        action: nextAction,
        color: nextColor,
      });
    }
  }

  if (removed.length === 1 && added.length === 1) {
    const pos = tr.mapping.map(removed[0].pos);
    const chip = elementEditSchema.nodes.elementRef.create({
      id: added[0].id,
      label: added[0].label,
      moving: added[0].moving,
      action: added[0].action ?? null,
      color: parseElementRefColor(added[0].color) ?? null,
    });
    tr.replaceWith(pos, pos + 1, chip);
    if (state.selection.from <= removed[0].pos + 1 && state.selection.to <= removed[0].pos + 1) {
      tr.setSelection(TextSelection.create(tr.doc, pos + 1));
    }
    return tr;
  }

  for (let i = removed.length - 1; i >= 0; i--) {
    const pos = tr.mapping.map(removed[i].pos);
    tr.delete(pos, pos + 1);
  }

  if (added.length > 0) {
    const insertPos = tr.selection.to;
    const chips = added.map(item =>
      elementEditSchema.nodes.elementRef.create({
        id: item.id,
        label: item.label,
        moving: item.moving,
        action: item.action ?? null,
        color: parseElementRefColor(item.color) ?? null,
      }),
    );
    tr.insert(insertPos, chips);
    tr.setSelection(TextSelection.create(tr.doc, insertPos + chips.length));
  }

  return tr;
}
