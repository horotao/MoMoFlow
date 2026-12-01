import assert from 'node:assert/strict';
import test from 'node:test';
import { createLibraryNode } from '../components/libraryCatalog.ts';
import { hasLegacyImageGraph, migrateLegacyImageGraph } from '../persistence/legacyImageMigration.ts';
import { mapAssets } from '../persistence/workflowStorage.ts';
import { nodeAssetUrls } from './assetResources.ts';
import { batchBindings, batchEntries, batchGraph, batchPromptText, reorderBatchIds } from './batch.ts';
import { firstColumn } from './batchUploads.ts';
import { connectionChoices } from './connectionRecommendations.ts';
import { selectionConnectionChoices } from './selectionConnections.ts';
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
  assert.deepEqual(migrateLegacyImageGraph(nodes, edges).edges, edges);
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

test('audio batches use the selected track, preserve order and restore audio wires', () => {
  const origin = { x: 0, y: 0 };
  const batch = createLibraryNode('batch', origin);
  const source = createLibraryNode('audio', origin);
  assert.equal(source.type, 'audio');
  if (source.type !== 'audio') throw new Error('Expected audio');
  const track = (id: string): FileAsset => ({ id, kind: 'audio', url: 'blob:' + id, name: id + '.wav', duration: 5 });
  source.data.audioHistory = ['first', 'selected'].map(id => ({ id, createdAt: 0, model: 'suno-v6', prompt: '', asset: track(id) }));
  source.data.activeAudioId = 'selected';
  batch.data.uploads = [{ id: 'upload', asset: track('upload') }];
  const target = createLibraryNode('video', origin);
  const nodes = [batch, source, target];
  const incoming = { id: 'audio-in', source: source.id, sourceHandle: 'audio', target: batch.id, targetHandle: 'item-0' };
  const out = { id: 'audio-out', source: batch.id, sourceHandle: 'batch', target: target.id, targetHandle: 'audio-0' };
  assert.ok(canConnect(incoming, nodes, []));
  assert.ok(canConnect(out, nodes, [incoming]));
  assert.equal(canConnect({ ...out, targetHandle: 'video-0' }, nodes, [incoming]), false);
  const graph = { nodes, edges: [incoming, out] };
  assert.deepEqual(migrateLegacyImageGraph(nodes, graph.edges).edges, graph.edges);
  assert.deepEqual(batchBindings(target.id, graph).map(binding => {
    const view = batchGraph(graph, binding);
    const wire = view.edges.find(e => e.id === out.id)!;
    assert.equal(wire.sourceHandle, 'audio');
    const projected = view.nodes.find(n => n.id === wire.source)!;
    return projected.type === 'audio' && projected.data.audioHistory?.[0].asset?.id;
  }), ['selected', 'upload']);
  assert.equal(graph.edges[1].source, batch.id);
  const restored = migrateLegacyImageGraph([...nodes, { id: 'old-audio-test', type: 'text', data: { text: 'legacy' }, position: origin }], graph.edges);
  assert.deepEqual(restored.edges, graph.edges);
  const [mapped] = mapAssets([batch], asset => ({ ...asset, url: 'blob:restored-audio' }));
  assert.deepEqual([...nodeAssetUrls([mapped])], ['blob:restored-audio']);
});

test('text nodes feed batch prompts to each compatible generation kind', () => {
  const origin = { x: 0, y: 0 };
  const batch = createLibraryNode('batch', origin);
  const text = createLibraryNode('text', origin);
  text.data.textComposer!.prompt = '手写提示词';
  const incoming = { id: 'text-in', source: text.id, sourceHandle: 'text', target: batch.id, targetHandle: 'item-0' };
  for (const kind of ['text', 'image', 'video', 'audio']) {
    const target = createLibraryNode(kind, origin)!;
    const out = { id: 'text-out', source: batch.id, sourceHandle: 'batch', target: target.id, targetHandle: kind === 'text' ? 'text' : 'prompt' };
    const nodes = [text, batch, target];
    assert.ok(canConnect(incoming, nodes, []));
    assert.ok(canConnect(out, nodes, [incoming]));
    const graph = { nodes, edges: [incoming, out] };
  assert.deepEqual(migrateLegacyImageGraph(nodes, graph.edges).edges, graph.edges);
    assert.equal(batchPromptText(batchEntries(batch, nodes, graph.edges)), '手写提示词');
    assert.equal(batchBindings(target.id, graph).length, 1);
    text.data.text = '已完成结果';
    assert.equal(batchPromptText(batchEntries(batch, nodes, graph.edges)), '已完成结果');
    text.data.text = '';
  }
});


test('empty batch offers all four upstream types and audio selection can create a batch', () => {
  const origin = { x: 0, y: 0 };
  const batch = createLibraryNode('batch', origin);
  const pending = { nodeId: batch.id, handleId: 'item-0', direction: 'target' as const, screen: origin, position: origin };
  assert.deepEqual(connectionChoices(pending, [batch]).map(c => c.itemId), ['image', 'text', 'video', 'audio']);
  const sources = [createLibraryNode('audio', origin), createLibraryNode('audio', origin)];
  const choice = selectionConnectionChoices(sources, sources.map(n => n.id)).find(c => c.itemId === 'batch');
  assert.deepEqual(choice?.links.map(link => link.targetHandle), ['item-0', 'item-1']);
  const incoming = { id: 'a', source: sources[0].id, sourceHandle: 'audio', target: batch.id, targetHandle: 'item-0' };
  assert.deepEqual(connectionChoices(pending, [batch, ...sources], [incoming]).map(c => c.itemId), ['audio']);
  assert.equal(connectionChoices({ ...pending, direction: 'source', handleId: 'batch' }, [batch, ...sources], [incoming])[0]?.handleId, 'audio-0');
});
