import assert from 'node:assert/strict';
import test from 'node:test';
import type { Edge } from '@xyflow/react';
import { selectWires, wiresInSelection, type WireEndpoints } from './wireSelection.ts';

const wires: WireEndpoints = new Map([
  ['horizontal', { start: { x: 0, y: 0 }, end: { x: 400, y: 0 } }],
  ['curve', { start: { x: 0, y: 20 }, end: { x: 400, y: 220 } }],
  ['nearby', { start: { x: 0, y: 130 }, end: { x: 400, y: 130 } }],
]);

test('a thin marquee selects just the visible strokes it crosses after pan and zoom', () => {
  for (const zoom of [.16, .5, 1, 2]) {
    const rect = { x: 200 * zoom - 40, y: 75, width: 0, height: 122 * zoom };
    assert.deepEqual(wiresInSelection(wires, rect, [-40, 75, zoom]), new Set(['horizontal', 'curve']));
  }
});

test('overlapping a curve bounding box or its invisible click target is insufficient', () => {
  assert.equal(wiresInSelection(wires, { x: 10, y: 100, width: 20, height: 25 }, [0, 0, 1]).size, 0);
  assert.deepEqual(wiresInSelection(wires, { x: 10, y: 129, width: 20, height: 0 }, [0, 0, 1]), new Set(['nearby']));
});

test('vertical, backwards and coincident endpoints use the drawn path', () => {
  const paths: WireEndpoints = new Map([
    ['vertical', { start: { x: 50, y: 0 }, end: { x: 50, y: 100 } }],
    ['backwards', { start: { x: 100, y: 0 }, end: { x: 0, y: 100 } }],
    ['point', { start: { x: 50, y: 50 }, end: { x: 50, y: 50 } }],
  ]);
  assert.deepEqual(wiresInSelection(paths, { x: 49, y: 49, width: 2, height: 2 }, [0, 0, 1]), new Set(paths.keys()));
  // At t = .1 the backwards curve bends beyond its right endpoint.
  assert.deepEqual(wiresInSelection(paths, { x: 110, y: 2, width: 2, height: 2 }, [0, 0, 1]), new Set(['backwards']));
});

test('shrinking or clearing the box removes old hits and respects non-selectable wires', () => {
  const edge = { source: 'a', target: 'b' };
  const original: Edge[] = [
    { ...edge, id: 'first', selected: true }, { ...edge, id: 'second' },
    { ...edge, id: 'hidden', hidden: true }, { ...edge, id: 'disabled', selectable: false },
  ];
  const both = selectWires(original, () => true);
  assert.deepEqual(both.filter(e => e.selected).map(e => e.id), ['first', 'second']);
  assert.equal(both[0], original[0]);
  assert.equal(selectWires(both, () => true), both);
  const one = selectWires(both, e => e.id === 'second');
  assert.deepEqual(one.filter(e => e.selected).map(e => e.id), ['second']);
  assert.equal(selectWires(one, () => false).some(e => e.selected), false);
  assert.equal(original[0].selected, true);
});
