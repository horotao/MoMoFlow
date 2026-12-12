import test from 'node:test';
import assert from 'node:assert/strict';
import { libraryNodeFactories as create } from '../components/libraryCatalog.ts';
import { candidates, initialListing } from '../components/technique/model.ts';
import { workflowPreviewGraph } from '../components/technique/workflowPreviewGraph.ts';
import { mapAssets, workflowSnapshot } from '../persistence/workflowStorage.ts';
import { nodeAssetUrls } from './assetResources.ts';
import { packageTechnique, isTechnique, type CanvasTechnique } from './technique.ts';
import { canvasView, exampleView, failRun, finishStep, livePreview, startRun, type WorkflowView } from './techniqueHistory.ts';
import { prepareTechnique } from './techniqueRun.ts';
import { applyTechniqueUpdate } from './techniqueSource.ts';

const position = { x: 0, y: 0 };
const image = (id: string) => ({ kind: 'image' as const, id, name: id, url: 'blob:' + id });

function recipe() {
  const input = create.image(position);
  const prompt = create.text(position);
  const middle = create.image(position);
  const output = create.image(position);
  input.data.imageSource = 'imported';
  input.data.results = [image('example')];
  prompt.data.textComposer.prompt = 'blob:fixed-instruction';
  middle.data.results = [image('portrait')];
  output.data.results = [image('side')];
  const nodes = [input, prompt, middle, output];
  const edges = [
    { id: 'a', source: input.id, sourceHandle: 'result', target: middle.id, targetHandle: 'image-0' },
    { id: 'b', source: prompt.id, sourceHandle: 'text', target: middle.id, targetHandle: 'prompt' },
    { id: 'c', source: middle.id, sourceHandle: 'result', target: output.id, targetHandle: 'image-0' },
  ];
  const { inputs, outputs } = candidates(nodes, edges);
  const slot = inputs.find(item => item.id === input.id)!;
  const data = packageTechnique({ ...initialListing, name: 'Lock' }, [slot], outputs, nodes, edges, 'lock');
  const start = (id: string) => {
    const values = [{ slot, wire: undefined, value: image(id) }];
    return startRun(data, values, prepareTechnique(data, values).order);
  };
  return { data, start, output };
}

test('live previews replace example values and attach canvas animation timing only to the current step', () => {
  const { data, start } = recipe();
  const run = start('new');
  assert.equal(run.view.inputs[0].value, 'blob:new');
  assert.equal(run.view.internal[0].value, 'blob:fixed-instruction');
  assert.equal(run.view.internal[1].state, 'running');
  assert.equal(run.view.internal[1].value, undefined);
  assert.equal(run.view.outputs[0].state, 'pending');
  assert.equal(run.view.outputs[0].value, undefined);
  const live = livePreview(data, run, 100);
  assert.equal(live.view.internal[1].generation?.startedAt, 100);
  assert.equal(live.view.outputs[0].generation, undefined);
  const next = finishStep(run, image('front'));
  assert.equal(next.view.internal[1].value, 'blob:front');
  assert.equal(next.view.internal[1].generation, undefined);
  assert.equal(livePreview(data, next, 200).view.outputs[0].generation?.startedAt, 200);
  const done = finishStep(next, image('profile'));
  assert.equal(done.status, 'done');
  assert.equal(done.view.outputs[0].value, 'blob:profile');
  assert.equal(livePreview(data, done, 300), done);
  assert.equal(exampleView(data).internal[1].value, 'blob:portrait');
  assert.equal(exampleView(data).outputs[0].value, 'blob:side');
  assert.deepEqual(workflowPreviewGraph(done.view).edges, workflowPreviewGraph(data).edges);
});

test('failed steps and legacy connected results never display an unrelated example portrait', () => {
  const { start, output } = recipe();
  const run = start('new');
  const failed = failRun(run);
  assert.equal(failed.view.internal[1].state, 'failed');
  assert.equal(failed.view.outputs[0].state, 'skipped');
  const partial = failRun(finishStep(run, image('front')));
  assert.equal(partial.view.internal[1].value, 'blob:front');
  assert.equal(partial.view.outputs[0].state, 'failed');
  assert.equal(partial.view.outputs[0].value, undefined);
  const legacy = canvasView(run, new Map([[output.id, image('old')]]));
  assert.equal(legacy.inputs[0].value, 'blob:new');
  assert.equal(legacy.internal[1].state, 'unavailable');
  assert.equal(legacy.internal[1].value, undefined);
  assert.equal(legacy.outputs[0].value, 'blob:old');
});

test('each run retains its own assets and graph across persistence and technique updates', () => {
  const { data, start } = recipe();
  const runs = ['a', 'b'].map(id => finishStep(finishStep(start(id), image(id + '1')), image(id + '2')));
  assert.notEqual(runs[0].id, runs[1].id);
  const node: CanvasTechnique = { id: 'saved', type: 'technique', data: { ...data, runs }, position };
  const edited = applyTechniqueUpdate([node], [], 'lock', { ...data, label: 'Changed' });
  const snapshot = workflowSnapshot({
    nodes: edited.nodes, edges: [], viewport: { ...position, zoom: 1 }, colorMode: 'dark',
  });
  const [restored] = mapAssets(JSON.parse(JSON.stringify(snapshot.nodes)), asset => ({ ...asset, url: asset.url + '*' }));
  assert.ok(isTechnique(restored));
  assert.equal(restored.data.label, 'Changed');
  const urls = nodeAssetUrls([restored]);
  assert.ok(!urls.has('blob:fixed-instruction*'));
  for (const [index, id] of ['a', 'b'].entries()) {
    const view: WorkflowView = restored.data.runs![index].view;
    assert.equal(view.label, 'Lock');
    assert.equal(view.internal[0].value, 'blob:fixed-instruction');
    const media = [view.inputs[0].value, view.internal[1].value, view.outputs[0].value];
    assert.deepEqual(media, ['blob:' + id + '*', 'blob:' + id + '1*', 'blob:' + id + '2*']);
    for (const url of media) assert.ok(url && urls.has(url));
  }
});
