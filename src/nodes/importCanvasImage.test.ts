import assert from 'node:assert/strict';
import test from 'node:test';
import { canvasImageSize } from './canvasImageGeometry.ts';
import { createExtractedCanvasImage } from './importCanvasImage.ts';
import { isImportedCanvasImage, type FileAsset } from './types.ts';

test('createExtractedCanvasImage centers a standalone image node at the drop point with a fresh asset id', () => {
  const source: FileAsset = {
    id: 'generated-1',
    kind: 'image',
    name: 'coffee-cup.png',
    url: 'blob:generated-1',
    mimeType: 'image/png',
    size: 123456,
    width: 1536,
    height: 1024,
    createdAt: 1796113000000,
    contentHash: 'hash-1',
  };

  const node = createExtractedCanvasImage(source, { x: 500, y: 300 });
  const expectedSize = canvasImageSize('auto', source);

  assert.equal(isImportedCanvasImage(node), true);
  assert.equal(node.selected, true);
  assert.deepEqual(node.origin, [0.5, 0]);
  assert.deepEqual(node.position, { x: 500, y: 300 - expectedSize.height / 2 });
  assert.equal(node.data.label, 'coffee-cup.png');
  assert.equal(node.data.results?.length, 1);

  const extracted = node.data.results?.[0];
  assert.ok(extracted);
  assert.notEqual(extracted.id, source.id);
  assert.equal(node.data.activeResultId, extracted.id);
  assert.equal(extracted.url, source.url);
  assert.equal(extracted.width, 1536);
  assert.equal(extracted.height, 1024);
  assert.equal(extracted.contentHash, 'hash-1');
});

test('createExtractedCanvasImage fills in measured dimensions and falls back to Image label when unnamed', () => {
  const source: FileAsset = {
    id: 'generated-2',
    kind: 'image',
    name: '',
    url: 'blob:generated-2',
  };

  const node = createExtractedCanvasImage(source, { x: 200, y: 400 }, { width: 800, height: 1200 });
  const expectedSize = canvasImageSize('auto', { width: 800, height: 1200 });

  assert.equal(node.data.label, 'Image');
  assert.deepEqual(node.position, { x: 200, y: 400 - expectedSize.height / 2 });
  assert.equal(node.data.results?.[0]?.width, 800);
  assert.equal(node.data.results?.[0]?.height, 1200);
});
