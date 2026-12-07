import assert from 'node:assert/strict';
import test from 'node:test';
import { createLibraryNode } from '../components/libraryCatalog.ts';
import { canConnect } from './connectionRules.ts';
import { canvasImageBaseSize } from './canvasImageGeometry.ts';
import { buildQuickImageAction, filterImageActions, moreImageActions, placeQuickImageAction, quickImageActions } from './imageQuickActions.ts';

test('quick and more image actions partition all image action types cleanly', () => {
  assert.deepEqual(quickImageActions.map(item => item.type), ['color-grade', 'image-filter', 'blur']);
  assert.deepEqual(moreImageActions.map(item => item.type), ['color-tint', 'shader-effect', 'overlay-image']);
  assert.equal(moreImageActions.find(item => item.type === 'overlay-image')?.dualInput, true);
  assert.equal(moreImageActions.find(item => item.type === 'color-tint')?.dualInput, false);
});

test('filterImageActions matches Chinese labels, descriptions and English type names', () => {
  assert.equal(filterImageActions(moreImageActions, '').length, moreImageActions.length);
  assert.deepEqual(filterImageActions(moreImageActions, '叠加').map(item => item.type), ['overlay-image']);
  assert.deepEqual(filterImageActions(moreImageActions, 'shader').map(item => item.type), ['shader-effect']);
  assert.deepEqual(filterImageActions(moreImageActions, '混合模式').map(item => item.type), ['color-tint', 'overlay-image']);
  assert.deepEqual(filterImageActions(moreImageActions, '不存在').length, 0);
});

test('placeQuickImageAction places to the right and shifts past overlapping nodes', () => {
  const source = { x: 100, y: 200, width: 384, height: 384 };
  assert.deepEqual(placeQuickImageAction(source, [source]), { x: 548, y: 200 });

  const blocker = { x: 548, y: 200, width: 384, height: 340 };
  assert.deepEqual(placeQuickImageAction(source, [source, blocker]), { x: 996, y: 200 });

  const nonOverlapping = { x: 548, y: 900, width: 384, height: 340 };
  assert.deepEqual(placeQuickImageAction(source, [source, nonOverlapping]), { x: 548, y: 200 });
});

test('buildQuickImageAction creates a selected action node with a valid image connection for all image actions', () => {
  const source = createLibraryNode('image', { x: 100, y: 200 });
  const sourceRect = { x: 100, y: 200, width: canvasImageBaseSize, height: canvasImageBaseSize };

  for (const { type } of [...quickImageActions, ...moreImageActions]) {
    const { node, edge } = buildQuickImageAction(source.id, type, sourceRect, [sourceRect]);
    assert.equal(node.type, type);
    assert.equal(node.selected, true);
    assert.deepEqual(node.position, { x: 100 + canvasImageBaseSize + 64 + canvasImageBaseSize / 2, y: 200 });
    assert.equal(edge.source, source.id);
    assert.equal(edge.target, node.id);
    assert.equal(edge.sourceHandle, 'result');
    assert.equal(edge.targetHandle, 'image-0');
    assert.equal(canConnect(edge, [source, node], []), true);
  }
});
