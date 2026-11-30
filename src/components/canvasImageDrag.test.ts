import assert from 'node:assert/strict';
import test from 'node:test';
import { withCanvasImageDrag } from './canvasImageDrag.ts';

for (const [type, data] of [
  ['sunburst', { composer: {} }],
  ['text', { textComposer: {} }],
  ['video', { videoComposer: {} }],
  ['audio', {}],
] as const) {
  test(`${type} composer allows dragging from the card and respects the canvas drag flag`, () => {
    for (const draggable of [true, false]) {
      const node = { id: type, type, position: { x: 12, y: 34 }, draggable, data };
      const result = withCanvasImageDrag(node);
      assert.equal(result.draggable, draggable);
      assert.equal(result.data, node.data);
      assert.equal(result.position, node.position);
      assert.ok(result.dragHandle?.split(', ').includes('.image-node-card'));
      assert.equal('dragHandle' in node, false);
    }
  });
}

test('legacy nodes keep their original drag rules', () => {
  const node = { id: 'legacy', position: { x: 0, y: 0 }, dragHandle: '.custom-heading', data: {} };
  assert.equal(withCanvasImageDrag(node), node);
});
