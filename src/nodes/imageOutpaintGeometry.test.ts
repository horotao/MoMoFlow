import assert from 'node:assert/strict';
import test from 'node:test';
import { outpaintGeometry, resizeMargins, zeroMargins } from './imageOutpaintGeometry.ts';
import { validateSunburstSize } from './sunburst.ts';

test('outpaint dragging edits only the requested sides and stops at the original', () => {
  const left = resizeMargins(zeroMargins, 'w', -48, -32);
  assert.deepEqual(left, { ...zeroMargins, left: 48 });
  const corner = resizeMargins(left, 'se', 100, 30);
  assert.deepEqual(corner, { ...left, right: 100, bottom: 30 });
  assert.deepEqual(resizeMargins(corner, 'se', -200, -50), left);
});

test('outpaint masks and request sizes follow asymmetric margins up to the model ratio limits', () => {
  const view = { width: 384, height: 384 };
  for (const margins of [{ ...zeroMargins, top: 768 }, { ...zeroMargins, left: 768 }, { ...zeroMargins, right: 57, top: 17 }]) {
    const { width, height, original } = outpaintGeometry(view, margins);
    validateSunburstSize(`${width}x${height}`);
    const w = 384 + margins.left + margins.right, h = 384 + margins.top + margins.bottom;
    assert.equal(original.x, Math.round(width * margins.left / w));
    assert.equal(original.y, Math.round(height * margins.top / h));
    assert.ok(Math.abs(original.width - 384 / w * width) <= 1);
    assert.ok(Math.abs(original.height - 384 / h * height) <= 1);
  }
  assert.throws(() => outpaintGeometry(view, zeroMargins), /向外拖动/);
  assert.throws(() => outpaintGeometry(view, { ...zeroMargins, left: 769 }), /宽高比/);
});
