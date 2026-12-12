import assert from 'node:assert/strict';
import test from 'node:test';
import { migrateCharacterLockListing } from '../../nodes/characterLockListing.ts';
import { isTechnique, packageTechnique } from '../../nodes/technique.ts';
import { applyTechniqueUpdate, createTechniqueSourceGraph, packagedCandidates } from '../../nodes/techniqueSource.ts';
import { finishStep, startRun } from '../../nodes/techniqueHistory.ts';
import { candidates, reachableOutputs, graphError } from './model.ts';
import { characterLockGraph, steps } from './characterLock.ts';
import { mergeTechniques, insertTechnique, techniqueTemplate } from './techniqueLibrary.ts';
import { bindings, prepareTechnique, resultColumn } from '../../nodes/techniqueRun.ts';
import { inputPort } from '../../nodes/techniquePorts.ts';
import { createImportedCanvasImage } from '../../nodes/importCanvasImage.ts';

test('角色锁定 uses the same title for new and saved techniques without overwriting custom labels', () => {
  const { data } = characterLockGraph();
  assert.equal(data.name, '角色锁定');
  assert.equal(data.label, data.name);
  const legacy = { ...data, techniqueId: 'saved', name: 'Character Lock', label: 'Character Lock' };
  const source = createTechniqueSourceGraph('source', 'saved', legacy);
  const renamed = { ...legacy, label: '我的角色' };
  legacy.description += '改编自 FLORA · DJ Kim。';
  for (const item of [legacy, source, renamed]) migrateCharacterLockListing(item);
  assert.equal(legacy.name, data.name);
  assert.equal(legacy.label, data.name);
  assert.equal(legacy.description, data.description);
  assert.equal(source.name, data.name);
  assert.equal(source.listing.name, data.name);
  assert.equal(renamed.label, '我的角色');
});

test('Character Lock from the node menu accepts a new input and keeps all eight generation steps', () => {
  const { data, id } = characterLockGraph();
  const node = insertTechnique(techniqueTemplate(data, id), { x: 100, y: 50 });
  assert.equal(node.data.outputs.length, 6);
  const input = createImportedCanvasImage(
    { id: 'asset', kind: 'image', name: 'model', url: 'blob:new' },
    { x: 0, y: 0 }
  );
  const links = [
    {
      id: 'link',
      source: input.id,
      sourceHandle: 'result',
      target: node.id,
      targetHandle: inputPort(data.inputs[0]),
    },
  ];
  const plan = prepareTechnique(node.data, bindings(node, [input, node], links));
  assert.equal(plan.order.length, 8);
  assert.deepEqual(
    plan.order.map((step) => plan.graph.nodes.find((n) => n.id === step)?.data.label),
    ['正面头像', '头像 · 90°', '头像 · 45°', '头像 · 180°', '正面全身', '全身 · 180°', '全身 · 90°', '全身 · 45°']
  );
});

test('Library copies are independent, omit runs and locks, and deduplicate saved instances by technique id', () => {
  const { data, id } = characterLockGraph({
    character: { id: 'asset', kind: 'image', name: 'sample', url: 'blob:sample' },
  });
  const original = techniqueTemplate(data, id);
  original.data.locked = true;
  original.data.runs = [];
  const [saved, ...duplicates] = mergeTechniques([], [original, { ...original, id: 'copy' }]);
  assert.equal(duplicates.length, 0);
  assert.equal(saved.data.cover, 'blob:sample');
  assert.equal(saved.data.locked, undefined);
  assert.equal(saved.data.runs, undefined);
  const copy = insertTechnique(saved, { x: 20, y: 50 });
  assert.deepEqual(copy.position, { x: 212, y: 50 });
  assert.deepEqual(insertTechnique(saved, { x: 700, y: 400 }, 0.5).position, { x: 400, y: 269 });
  assert.notEqual(copy.id, saved.id);
  assert.equal(copy.data.techniqueId, id);
  copy.data.inputs[0].name = 'changed';
  assert.notEqual(saved.data.inputs[0].name, 'changed');
  saved.data.name = 'newer';
  assert.equal(mergeTechniques([saved], [original])[0].data.name, 'newer');
});

test('Reopening a library technique without sample images keeps its declared ports editable', () => {
  const { data, id } = characterLockGraph();
  const draft = createTechniqueSourceGraph('source', id, data);
  const { nodes, edges } = data.graph;
  const graph = packagedCandidates(draft, candidates(nodes, edges));
  assert.equal(graph.inputs.filter((slot) => slot.id === draft.inputs[0].id).length, 1);
  assert.deepEqual(reachableOutputs(graph, draft.inputs), draft.outputs);
  assert.equal(graphError(graph, draft.inputs, draft.outputs, nodes), '');
  assert.equal(reachableOutputs(graph, []).length, 0);
});

test('Re-editing updates the original instance and preserves its run, cover, presets and seven wires', () => {
  const asset = (id: string) => ({ id, kind: 'image' as const, name: id, url: 'blob:' + id });
  const media = Object.fromEntries(['character', ...steps.map(([key]) => key)].map((key) => [key, asset(key)]));
  const { data, id } = characterLockGraph(media);
  const node = insertTechnique(techniqueTemplate(data, id), { x: 100, y: 50 });
  const input = createImportedCanvasImage(asset('new'), { x: 0, y: 0 });
  const edge = {
    id: 'in',
    source: input.id,
    sourceHandle: 'result',
    target: node.id,
    targetHandle: inputPort(data.inputs[0]),
  };
  const bound = bindings(node, [node, input], [edge]);
  const plan = prepareTechnique(node.data, bound);
  let run = startRun(node.data, bound, plan.order);
  for (const step of plan.order) run = finishStep(run, asset('run-' + step));
  node.data.runs = [run];
  const results = resultColumn(
    node,
    new Map(data.outputs.map((slot) => [slot.id, asset('run-' + slot.id)])),
    { x: 100, y: 50, width: 384, height: 262 },
    []
  );
  const links = [edge, ...results.edges];
  const draft = createTechniqueSourceGraph('source', id, node.data);
  draft.inputs[0].name = '新参考图';
  draft.outputs.reverse();
  const { nodes, edges } = node.data.graph;
  const next = packageTechnique({ ...draft.listing, name: '编辑后' }, draft.inputs, draft.outputs, nodes, edges, id);
  const updated = applyTechniqueUpdate([node, input, ...results.nodes], links, id, next);
  assert.deepEqual(updated.updatedIds, [node.id]);
  assert.equal(updated.nodes.length, 8);
  assert.equal(updated.edges.length, 7);
  const edited = updated.nodes[0];
  assert.ok(isTechnique(edited));
  assert.deepEqual(edited.position, node.position);
  assert.deepEqual(edited.data.runs, [run]);
  assert.equal(edited.data.inputs[0].name, '新参考图');
  assert.equal(edited.data.outputs[0].presets[0], 'blob:angle6');
  assert.equal(edited.data.cover, 'blob:angle1');
  assert.equal(edited.data.graph.nodes.length, 17);
  assert.equal(techniqueTemplate(edited.data, node.id).data.runs, undefined);
  assert.equal(node.data.inputs[0].name, '角色参考图');
});

test('Legacy technique nodes update in place using the same fallback ID as the library', () => {
  const { data } = characterLockGraph();
  delete data.techniqueId;
  const node = techniqueTemplate(data, 'legacy');
  delete node.data.techniqueId;
  const result = applyTechniqueUpdate([node], [], 'legacy', { ...data, name: '更新' });
  assert.deepEqual(result.updatedIds, ['legacy']);
  assert.ok(isTechnique(result.nodes[0]));
  assert.equal(result.nodes[0].data.techniqueId, 'legacy');
});
