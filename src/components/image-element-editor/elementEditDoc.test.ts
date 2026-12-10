import test from 'node:test';
import assert from 'node:assert/strict';
import { EditorState, TextSelection } from '@tiptap/pm/state';
import {
  createElementEditDoc,
  docElementRefIds,
  elementEditSchema,
  hasAnyTypedText,
  serializeElementEditPrompt,
  syncElementRefsTransaction,
} from './elementEditDoc.ts';

test('serializeElementEditPrompt stays empty when only element chips exist and formats inline chips once user types', () => {
  const onlyChip = createElementEditDoc([{ id: 0, label: '猴子', moving: false }]);
  assert.equal(hasAnyTypedText(onlyChip), false);
  assert.equal(serializeElementEditPrompt(onlyChip), '');

  const chipThenText = createElementEditDoc([{ id: 0, label: '猴子', moving: false }], '改成暖色调');
  assert.equal(hasAnyTypedText(chipThenText), true);
  assert.equal(serializeElementEditPrompt(chipThenText), '@猴子 改成暖色调');

  const midSentence = elementEditSchema.nodes.doc.create(null, [
    elementEditSchema.text('把'),
    elementEditSchema.nodes.elementRef.create({ id: 0, label: '1 · 猴子', moving: false }),
    elementEditSchema.text('和'),
    elementEditSchema.nodes.elementRef.create({ id: 1, label: '2 · 木屋', moving: true }),
    elementEditSchema.text('融为一体'),
  ]);
  assert.equal(serializeElementEditPrompt(midSentence), '把 @1 · 猴子 和 移动“2 · 木屋” 融为一体');
});

test('syncElementRefsTransaction inserts, updates, replaces in place, and removes inline chips cleanly', () => {
  let state = EditorState.create({ schema: elementEditSchema, doc: createElementEditDoc() });

  // Adding first reference inserts inline at pos 0 and advances caret right after chip.
  let tr = syncElementRefsTransaction(state, [{ id: 0, label: '猴子', moving: false }]);
  assert.ok(tr);
  state = state.apply(tr);
  assert.deepEqual([...docElementRefIds(state.doc)], [0]);
  assert.equal(state.selection.from, 1);

  // Typing after chip keeps chip inline at start of the same text flow.
  state = state.apply(state.tr.insertText('改成金色'));
  assert.equal(serializeElementEditPrompt(state.doc), '@猴子 改成金色');

  // Single-selection switch replaces the chip in-place before the typed text.
  tr = syncElementRefsTransaction(state, [{ id: 1, label: '木屋', moving: false }]);
  assert.ok(tr);
  state = state.apply(tr);
  assert.deepEqual([...docElementRefIds(state.doc)], [1]);
  assert.equal(serializeElementEditPrompt(state.doc), '@木屋 改成金色');

  // Additive selection updates existing label numbering and inserts the new chip at caret.
  state = state.apply(state.tr.setSelection(TextSelection.atEnd(state.doc)));
  tr = syncElementRefsTransaction(state, [
    { id: 1, label: '1 · 木屋', moving: true },
    { id: 2, label: '2 · 树', moving: false },
  ]);
  assert.ok(tr);
  state = state.apply(tr);
  assert.equal(serializeElementEditPrompt(state.doc), '移动“1 · 木屋” 改成金色 @2 · 树');

  // No-op when references match current doc.
  assert.equal(
    syncElementRefsTransaction(state, [
      { id: 1, label: '1 · 木屋', moving: true },
      { id: 2, label: '2 · 树', moving: false },
    ]),
    null,
  );
});

test('adding a second reference preserves inline text and removing one keeps the other', () => {
  const monkey = { id: 0, label: '猴子', moving: false };
  const cabin = { id: 1, label: '木屋', moving: false };
  const doc = createElementEditDoc([monkey], '旁边变暖');
  let state = EditorState.create({ doc, selection: TextSelection.create(doc, 3) });
  const both = [{ ...monkey, label: '1 · 猴子' }, { ...cabin, label: '2 · 木屋' }];
  state = state.apply(syncElementRefsTransaction(state, both)!);
  assert.equal(serializeElementEditPrompt(state.doc), '@1 · 猴子 旁边 @2 · 木屋 变暖');
  assert.equal(syncElementRefsTransaction(state, both), null);
  state = state.apply(syncElementRefsTransaction(state, [cabin])!);
  assert.equal(serializeElementEditPrompt(state.doc), '旁边 @木屋 变暖');
});

test('element chips format and sync extract and remove actions like move chips', () => {
  const doc = createElementEditDoc([{ id: 0, label: '猴子', moving: false, action: 'extract' }], '保留细节');
  assert.equal(serializeElementEditPrompt(doc), '提取“猴子” 保留细节');

  let state = EditorState.create({ schema: elementEditSchema, doc });
  assert.equal(syncElementRefsTransaction(state, [{ id: 0, label: '猴子', moving: false, action: 'extract' }]), null);

  state = state.apply(syncElementRefsTransaction(state, [{ id: 0, label: '猴子', moving: false, action: 'remove' }])!);
  assert.equal(serializeElementEditPrompt(state.doc), '移除“猴子” 保留细节');

  state = state.apply(syncElementRefsTransaction(state, [{ id: 0, label: '猴子', moving: false }])!);
  assert.equal(serializeElementEditPrompt(state.doc), '@猴子 保留细节');
});
