import assert from 'node:assert/strict';
import test from 'node:test';
import { createLibraryNode } from '../components/libraryCatalog.ts';
import { hasLegacyImageGraph, migrateLegacyImageGraph } from '../persistence/legacyImageMigration.ts';
import { mapAssets } from '../persistence/workflowStorage.ts';
import { nodeAssetUrls } from './assetResources.ts';
import { batchBindings, batchEntries, batchGraph, batchPromptText, reorderBatchIds } from './batch.ts';
import { firstColumn } from './batchUploads.ts';
import { canConnect } from './connectionRules.ts';
import { isCanvasBatch, isCanvasVideo, type FileAsset } from './types.ts';

test('CSV preserves commas, escaped quotes and embedded newlines in the first column', () => {
  assert.deepEqual(firstColumn('\uFEFF标题,other\r\n"a,b",1\r\n"x""y\nz",2\r\n,empty\r\n'), ['标题', 'a,b', 'x"y\nz']);
  assert.throws(() => firstColumn('"unfinished'), /引号/);
});

test('video batches bind one clip per run, preserve references, and reject incompatible wires', () => {
  const origin = { x: 0, y: 0 };
  const batch = createLibraryNode('batch', origin);
  const clip = (id: string): FileAsset => ({ id, url: 'blob:' + id, kind: 'video', name: id + '.mp4' });
  const upload = clip('upload');
  batch.data.uploads = [{ id: upload.id, asset: upload }];
  const movie = { ...createLibraryNode('video', origin), type: 'video' as const, data: { asset: clip('source'), label: 'movie' } };
  const text = createLibraryNode('text', origin);
  const target = createLibraryNode('video', origin);
  const nodes = [batch, movie, text, target];
  const incoming = { id: 'in', source: movie.id, sourceHandle: 'video', target: batch.id, targetHandle: 'item-0' };
  const out = { id: 'out', source: batch.id, sourceHandle: 'batch', target: target.id, targetHandle: 'video-0' };
  const edges = [incoming, out];
  assert.ok(canConnect(incoming, nodes, []));
  assert.ok(canConnect(out, nodes, [incoming]));
  assert.equal(canConnect({ ...incoming, source: text.id, sourceHandle: 'text' }, nodes, []), false);
  assert.equal(canConnect({ ...out, targetHandle: 'image-0' }, nodes, [incoming]), false);
  assert.equal(hasLegacyImageGraph(nodes, edges), false);
  const restored = migrateLegacyImageGraph([...nodes, { id: 'old', type: 'text', data: { text: 'old' }, position: origin }], edges);
  assert.deepEqual(restored.edges, edges);
  const graph = { nodes, edges };
  const clips = batchBindings(target.id, graph).map(binding => {
    const view = batchGraph(graph, binding);
    const edge = view.edges.find(e => e.id === out.id)!;
    const node = view.nodes.find(n => n.id === edge.source);
    return isCanvasVideo(node) && node.data.asset?.id;
  });
  assert.deepEqual(clips, ['source', 'upload']);
  assert.equal(graph.edges[1].source, batch.id);
  assert.deepEqual([...nodeAssetUrls([batch])], ['blob:upload']);
  const [mapped] = mapAssets([batch], asset => ({ ...asset, url: 'blob:restored' }));
  assert.ok(isCanvasBatch(mapped));
  assert.deepEqual([...nodeAssetUrls([mapped])], ['blob:restored']);
});

test('batch order moves entries to top or bottom and preserves execution order', () => {
  const origin = { x: 0, y: 0 };
  const batch = createLibraryNode('batch', origin);
  batch.data.uploads = [
    { id: 'u1', text: 'first' },
    { id: 'u2', text: 'second' },
    { id: 'u3', text: 'third' },
  ];
  const target = createLibraryNode('image', origin);
  const out = { id: 'out', source: batch.id, sourceHandle: 'batch', target: target.id, targetHandle: 'prompt' };
  const ids = batchEntries(batch, [batch, target], [out]).map(entry => entry.id);
  assert.deepEqual(ids, ['u1', 'u2', 'u3']);
  batch.data.order = reorderBatchIds(ids, 'u3', 'top');
  assert.deepEqual(batchEntries(batch, [batch, target], [out]).map(entry => entry.id), ['u3', 'u1', 'u2']);
  assert.equal(batchPromptText(batchEntries(batch, [batch, target], [out])), 'third\nfirst\nsecond');
  batch.data.order = reorderBatchIds(batch.data.order, 'u3', 'bottom');
  assert.deepEqual(batchBindings(target.id, { nodes: [batch, target], edges: [out] }).map(binding => binding?.item), ['u1', 'u2', 'u3']);
});
