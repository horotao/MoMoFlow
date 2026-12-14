import { createLibraryNode } from '../components/libraryCatalog.ts';
import { defaultSeedreamSettings } from './seedream.ts';
import test from 'node:test';
import assert from 'node:assert/strict';
import { WorkflowExecution, type ExecutionIO, type ExecutionStore } from './workflowExecution.ts';
import { preflight, prepareModel, requestSignature, selectedResult, type ExecutionGraph } from './executionGraph.ts';
import { defaultSunburstSettings } from './sunburst.ts';
import { ModelRequestCancelled } from './modelRequestError.ts';
import { isImageGeneratorNode, isImportedCanvasImage, type AppNode, type CanvasImage, type SunburstNode, type FileAsset } from './types.ts';
import type { PreviewTask } from './taskQueue';
import { isActiveTask, modelTaskLabel } from './taskQueue.ts';
import { mapAssets, workflowSnapshot } from '../persistence/workflowStorage.ts';
import { commitAnnotations, emptyAnnotationHistory } from './interactiveEdit.ts';
import { initialTextDocument } from './textDocument.ts';
import { createImportedCanvasImage } from './importCanvasImage.ts';
import { canConnect } from './connectionRules.ts';
import { nodeAssetUrls } from './assetResources.ts';
import { changeComposerSettings } from './imageComposerSettings.ts';
import { imageModelBranches } from './imageModelBranches.ts';
import { imageModel } from './imageMetadata.ts';
import { savedImagePrompt } from './generationRecord.ts';
import { midjourneySource } from './midjourney.ts';
import { buildMidjourneyVariation, createUpscaleNode, placeImageOutput } from './imageQuickActions.ts';
import { canvasImageSize } from './canvasImageGeometry.ts';

const file = (id: string): AppNode => ({ id, type: 'file', position: { x: 0, y: 0 }, data: { assets: [{ id, name: id, kind: 'image', url: `blob:${id}` }] } });
const generator = (id: string): AppNode => ({ id, type: 'sunburst', position: { x: 0, y: 0 }, data: { ...defaultSunburstSettings, imageInputs: 1 } });
const edge = (source: string, target: string, targetHandle: string, sourceHandle?: string) => ({ id: `${source}-${target}-${targetHandle}`, source, target, targetHandle, sourceHandle });
function fixture(): ExecutionGraph {
  return { nodes: [file('a'), textNode('prompt', 'combined'), generator('g')], edges: [edge('prompt', 'g', 'prompt'), edge('a', 'g', 'image-0', 'file')] };
}
function harness(initial = fixture(), request?: ExecutionIO['request'], io: Partial<Pick<ExecutionIO, 'verify' | 'snapshot' | 'onImageGenerated'>> = {}) {
  let graph = initial, tasks: PreviewTask[] = [];
  const listeners = new Set<() => void>(), requests: PreviewTask[] = [], discarded: FileAsset[] = [];
  const store: ExecutionStore = { getSnapshot: () => tasks, subscribe: listener => { listeners.add(listener); return () => listeners.delete(listener); }, update: change => { tasks = change(tasks); listeners.forEach(listener => listener()); } };
  const engine = new WorkflowExecution(graph, store, {
    patch: (id, data) => { graph = { ...graph, nodes: graph.nodes.map(node => node.id === id ? { ...node, data: { ...node.data, ...data } } as AppNode : node) }; },
    retain: () => () => {}, discard: assets => discarded.push(...assets), snapshot: async () => ({ assets: new Map(), release: () => {} }), verify: async () => {}, ...io,
    request: async (task, signal) => { requests.push(task); return request ? request(task, signal) : { id: crypto.randomUUID(), name: 'generated', kind: 'image', url: 'blob:generated' }; },
  });
  return { engine, store, requests, discarded, get graph() { return graph; }, edit(change: (graph: ExecutionGraph) => ExecutionGraph) { graph = change(graph); engine.observe(graph); }, node(id: string) { return graph.nodes.find(node => node.id === id)!; } };
}
function recordedSunburstGraph(recording: 'legacy' | 'apimart' | 'openai'): ExecutionGraph {
  const image = (id: string): SunburstNode => ({ id, type: 'sunburst', position: { x: 0, y: 0 }, data: {
    ...defaultSunburstSettings, imageInputs: 16, composer: { prompt: 'A circle', ratio: '1:1', quantity: 1 },
  } });
  const upstream = image('upstream'), source = image('source');
  source.data.results = [generatedAsset('original')];
  if (recording !== 'legacy') upstream.data = { ...upstream.data, provider: recording, ...(recording === 'apimart' ? { channelModel: 'gpt-image-2.6' } : {}) };
  const graph: ExecutionGraph = {
    nodes: [source, upstream, image('downstream')],
    edges: [edge('source', 'upstream', 'image-0', 'result'), edge('upstream', 'downstream', 'image-0', 'result')],
  };
  const recorded = prepareModel(graph, 'upstream')[0];
  assert.ok(recorded.imageRequest);
  // Reproduce the persisted request schema before provider selection existed.
  if (recording === 'legacy') {
    recorded.model = 'openai/gpt-image-2.5-sunburst';
    delete recorded.imageRequest.provider;
    delete recorded.imageRequest.variant;
  }
  const asset: FileAsset = { id: 'cached', kind: 'image', name: 'cached.png', url: 'blob:cached', generation: {
    version: 1, inputSignature: requestSignature(recorded, graph), outputSignature: 'cached',
  } };
  upstream.data = { ...upstream.data, results: [asset], activeResultId: asset.id };
  return JSON.parse(JSON.stringify(workflowSnapshot({ ...graph, colorMode: 'dark', viewport: { x: 0, y: 0, zoom: 1 } })));
}

test('queue names snapshot the actual composer model from waiting through completion', async () => {
  const cases = [
    ['gpt-image-2-6', 'openai', 'Sunburst', 'gpt-image-2.6', 'gpt-image-2.6-sunburst', 'GPT Image 2.6 Sunburst'],
    ['gpt-image-2-6', 'openai', 'Flare', 'gpt-image-2.6', 'gpt-image-2.6-flare', 'GPT Image 2.6 Flare'],
    ['gpt-image-2-6', 'apimart', 'Sunburst', 'gpt-image-2.6-ext', 'gpt-image-2.6-ext', 'GPT Image 2.6 EXT'],
    ['gpt-image-2-6', 'apimart', 'Sunburst', 'gpt-image-2.6', 'gpt-image-2.6-sunburst', 'GPT Image 2.6 Sunburst'],
    ['seedream-5-5', 'apimart', 'Sunburst', 'gpt-image-2.6-ext', 'seedream-5-5', 'Seedream 5.5'],
    ['nano-banana-2-1', 'apimart', 'Sunburst', 'gpt-image-2.6-ext', 'gemini-nano-banana-2.1', 'Nano Banana 2.1'],
    ['nano-banana-pro', 'openai', 'Sunburst', 'gpt-image-2.6-ext', 'gemini-3-pro-image-preview', 'Nano Banana Pro'],
  ] as const;
  for (const [selection, provider, variant, channelModel, model, label] of cases) {
    const image = createLibraryNode('image', { x: 0, y: 0 }) as CanvasImage;
    image.data = { ...image.data, label: '自定义节点名', provider, variant, channelModel,
      size: provider === 'openai' ? '1024x1024' : '1:1', composer: {
      ...image.data.composer, prompt: 'queue naming regression',
      selection: { modelIds: [selection], autoSelect: false, multiple: false },
    } };
    const h = harness({ nodes: [image], edges: [] });
    try {
      const done = h.engine.run([image.id], 2);
      assert.deepEqual(h.store.getSnapshot().map(task => [task.state, task.model, modelTaskLabel(task)]),
        [['Queued', model, label], ['Queued', model, label]]);
      await done;
      assert.deepEqual(h.requests.map(task => [task.model, task.label, modelTaskLabel(task)]),
        [[model, label, label], [model, label, label]]);
      assert.ok(h.store.getSnapshot().every(task => task.state === 'Done' && task.label === label && modelTaskLabel(task) === label));
      const changed: CanvasImage = { ...image, data: { ...image.data, composer: {
        ...image.data.composer, selection: { modelIds: ['nano-banana-2-1'], autoSelect: false, multiple: false },
      } } };
      h.edit(graph => ({ ...graph, nodes: [changed] }));
      assert.ok(h.store.getSnapshot().every(task => task.model === model && modelTaskLabel(task) === label));
    } finally { h.engine.dispose(); }
  }
});

test('multi-model Image runs the first model on the original and queues new nodes for the other models', async () => {
  const image = createLibraryNode('image', { x: 0, y: 0 }) as CanvasImage;
  image.data = {
    ...image.data, provider: 'apimart', channelModel: 'gpt-image-2.6-ext', variant: 'Flare',
    results: [generatedAsset('previous')], activeResultId: 'previous',
    ...changeComposerSettings({ ...image.data, variant: 'Flare' }, { quantity: 2, selection: {
      modelIds: ['gpt-image-2-6', 'seedream-5-5', 'gpt-image-2-6-flare'], autoSelect: false, multiple: true,
    } }),
  };
  const input = createImportedCanvasImage(generatedAsset('reference'), { x: -500, y: 0 });
  const prompt = createLibraryNode('text', { x: 0, y: -500 });
  prompt.data.textComposer.prompt = 'Use the same input for each model.';
  const target = createLibraryNode('image', { x: 500, y: 0 }) as CanvasImage;
  target.data.composer.prompt = 'Use the latest result from the original node.';
  const graph = { nodes: [image, input, prompt, target], edges: [
    edge(prompt.id, image.id, 'prompt', 'text'), edge(input.id, image.id, 'image-0', 'result'),
    edge(image.id, target.id, 'image-0', 'result'),
  ] };
  const bounds = (id: string) => ({ ...graph.nodes.find(node => node.id === id)!.position, width: 384, height: 384 });
  const additions = imageModelBranches(image, graph.nodes, graph.edges, bounds)!;
  const [seedream, flare] = additions.nodes;
  let releaseSeedream!: () => void;
  const pendingSeedream = new Promise<void>(resolve => { releaseSeedream = resolve; });
  const h = harness(graph, async (task) => {
    if (task.seedreamRequest) {
      await pendingSeedream;
      throw new Error('Seedream failed');
    }
    return generatedAsset(crypto.randomUUID());
  });
  try {
    const options = { additions: { sourceId: image.id, graph: additions,
      publish: () => h.edit(current => ({ nodes: [...current.nodes, ...additions.nodes], edges: [...current.edges, ...additions.edges] })),
    } };
    const done = h.engine.run([image.id], 2, undefined, options);
    assert.deepEqual(additions.nodes.map(node => node.data.composer.selection?.modelIds[0]),
      ['seedream-5-5', 'gpt-image-2-6-flare']);
    assert.ok(seedream.position.x > target.position.x + 384);
    assert.equal(additions.edges.length, 4);
    assert.deepEqual(h.store.getSnapshot().map(task => [task.nodeId, task.state, modelTaskLabel(task)]), [
      [image.id, 'Queued', 'GPT Image 2.6 Sunburst'], [image.id, 'Queued', 'GPT Image 2.6 Sunburst'],
      [seedream.id, 'Queued', 'Seedream 5.5'], [seedream.id, 'Queued', 'Seedream 5.5'],
      [flare.id, 'Queued', 'GPT Image 2.6 Flare'], [flare.id, 'Queued', 'GPT Image 2.6 Flare'],
    ]);
    assert.equal(new Set(h.store.getSnapshot().map(task => task.batchId)).size, 1);
    assert.throws(() => h.engine.run([image.id], 1), /已有运行中的任务/);
    assert.equal(await done, true);
    assert.ok(h.store.getSnapshot().some(task => task.nodeId === seedream.id && isActiveTask(task)));
    assert.throws(() => h.engine.run([image.id], 1), /已有运行中的任务/);
    const original = h.node(image.id) as CanvasImage;
    assert.equal(original.data.results?.length, 3);
    assert.deepEqual(original.data.results?.[0], image.data.results?.[0]);
    assert.deepEqual(original.data.composer, image.data.composer);
    assert.deepEqual(original.position, image.position);
    assert.deepEqual(h.graph.edges.slice(0, 3), graph.edges);
    assert.ok(await h.engine.run([target.id], 1, undefined, { existingImagesOnly: true }));
    assert.deepEqual(h.requests.find(task => task.nodeId === target.id)?.imageRequest?.images, [selectedResult(original)?.url]);
    releaseSeedream();
    await until(() => h.store.getSnapshot().every(task => !isActiveTask(task)));
    assert.deepEqual(h.requests.filter(task => task.nodeId !== target.id)
      .map(task => task.imageRequest ?? task.seedreamRequest).map(request => [request?.prompt, request?.images]),
      Array.from({ length: 6 }, () => [prompt.data.textComposer.prompt, ['blob:reference']]));
    assert.deepEqual(h.requests.filter(task => task.nodeId === image.id).map(task => task.imageRequest?.variant), ['Sunburst', 'Sunburst']);
    assert.deepEqual(h.requests.filter(task => task.nodeId === flare.id).map(task => task.imageRequest?.variant), ['Flare', 'Flare']);
    assert.deepEqual(h.store.getSnapshot().slice(0, 6).map(task => task.state), ['Done', 'Done', 'Failed', 'Failed', 'Done', 'Done']);
    assert.equal((h.node(seedream.id) as CanvasImage).data.results, undefined);
    assert.equal((h.node(flare.id) as CanvasImage).data.results?.length, 2);
  } finally { h.engine.dispose(); releaseSeedream(); }
});

test('multi-model Image validates the prompt before adding branches or submitting tasks', () => {
  const image = createLibraryNode('image', { x: 0, y: 0 }) as CanvasImage;
  image.data.composer.selection = { modelIds: ['gpt-image-2-6', 'seedream-5-5'], autoSelect: false, multiple: true };
  const h = harness({ nodes: [image], edges: [] });
  try {
    const branches = imageModelBranches(image, h.graph.nodes, [], () => ({ x: 0, y: 0, width: 384, height: 384 }))!;
    assert.throws(() => h.engine.run([image.id], 1, undefined, { additions: {
      sourceId: image.id, graph: branches, publish: () => assert.fail('Invalid branches must not be published'),
    } }), /提示词/);
    assert.deepEqual(h.store.getSnapshot(), []);
  } finally { h.engine.dispose(); }
});

test('Grok runs each requested output with its references in port order and saves the model name', async () => {
  const image = createLibraryNode('image', { x: 0, y: 0 }) as CanvasImage;
  const first = createImportedCanvasImage(generatedAsset('first'), { x: 0, y: 0 });
  const second = createImportedCanvasImage(generatedAsset('second'), { x: 0, y: 0 });
  image.data = { ...image.data, ...changeComposerSettings(image.data, { prompt: 'paint', ratio: 'auto',
    selection: { modelIds: ['grok-imagine-2.0-ext'], autoSelect: false, multiple: false } }) };
  const h = harness({ nodes: [image, first, second], edges: [edge(first.id, image.id, 'image-4', 'result'),
    edge(second.id, image.id, 'image-1', 'result')] }, async () => [generatedAsset(crypto.randomUUID())]);
  try {
    assert.equal(await h.engine.run([image.id], 2), true);
    assert.equal(h.requests.length, 2);
    for (const task of h.requests) {
      assert.equal(modelTaskLabel(task), 'Grok Imagine 2.0');
      assert.deepEqual(task.grokImageRequest, { prompt: 'paint', size: '1:1', images: ['blob:second', 'blob:first'] });
    }
    assert.deepEqual((h.node(image.id) as CanvasImage).data.results?.map(imageModel), ['Grok Imagine 2.0', 'Grok Imagine 2.0']);
  } finally { h.engine.dispose(); }
});

test('Kling uses one queue task for a series, orders reference mentions and publishes each result', async () => {
  const image = createLibraryNode('image', { x: 0, y: 0 }) as CanvasImage;
  const referenceA = createImportedCanvasImage(generatedAsset('first'), { x: 0, y: 0 });
  const referenceB = createImportedCanvasImage(generatedAsset('second'), { x: 0, y: 0 });
  const prompt = createLibraryNode('text', { x: 0, y: 0 });
  prompt.data.textComposer.prompt = 'Paint First with Second.';
  prompt.data.textComposer.mentions = [{ nodeId: referenceA.id, from: 6, to: 11 }, { nodeId: referenceB.id, from: 17, to: 23 }];
  image.data = { ...image.data, ...changeComposerSettings(image.data, { quantity: 3, ratio: '2:3', selection: {
    modelIds: ['kling-v4-image'], autoSelect: false, multiple: false,
  } }, { mode: 'series', resolution: '8K' }) };
  const expectedIds = ['kling-first', 'kling-second', 'kling-third'];
  const h = harness({ nodes: [image, referenceA, referenceB, prompt], edges: [edge(prompt.id, image.id, 'prompt', 'text'),
    edge(referenceA.id, image.id, 'image-4', 'result'), edge(referenceB.id, image.id, 'image-2', 'result')] },
  async () => expectedIds.map(generatedAsset));
  try {
    const done = h.engine.run([image.id], 3);
    assert.deepEqual(h.store.getSnapshot().map(modelTaskLabel), ['Kling V4 Image']);
    assert.equal(await done, true);
    assert.equal(h.requests.length, 1);
    assert.deepEqual(h.requests[0].klingImageRequest, { size: '2:3', resolution: '8K', mode: 'series',
      outputFormat: 'png', count: 3, prompt: 'Paint @Image2 with @Image1.', images: ['blob:second', 'blob:first'] });
    const node = h.node(image.id) as CanvasImage;
    assert.deepEqual(node.data.results?.map(asset => asset.id), expectedIds);
    assert.deepEqual(node.data.results?.map(imageModel), expectedIds.map(() => 'Kling V4 Image'));
    assert.equal(selectedResult(node)?.id, 'kling-third');
  } finally { h.engine.dispose(); }
});

test('imported canvas images only supply references and replacements keep their connections', async () => {
  const original: FileAsset = { id: 'original', kind: 'image', name: 'original.png', url: 'blob:original', width: 1024, height: 1024 };
  const imported = createImportedCanvasImage(original, { x: 100, y: 50 });
  const target: SunburstNode = { id: 'g', type: 'sunburst', position: { x: 0, y: 0 }, data: {
    ...defaultSunburstSettings, provider: 'openai', imageInputs: 16, composer: { prompt: 'Use the original', quantity: 1, ratio: '1:1' },
  } };
  const reference = edge(imported.id, target.id, 'image-0', 'result');
  assert.ok(canConnect(reference, [imported, target], []));
  assert.equal(canConnect(edge(target.id, imported.id, 'image-0', 'result'), [imported, target], []), false);
  const saved = workflowSnapshot({ nodes: [imported, target], edges: [reference], viewport: { x: 0, y: 0, zoom: 1 }, colorMode: 'dark' });
  assert.ok(isImportedCanvasImage(saved.nodes[0]));
  assert.throws(() => preflight(saved, [imported.id], 1), /不能运行/);
  const h = harness(saved);
  try {
    await h.engine.run([target.id], 1);
    const replacement = { ...original, id: 'replacement', url: 'blob:replacement' };
    h.edit(graph => ({ ...graph, nodes: graph.nodes.map(node => node.id === imported.id
      ? { ...imported, data: { ...imported.data, results: [replacement], activeResultId: replacement.id } } : node) }));
    await h.engine.run([target.id], 1);
    assert.deepEqual(h.requests.map(task => [task.nodeId, task.imageRequest?.images]),
      [[target.id, ['blob:original']], [target.id, ['blob:replacement']]]);
    assert.deepEqual(h.graph.edges, saved.edges);
  } finally { h.engine.dispose(); }
});

test('both inpaint models use OpenAI with the saved image and mask', async () => {
  const image: FileAsset = { id: 'original', kind: 'image', name: 'original.png', url: 'blob:original' };
  const mask: FileAsset = { ...image, id: 'mask', name: 'mask.png', url: 'blob:mask' };
  const original = createLibraryNode('image', { x: 0, y: 0 }) as CanvasImage;
  const variant: CanvasImage = {
    id: 'inpaint', type: 'sunburst', position: { x: 500, y: 0 }, data: {
      ...defaultSunburstSettings, provider: 'openai', imageInputs: 1, inpaint: { image, mask },
      composer: { prompt: 'Change the highlighted area', quantity: 1, ratio: 'auto' },
    },
  };
  const wire = edge(original.id, variant.id, 'image-0', 'result');
  const saved = workflowSnapshot({ nodes: [original, variant], edges: [wire], viewport: { x: 0, y: 0, zoom: 1 }, colorMode: 'dark' });
  assert.deepEqual(saved.edges, [{ ...wire, selected: undefined }]);
  const nodes = mapAssets(saved.nodes, asset => ({ ...asset, url: asset.url + '-restored' }));
  assert.deepEqual([...nodeAssetUrls(nodes)], ['blob:original-restored', 'blob:mask-restored']);
  const h = harness({ nodes, edges: saved.edges });
  try {
    assert.ok(await h.engine.run([variant.id], 1));
    h.edit(() => {
      const current = h.node(variant.id) as CanvasImage;
      const data = { ...current.data, provider: 'apimart' as const };
      const patch = changeComposerSettings(data, {
        selection: { modelIds: ['gpt-image-2-6-flare'], multiple: false, autoSelect: false },
      }, { resolution: '2K', quality: 'high' });
      return { nodes: [{ ...current, data: { ...data, ...patch } }], edges: [] };
    });
    assert.ok(await h.engine.run([variant.id], 1));
    assert.deepEqual(h.requests.map(task => [task.nodeId, task.model, task.imageRequest?.provider, task.imageRequest?.images, task.imageRequest?.mask]), [
      [variant.id, 'gpt-image-2.6-sunburst', 'openai', ['blob:original-restored'], 'blob:mask-restored'],
      [variant.id, 'gpt-image-2.6-flare', 'openai', ['blob:original-restored'], 'blob:mask-restored'],
    ]);
    assert.equal(h.requests[1].imageRequest?.size, '2048x2048');
    assert.equal(h.requests[1].imageRequest?.quality, 'high');
    const current = h.node(variant.id) as CanvasImage;
    const incompatible: CanvasImage = { ...current, data: { ...current.data, composer: { ...current.data.composer,
      selection: { modelIds: ['seedream-5-5'], multiple: false, autoSelect: false } } } };
    assert.throws(() => prepareModel({ nodes: [incompatible], edges: [] }, variant.id), /局部重绘需要选择/);
  } finally { h.engine.dispose(); }
});

for (const channelModel of ['gpt-image-2.6', 'gpt-image-2.6-ext'] as const) {
  test(`restored outpaint uses ${channelModel} with its saved frame and protection mask`, async () => {
    const ext = channelModel === 'gpt-image-2.6-ext';
    const node = createLibraryNode('image', { x: 0, y: 0 }) as CanvasImage;
    const image: FileAsset = { id: 'frame', kind: 'image', name: 'frame.png', url: 'blob:frame' };
    const mask = { ...image, id: 'mask', url: 'blob:mask' };
    Object.assign(node.data, { provider: 'apimart', channelModel, size: ext ? 'auto' : '1280x800',
      inpaint: { mode: 'outpaint', image, mask } });
    node.data.composer = { prompt: 'Extend', quantity: 1, ratio: 'auto',
      selection: { modelIds: ['gpt-image-2-6-flare'], multiple: false, autoSelect: false } };
    const nodes = mapAssets([node], asset => ({ ...asset, url: asset.url + '-restored' }));
    const h = harness({ nodes, edges: [] });
    try {
      assert.ok(await h.engine.run([node.id], 1));
      const [{ model, imageRequest }] = h.requests;
      assert.equal(model, ext ? channelModel : 'gpt-image-2.6-flare');
      assert.equal(imageRequest?.variant, 'Flare');
      assert.equal(imageRequest?.provider, 'apimart');
      assert.equal(imageRequest?.channelModel, channelModel);
      assert.equal(imageRequest?.size, ext ? 'auto' : '1280x800');
      assert.deepEqual(imageRequest?.images, ['blob:frame-restored']);
      assert.equal(imageRequest?.mask, ext ? undefined : 'blob:mask-restored');
      assert.equal(imageRequest?.maskMode, ext ? undefined : 'outpaint');
    } finally { h.engine.dispose(); }
  });
}

test('selection execution needs existing unselected image output and returns whether it produced a result', async () => {
  const source = createLibraryNode('image', { x: 0, y: 0 }) as CanvasImage;
  const target = createLibraryNode('image', { x: 500, y: 0 }) as CanvasImage;
  source.data.composer.prompt = 'Upstream sample';
  target.data.composer.prompt = 'Downstream sample';
  const h = harness({ nodes: [source, target], edges: [edge(source.id, target.id, 'image-0', 'result')] });
  const options = { existingImagesOnly: true };
  try {
    assert.throws(() => h.engine.run([target.id], 1, undefined, options), /参考图片尚未就绪/);
    assert.equal(h.requests.length, 0);
    assert.equal(await h.engine.run([source.id], 1, undefined, options), true);
    assert.equal(await h.engine.run([target.id], 1, undefined, options), true);
    assert.deepEqual(h.requests.map(task => task.nodeId), [source.id, target.id]);
    assert.deepEqual(h.requests[1].imageRequest?.images, ['blob:generated']);
  } finally { h.engine.dispose(); }
});

test('workflow sends a connected annotation through Prompt and Seedream without a model call for the editor', async () => {
  const history = commitAnnotations(emptyAnnotationHistory, 'reference', [{ id: 'mark', start: { x: .3, y: .6 } }]);
  const graph: ExecutionGraph = {
    nodes: [
      file('reference'),
      { id: 'edit', type: 'interactive-edit', position: { x: 0, y: 0 }, data: { history } },
      { id: 'prompt', type: 'text', position: { x: 0, y: 0 }, data: {
        text: '改为橙色', content: initialTextDocument('改为橙色', ['annotation-1'], 'prompt'),
      } },
      { id: 'seedream', type: 'seedream', position: { x: 0, y: 0 }, data: { ...defaultSeedreamSettings, imageInputs: 1 } },
    ],
    edges: [
      edge('reference', 'edit', 'image', 'file'), edge('edit', 'prompt', 'annotation-1', 'mark'),
      edge('prompt', 'seedream', 'prompt'),
    ],
  };
  const namingPrompts: string[] = [];
  const h = harness(graph, async () => ({ id: 'edited', name: 'edited', kind: 'image', url: 'blob:edited' }), {
    onImageGenerated: async prompt => { namingPrompts.push(prompt); },
  });
  try {
    await h.engine.run(['seedream'], 1);
    assert.deepEqual(h.requests.map(task => task.nodeId), ['seedream']);
    assert.equal(h.requests[0].seedreamRequest?.prompt, '<point>300 600</point> 改为橙色');
    assert.deepEqual(namingPrompts, [h.requests[0].seedreamRequest?.prompt]);
    assert.deepEqual(h.requests[0].seedreamRequest?.images, ['blob:reference']);
    assert.equal(h.store.getSnapshot()[0].state, 'Done');
  } finally {
    h.engine.dispose();
  }
});

test('Seedream can reuse the manually attached copy of a remote annotation image without losing its original mark', async () => {
  const url = 'https://images.example/shared.png';
  const reference = { ...file('original'), data: { assets: [{ id: 'original', name: 'original', kind: 'image', url }] } } as AppNode;
  const explicit = { ...file('manual'), data: { assets: [{ id: 'manual', name: 'manual', kind: 'image', url }] } } as AppNode;
  const history = commitAnnotations(emptyAnnotationHistory, 'original', [{ id: 'mark', start: { x: .2, y: .5 } }]);
  const graph: ExecutionGraph = { nodes: [
    reference, explicit,
    { id: 'edit', type: 'interactive-edit', position: { x: 0, y: 0 }, data: { history } },
    { id: 'prompt', type: 'text', position: { x: 0, y: 0 }, data: {
      text: '替换', content: initialTextDocument('替换', ['annotation-1'], 'prompt'),
    } },
    { id: 'seedream', type: 'seedream', position: { x: 0, y: 0 }, data: { ...defaultSeedreamSettings, imageInputs: 1 } },
  ], edges: [
    edge('original', 'edit', 'image', 'file'), edge('edit', 'prompt', 'annotation-1', 'mark'),
    edge('prompt', 'seedream', 'prompt'), edge('manual', 'seedream', 'image-0', 'file'),
  ] };
  const snapshots: string[] = [];
  const h = harness(graph, async () => ({ id: 'edited', name: 'edited', kind: 'image', url: 'blob:edited' }), {
    snapshot: async assets => {
      snapshots.push(...assets.map(asset => asset.id));
      return { assets: new Map(assets.map(asset => [asset.url, { ...asset, url: 'blob:shared-reference', contentHash: 'shared' }])), release: () => {} };
    },
  });
  try {
    await h.engine.run(['seedream'], 1);
    assert.deepEqual(snapshots, ['manual']);
    assert.equal(h.requests[0].seedreamRequest?.prompt, '<point>200 500</point> 替换');
    assert.deepEqual(h.requests[0].seedreamRequest?.images, ['blob:shared-reference']);
    assert.equal(h.store.getSnapshot()[0].state, 'Done');
  } finally { h.engine.dispose(); }
});

function splitSeedreamGraph(): ExecutionGraph {
  const position = { x: 0, y: 0 };
  const content = initialTextDocument(' 改成篮球。', ['annotation-1', 'annotation-2'], 'prompt');
  content.content![0].content![1].text = ' 改成足球，把 ';
  const graph: ExecutionGraph = {
    nodes: [
      file('point-image'), file('box-image'), generator('unused'),
      { id: 'point-edit', type: 'interactive-edit', position, data: {
        history: commitAnnotations(emptyAnnotationHistory, 'point-image', [{ id: 'point', start: { x: .3, y: .6 } }]),
      } },
      { id: 'box-edit', type: 'interactive-edit', position, data: {
        history: commitAnnotations(emptyAnnotationHistory, 'box-image', [{ id: 'box', start: { x: .1, y: .2 }, end: { x: .4, y: .5 } }]),
      } },
      { id: 'prompt', type: 'text', position, data: { text: '', content } },
      { id: 'seedream', type: 'seedream', position, data: { ...defaultSeedreamSettings, imageInputs: 1 } },
    ],
    edges: [
      edge('point-image', 'point-edit', 'image', 'file'), edge('box-image', 'box-edit', 'image', 'file'),
      edge('point-edit', 'prompt', 'annotation-1', 'point'), edge('box-edit', 'prompt', 'annotation-2', 'box'),
      edge('prompt', 'seedream', 'prompt'), edge('unused', 'seedream', 'image-0', 'result'),
    ],
  };
  return graph;
}

test('Seedream shares an instruction that lists two marks and keeps local follow-up text with its clause', () => {
  const graph = splitSeedreamGraph();
  const prompt = graph.nodes.find(node => node.id === 'prompt')!;
  assert.equal(prompt.type, 'text');
  assert.ok('content' in prompt.data && prompt.data.content);
  const line = prompt.data.content.content![0];
  const [, , second] = line.content!;
  const [first] = line.content!;
  line.content = [
    { type: 'text', text: '把 ' }, first, { type: 'text', text: ' 和 ' }, second,
    { type: 'text', text: ' 都调亮。把 ' }, first, { type: 'text', text: ' 改为红色。只保留深色条纹。把 ' },
    second, { type: 'text', text: ' 改为蓝色。' },
  ];
  prompt.data.content.content!.push({ type: 'paragraph', content: [{ type: 'text', text: '保持原有构图。' }] });
  assert.deepEqual(prepareModel(graph, 'seedream').map(task => task.seedreamRequest?.prompt), [
    '把 <point>300 600</point> 都调亮。\n把 <point>300 600</point> 改为红色。\n只保留深色条纹。\n保持原有构图。',
    '把 <bbox>100 200 400 500</bbox> 都调亮。\n把 <bbox>100 200 400 500</bbox> 改为蓝色。\n保持原有构图。',
  ]);
  line.content[2].text = ' 改为黑色 ';
  assert.throws(() => preflight(graph, ['seedream'], 1), /分开不同原图的标注指令/);
});

test('Seedream continues after a split request fails and retries only that original', async () => {
  const h = harness(splitSeedreamGraph(), async task => {
    if (task.seedreamGroup?.index === 0 && h.requests.length === 1) throw new Error('point failed');
    return { id: String(task.seedreamGroup?.index), kind: 'image', name: 'result', url: 'blob:result' };
  });
  try {
    await h.engine.run(['seedream'], 1);
    assert.deepEqual(h.requests.map(task => [task.seedreamRequest?.images, task.seedreamRequest?.prompt]), [
      [['blob:point-image'], '<point>300 600</point> 改成足球'],
      [['blob:box-image'], '把 <bbox>100 200 400 500</bbox>  改成篮球。'],
    ]);
    const tasks = h.store.getSnapshot();
    assert.deepEqual(tasks.map(task => task.state), ['Failed', 'Done']);
    assert.deepEqual(tasks.map(modelTaskLabel), ['Seedream 5.5 · 原图 1/2', 'Seedream 5.5 · 原图 2/2']);
    assert.equal(tasks[0].batchId, tasks[1].batchId);
    assert.equal(selectedResult(h.node('seedream'))?.id, '1');
    const group = tasks[0].seedreamGroup;
    assert.ok(group);
    await h.engine.run(['seedream'], 1, group.imageId);
    assert.deepEqual(h.requests.map(task => task.seedreamGroup?.imageId), ['point-image', 'box-image', 'point-image']);
    const node = h.node('seedream');
    assert.ok(isImageGeneratorNode(node));
    assert.deepEqual(node.data.results?.map(asset => asset.id), ['1', '0']);
  } finally { h.engine.dispose(); }
});

test('current model signatures reuse upstream results, including locked nodes', async () => {
  for (const recording of ['apimart', 'openai'] as const) for (const locked of [false, true]) {
    const graph = recordedSunburstGraph(recording);
    graph.nodes = graph.nodes.map(node => node.id === 'upstream' ? { ...node, data: { ...node.data, locked } } as AppNode : node);
    const h = harness(graph);
    await h.engine.run(['downstream'], 1);
    assert.deepEqual(h.requests.map(task => task.nodeId), ['downstream'], `${recording}, locked=${locked}`);
    assert.deepEqual(h.requests[0].imageRequest?.images, ['blob:cached']);
    assert.ok(h.store.getSnapshot().every(task => task.state === 'Done'));
    h.engine.dispose();
  }
});

test('upstream image results survive model, provider, input and parameter changes', async () => {
  for (const change of ['model-upgrade', 'variant', 'provider', 'prompt', 'image', '2K', '4K', 'quality', 'output', 'signature', 'locked-size', 'openai-to-apimart']) {
    const graph = recordedSunburstGraph(change === 'model-upgrade' ? 'legacy' : change === 'openai-to-apimart' ? 'openai' : 'apimart');
    graph.nodes = graph.nodes.map(node => {
      if (change === 'prompt' && node.id === 'upstream' && isImageGeneratorNode(node) && node.type === 'sunburst') return { ...node, data: { ...node.data, composer: { ...node.data.composer!, prompt: 'A different circle' } } };
      if (change === 'image' && node.id === 'source') return { ...node, data: { ...node.data, results: [generatedAsset('replacement')] } } as AppNode;
      if (node.id !== 'upstream' || !isImageGeneratorNode(node)) return node;
      return { ...node, data: { ...node.data,
        ...(change === 'provider' ? { provider: 'openai' } : change === 'openai-to-apimart' ? { provider: 'apimart', channelModel: 'gpt-image-2.6' } : {}),
        ...(['2K', '4K', 'locked-size'].includes(change) ? { size: change === '2K' ? '2048x2048' : '3840x2160', locked: change === 'locked-size' } : {}),
        ...(change === 'quality' ? { quality: 'high' } : {}),
        ...(change === 'variant' ? { variant: 'Flare' } : {}),
        ...(['output', 'signature'].includes(change) ? { results: node.data.results!.map(asset => ({ ...asset, generation: { ...asset.generation!, ...(change === 'output' ? { outputSignature: 'wrong' } : { inputSignature: '{broken' }) } })) } : {}),
      } } as AppNode;
    });
    const h = harness(graph); await h.engine.run(['downstream'], 1);
    assert.deepEqual(h.requests.map(task => task.nodeId), ['downstream'], change);
    assert.deepEqual(h.requests[0].imageRequest?.images, ['blob:cached']);
    assert.ok(h.store.getSnapshot().every(task => task.state === 'Done'));
    h.engine.dispose();
  }
});
test('existing image cuts off invalid or missing generation inputs; explicitly running it still validates', async () => {
  for (const type of ['sunburst', 'nano-banana', 'seedream'] as const) {
    const graph: ExecutionGraph = { nodes: [
      { ...generator('up'), type, data: { results: [generatedAsset('chosen')], activeResultId: 'chosen' } } as AppNode,
      generator('down'), textNode('prompt', 'paint'),
    ], edges: [edge('prompt', 'down', 'prompt'), edge('up', 'down', 'image-0', 'result')] };
    const h = harness(graph);
    await h.engine.run(['down'], 1);
    assert.deepEqual(h.requests.map(task => task.nodeId), ['down']);
    assert.deepEqual(h.requests[0].imageRequest?.images, ['blob:chosen']);
    assert.throws(() => h.engine.run(['up'], 1), /提示词/);
    h.engine.dispose();
  }
});

const textNode = (id: string, text: string): AppNode => ({ id, type: 'text', position: { x: 0, y: 0 }, data: { text } });
async function until(check: () => boolean) { for (let i = 0; i < 100; i++) { if (check()) return; await new Promise(resolve => setTimeout(resolve, 1)); } assert.fail('condition not reached'); }
const changeAsset = (graph: ExecutionGraph, id: string, assetId: string): ExecutionGraph => ({ ...graph, nodes: graph.nodes.map(node => node.id === id ? { ...file(id), data: { assets: [{ id: assetId, name: assetId, kind: 'image', url: `blob:${assetId}` }] } } as AppNode : node) });
const generatedAsset = (id: string): FileAsset => ({ id, name: id, kind: 'image', url: `blob:${id}` });

function midjourneyFixture() {
  const node = createLibraryNode('image', { x: 0, y: 0 }) as CanvasImage;
  node.data.composer = { ...node.data.composer, prompt: '', quantity: 4 };
  node.data.results = ['grid_a', 'grid_b'].flatMap(taskId => [1, 2, 3, 4].map(index => {
    const id = taskId + index;
    return { ...generatedAsset(id), width: 1024, height: 1536, midjourney: { taskId, index },
      generation: { version: 1 as const, taskId: 'local_' + taskId, outputSignature: id,
        inputSignature: JSON.stringify(['model-input-v1', 'midjourney', { prompt: 'original' }]) } };
  }));
  node.data.activeResultId = 'grid_b2';
  const bounds = { x: 100, y: 200, width: 384, height: 576 };
  const choice = { sourceNodeId: node.id, sourceId: 'grid_b2', strength: 'low' as const };
  const { node: output, edge: link, variation } = buildMidjourneyVariation(node, choice, bounds, [bounds]);
  return { node, bounds, choice, output, link, variation, graph: { nodes: [node, output], edges: [link] } };
}

test('a variation creates a connected Midjourney generator and only publishes the new grid to that node', async () => {
  const { node, output, link, variation } = midjourneyFixture();
  const graph = { nodes: [node], edges: [edge('missing-batch', node.id, 'prompt', 'batch')] };
  const h = harness(graph, async () => [1, 2, 3, 4].map(index => ({
    ...generatedAsset('new' + index), midjourney: { taskId: 'new_grid', index },
  })));
  assert.equal(canConnect(link, [node, output], []), true);
  assert.deepEqual(output.position, { x: 100 + 384 + 64 + 192, y: 200 });
  assert.equal(output.data.composer.ratio, '2:3');
  assert.equal(output.data.composer.quantity, 1);
  assert.equal(output.data.composer.prompt, 'original');
  assert.deepEqual(output.data.composer.selection?.modelIds, ['midjourney']);
  assert.equal(output.data.label, '弱变体');
  assert.throws(() => h.engine.run([node.id], 1, undefined, { variation }));
  const pending = h.engine.run([output.id], 1, undefined, {
    variation, additions: {
      sourceId: node.id, graph: { nodes: [output], edges: [link] },
      publish: () => h.edit(current => ({ nodes: [...current.nodes, output], edges: [...current.edges, link] })),
    },
  });
  assert.equal(h.requests.length, 0);
  assert.equal(h.graph.nodes.length, 2);
  assert.equal(selectedResult(h.node(output.id)), undefined);
  const [task] = h.store.getSnapshot();
  assert.equal(task.state, 'Queued');
  assert.equal(task.nodeId, output.id);
  assert.equal(modelTaskLabel(task), 'Midjourney · 弱变体');
  assert.deepEqual(canvasImageSize('1:1', undefined, undefined, task), { width: 384, height: 576 });
  assert.equal(await pending, true);
  assert.equal(h.requests.length, 1);
  assert.deepEqual(h.requests[0].midjourneyVariation, {
    ...variation, taskId: 'grid_b', index: 2, width: 1024, height: 1536, prompt: 'original',
  });
  assert.deepEqual(h.node(node.id).data, node.data);
  const saved = workflowSnapshot({ ...h.graph, colorMode: 'dark', viewport: { x: 0, y: 0, zoom: 1 } });
  const savedOutput = saved.nodes.find(item => item.id === output.id) as CanvasImage;
  assert.equal(savedOutput.data.results?.length, 4);
  assert.equal(saved.nodes.length, 2);
  const current = selectedResult(savedOutput)!;
  assert.equal(current.generation?.taskId, task.id);
  assert.equal(savedImagePrompt(current), 'original');
  assert.equal(imageModel(current), 'Midjourney');
  assert.deepEqual(midjourneySource(current), { taskId: 'new_grid', index: 4 });
  assert.equal(midjourneySource({ ...current, midjourney: undefined }), undefined);
  assert.equal(midjourneySource({ ...current, crop: { source: current, rect: { x: 0, y: 0, width: 1, height: 1 } } }), undefined);
  h.engine.dispose();
});

test('strong and weak variations can run in separate nodes while the source browses other thumbnails', async () => {
  const { node, output, bounds, choice, graph, variation } = midjourneyFixture();
  const high = buildMidjourneyVariation(node, { ...choice, strength: 'high' }, bounds, [{ ...bounds, x: bounds.x + 448 }]);
  assert.equal(high.node.position.x, output.position.x + 448);
  assert.equal(high.node.data.label, '强变体');
  const h = harness({ nodes: [...graph.nodes, high.node], edges: [...graph.edges, high.edge] },
    async task => generatedAsset(task.midjourneyVariation!.strength));
  const lowRun = h.engine.run([output.id], 1, undefined, { variation });
  const highRun = h.engine.run([high.node.id], 1, undefined, { variation: high.variation });
  h.edit(current => ({ ...current, nodes: current.nodes.map(item => item.id !== node.id ? item
    : { ...node, data: { ...node.data, activeResultId: 'grid_a1' } }) }));
  assert.deepEqual(await Promise.all([lowRun, highRun]), [true, true]);
  assert.equal(selectedResult(h.node(node.id))?.id, 'grid_a1');
  assert.equal(selectedResult(h.node(output.id))?.id, 'low');
  assert.equal(selectedResult(h.node(high.node.id))?.id, 'high');
  assert.ok(h.requests.every(task => task.midjourneyVariation?.sourceId === 'grid_b2'));
  h.engine.dispose();
});

test('failed variation retries in the same child using the original thumbnail and disconnect cancels it', async () => {
  const { node, output, variation, graph } = midjourneyFixture();
  let resolve!: (image: FileAsset) => void;
  const h = harness(graph, async task => {
    if (!task.retryOf) throw new Error('selection failed');
    return new Promise<FileAsset>(done => { resolve = done; });
  });
  assert.equal(await h.engine.run([output.id], 1, undefined, { variation }), false);
  assert.equal(selectedResult(h.node(node.id))?.id, variation.sourceId);
  assert.equal(selectedResult(h.node(output.id)), undefined);
  const [failed] = h.store.getSnapshot();
  assert.equal(failed.state, 'Failed');
  h.edit(current => ({ ...current, nodes: [{ ...node, data: { ...node.data, activeResultId: 'grid_a1' } }, output] }));
  assert.throws(() => h.engine.run([output.id], 1, undefined, { variation }), /请选择/);
  const retry = h.engine.run([output.id], 1, undefined, { variation: failed.midjourneyVariation, retry: { taskId: failed.id } });
  await until(() => h.requests.length === 2);
  assert.equal(h.requests[1].nodeId, output.id);
  assert.deepEqual(h.requests[1].midjourneyVariation, failed.midjourneyVariation);
  h.edit(current => ({ ...current, edges: [] }));
  resolve(generatedAsset('late'));
  assert.equal(await retry, false);
  await until(() => h.discarded.length === 1);
  assert.equal(h.store.getSnapshot()[1].state, 'Cancelled');
  assert.equal(selectedResult(h.node(output.id)), undefined);
  assert.equal(selectedResult(h.node(node.id))?.id, 'grid_a1');
  h.engine.dispose();
});

function upscaleFixture() {
  const image = { ...generatedAsset('chosen'), width: 1536, height: 1024 };
  const source = createLibraryNode('image', { x: 0, y: 0 }) as CanvasImage;
  source.data.results = [image, generatedAsset('other')];
  source.data.activeResultId = image.id;
  source.data.composer.prompt = 'edited after generation';
  const size = canvasImageSize('auto', image);
  const position = placeImageOutput({ x: 0, y: 0, ...size }, [], size);
  const output = createUpscaleNode(position, image, '4K');
  const link = edge(source.id, output.id, 'image-0', 'result');
  const upscale = { sourceNodeId: source.id, sourceId: image.id, url: image.url, imageSize: '4K' as const, width: image.width, height: image.height };
  return { source, output, upscale, graph: { nodes: [source, output], edges: [link] } };
}

test('upscale queues the adjacent generator immediately and fills that same node from the selected version', async () => {
  const { graph, source, output, upscale } = upscaleFixture();
  const h = harness(graph);
  assert.equal(canConnect(graph.edges[0], graph.nodes, []), true);
  assert.equal(output.position.x, 576 + 64 + 576 / 2);
  assert.equal(isImportedCanvasImage(output), false);
  const done = h.engine.run([output.id], 1, undefined, { upscale });
  const [task] = h.store.getSnapshot();
  assert.equal(h.requests.length, 0);
  assert.equal(task.state, 'Queued');
  assert.equal(task.nodeId, output.id);
  assert.equal(modelTaskLabel(task), '放大图片 · 4K');
  assert.deepEqual(canvasImageSize('1:1', undefined, undefined, task), { width: 576, height: 384 });
  assert.throws(() => h.engine.run([output.id], 1), /运行中的任务/);
  const moved = { x: 1100, y: 400 };
  h.edit(current => ({ ...current, nodes: [
    { ...source, data: { ...source.data, activeResultId: 'other' } }, { ...output, position: moved },
  ] }));
  assert.equal(await done, true);
  assert.deepEqual(h.requests.map(item => [item.nodeId, item.model, item.upscale?.url]), [[output.id, 'nano-banana-3-ext', 'blob:chosen']]);
  assert.equal(h.graph.nodes.length, 2);
  assert.equal(selectedResult(h.node(source.id))?.id, 'other');
  assert.deepEqual(h.node(output.id).position, moved);
  const result = selectedResult(h.node(output.id))!;
  assert.equal(result.generation?.taskId, task.id);
  assert.deepEqual(JSON.parse(result.generation!.inputSignature)[2], { generationType: 'upscale', imageSize: '4K', sourceId: 'chosen' });
  assert.equal(h.store.getSnapshot()[0].state, 'Done');
  h.engine.dispose();
});

test('undo, disconnect and queue cancellation discard late upscale results, even after restoring the branch', async () => {
  for (const action of ['undo', 'disconnect', 'cancel']) {
    const { graph, source, output, upscale } = upscaleFixture();
    let resolve!: (asset: FileAsset) => void;
    const h = harness(graph, () => new Promise<FileAsset>(done => { resolve = done; }));
    const done = h.engine.run([output.id], 1, undefined, { upscale });
    await until(() => h.requests.length === 1);
    if (action === 'cancel') h.store.update(tasks => tasks.map(task => ({ ...task, state: 'Cancelled' })));
    else h.edit(() => ({ nodes: action === 'undo' ? [source] : graph.nodes, edges: [] }));
    h.edit(() => graph);
    resolve(generatedAsset('late'));
    assert.equal(await done, false);
    await until(() => h.discarded.length === 1);
    assert.equal(h.store.getSnapshot()[0].state, 'Cancelled');
    assert.equal(selectedResult(h.node(output.id)), undefined);
    assert.equal(selectedResult(h.node(source.id))?.id, 'chosen');
    h.engine.dispose();
  }
});

test('Runs = 3 continues independent attempts after first or middle failure without retrying', async () => {
  for (const failureIndex of [0, 1]) {
    let attempts = 0;
    const h = harness(fixture(), async () => {
      if (attempts++ === failureIndex) throw new Error('one attempt failed');
      return generatedAsset(`result-${attempts}`);
    });
    await h.engine.run(['g'], 3);
    assert.deepEqual(h.requests.map(task => task.nodeId), ['g', 'g', 'g']);
    const targets = h.store.getSnapshot().filter(task => task.nodeId === 'g');
    assert.deepEqual(targets.map(task => task.state), [0, 1, 2].map(index => index === failureIndex ? 'Failed' : 'Done'));
    assert.ok(targets.every(task => task.started > 0));
    assert.equal(new Set(h.requests.filter(task => task.nodeId === 'g').map(task => task.id)).size, 3);
    const output = h.node('g'); assert.ok(isImageGeneratorNode(output)); assert.equal(output.data.results?.length, 2);
    h.engine.dispose();
  }
});

test('multi-run cancellation or input invalidation stops remaining attempts, including after a failed attempt', async () => {
  for (const invalidate of [false, true]) {
    let attempts = 0, resolve!: (asset: FileAsset) => void;
    const h = harness(fixture(), async () => {
      if (attempts++ === 0) throw new Error('first attempt failed');
      return new Promise<FileAsset>(done => { resolve = done; });
    });
    const done = h.engine.run(['g'], 3);
    await until(() => attempts === 2);
    if (invalidate) h.edit(graph => changeAsset(graph, 'a', 'new-input'));
    else h.store.update(tasks => tasks.map(task => task.nodeId === 'g' && isActiveTask(task) ? { ...task, state: 'Cancelled' } : task));
    await done;
    resolve(generatedAsset('late-result')); await new Promise(done => setTimeout(done, 1));
    assert.equal(attempts, 2);
    assert.deepEqual(h.store.getSnapshot().filter(task => task.nodeId === 'g').map(task => task.state), ['Failed', 'Cancelled', 'Cancelled']);
    const output = h.node('g'); assert.ok(isImageGeneratorNode(output)); assert.equal(output.data.results?.length ?? 0, 0);
    h.engine.dispose();
  }
});

test('official SVG generation accepts a raster reference in the workflow', async () => {
  const graph = fixture();
  graph.nodes = graph.nodes.map(node => node.id === 'g' ? { ...node, data: { ...node.data, outputFormat: 'svg' } } as AppNode : node);
  const h = harness(graph);
  await h.engine.run(['g'], 1);
  assert.equal(h.requests.length, 1);
  assert.equal(h.requests[0].imageRequest?.outputFormat, 'svg');
  h.engine.dispose();
});

test('APIMart waits for its existing async task beyond the generic image deadline and still supports cancellation', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const graph: ExecutionGraph = { nodes: [
    { id: 'prompt', type: 'text', position: { x: 0, y: 0 }, data: { text: 'An orange circle' } },
    { id: 'g', type: 'sunburst', position: { x: 0, y: 0 }, data: { ...defaultSunburstSettings, provider: 'apimart', imageInputs: 1 } },
  ], edges: [edge('prompt', 'g', 'prompt')] };
  let requestSignal: AbortSignal | undefined;
  const h = harness(graph, (_task, signal) => { requestSignal = signal; return new Promise(() => {}); });
  const running = h.engine.run(['g'], 1);
  for (let index = 0; index < 80; index++) await Promise.resolve();
  assert.equal(h.requests.length, 1);
  t.mock.timers.tick(620000);
  for (let index = 0; index < 80; index++) await Promise.resolve();
  assert.equal(requestSignal?.aborted, false);
  assert.equal(h.store.getSnapshot()[0].state, 'Running');
  assert.equal(h.requests.length, 1);
  h.store.update(tasks => tasks.map(task => ({ ...task, state: 'Cancelled' })));
  await running;
  assert.equal(requestSignal?.aborted, true);
  assert.equal(h.store.getSnapshot()[0].state, 'Cancelled');
  h.engine.dispose();
});

test('Seedream 5.5 waits for its existing async task beyond the generic image deadline and still supports cancellation', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const graph: ExecutionGraph = { nodes: [
    { id: 'prompt', type: 'text', position: { x: 0, y: 0 }, data: { text: 'An orange circle' } },
    { id: 'g', type: 'seedream', position: { x: 0, y: 0 }, data: { ...defaultSeedreamSettings, imageInputs: 1 } },
  ], edges: [edge('prompt', 'g', 'prompt')] };
  let requestSignal: AbortSignal | undefined;
  const h = harness(graph, (_task, signal) => { requestSignal = signal; return new Promise(() => {}); });
  const running = h.engine.run(['g'], 1);
  for (let index = 0; index < 80; index++) await Promise.resolve();
  assert.equal(h.requests.length, 1);
  t.mock.timers.tick(620000);
  for (let index = 0; index < 80; index++) await Promise.resolve();
  assert.equal(requestSignal?.aborted, false);
  assert.equal(h.store.getSnapshot()[0].state, 'Running');
  assert.equal(h.requests.length, 1);
  h.store.update(tasks => tasks.map(task => ({ ...task, state: 'Cancelled' })));
  await running;
  assert.equal(requestSignal?.aborted, true);
  assert.equal(h.store.getSnapshot()[0].state, 'Cancelled');
  h.engine.dispose();
});

test('provider-cancelled APIMart tasks and their dependents end as Cancelled and preserve prior outputs', async () => {
  const previous: FileAsset = { id: 'previous', name: 'previous.png', kind: 'image', url: 'blob:previous' };
  for (const downstream of [false, true]) {
    const graph: ExecutionGraph = { nodes: [
      { id: 'prompt', type: 'text', position: { x: 0, y: 0 }, data: { text: 'A circle' } },
      { id: 'g', type: 'sunburst', position: { x: 0, y: 0 }, data: { ...defaultSunburstSettings, provider: 'apimart', imageInputs: 1, ...(downstream ? {} : { results: [previous] }) } },
      ...(downstream ? [generator('d')] : []),
    ], edges: [edge('prompt', 'g', 'prompt'), ...(downstream ? [edge('prompt', 'd', 'prompt'), edge('g', 'd', 'image-0', 'result')] : [])] };
    const h = harness(graph, async () => { throw new ModelRequestCancelled('APIMart 任务已取消。任务编号：task_cancelled'); });
    await h.engine.run([downstream ? 'd' : 'g'], 1);
    assert.equal(h.requests.length, 1);
    assert.ok(h.store.getSnapshot().every(task => task.state === 'Cancelled'));
    assert.ok(h.store.getSnapshot().every(task => task.error?.includes('task_cancelled')));
    if (!downstream) assert.equal(selectedResult(h.node('g'))?.id, 'previous');
    h.engine.dispose();
  }
});

test('Image composer batches use the inline prompt, with a connected Prompt taking precedence', () => {
  const image = generator('image');
  assert.ok(isImageGeneratorNode(image) && image.type === 'sunburst');
  image.data.composer = { prompt: 'inline prompt', ratio: '1:1', quantity: 20 };
  const graph: ExecutionGraph = { nodes: [image, textNode('text', 'connected prompt')], edges: [] };
  preflight(graph, ['image'], 20);
  assert.equal(prepareModel(graph, 'image')[0].imageRequest?.prompt, 'inline prompt');
  graph.edges = [edge('text', 'image', 'prompt')];
  assert.equal(prepareModel(graph, 'image')[0].imageRequest?.prompt, 'connected prompt');
  assert.throws(() => preflight(graph, ['image'], 21), /1–20/);
  image.data.composer.selection = { modelIds: ['seedream-5-5'], multiple: false, autoSelect: false };
  assert.doesNotThrow(() => preflight(graph, ['image'], 1));
  assert.equal(prepareModel(graph, 'image')[0].seedreamRequest?.prompt, 'connected prompt');
  image.data.composer.selection = { modelIds: ['nano-banana-pro'], multiple: false, autoSelect: false };
  image.data.composer.modelSettings = { 'nano-banana-pro': { resolution: '4K', outputFormat: 'jpeg' } };
  image.data.composer.ratio = '1:8'; // Saved when Pro was a placeholder.
  assert.doesNotThrow(() => preflight(graph, ['image'], 1));
  assert.deepEqual(prepareModel(graph, 'image')[0].nanoBananaRequest, {
    model: 'gemini-3-pro-image-preview', aspectRatio: 'auto', imageSize: '4K',
    outputFormat: 'jpeg', prompt: 'connected prompt', images: [],
  });
});

test('Seedream Image composer executes a batch and commits both results to the existing canvas node', async () => {
  const image = generator('image');
  assert.ok(isImageGeneratorNode(image) && image.type === 'sunburst');
  image.data.composer = { prompt: 'a leaf', ratio: '1:1', quantity: 2,
    selection: { modelIds: ['seedream-5-5'], autoSelect: false, multiple: false },
    modelSettings: { 'seedream-5-5': { resolution: '2K', background: 'transparent', outputFormat: 'png' } } };
  const h = harness({ nodes: [image], edges: [] });
  await h.engine.run([image.id], image.data.composer.quantity);
  assert.equal(h.requests.length, 2);
  for (const { seedreamRequest } of h.requests) {
    assert.deepEqual(seedreamRequest, {
      ...defaultSeedreamSettings, prompt: 'a leaf', size: '1:1', resolution: '2K',
      background: 'transparent', outputFormat: 'png', images: [],
    });
  }
  const finished = h.store.getSnapshot();
  assert.deepEqual(finished.map(task => task.state), ['Done', 'Done']);
  const saved = h.node(image.id);
  assert.ok(isImageGeneratorNode(saved) && saved.type === 'sunburst');
  assert.deepEqual(saved.data.results?.map(asset => asset.generation?.taskId).sort(), finished.map(task => task.id).sort());
  assert.ok(selectedResult(saved)?.generation?.taskId);
  assert.ok(saved.data.results?.every(asset => typeof asset.createdAt === 'number' && asset.createdAt > 0));
  h.engine.dispose();
});


test('Image Prompt runs only the image with authored or selected Text output across all composer models', async () => {
  const source = { ...createLibraryNode('text', { x: 0, y: 0 }), id: 'text' };
  source.data.textComposer.prompt = '手写提示词';
  source.data.locked = true; // Reading a locked upstream output is allowed.
  const upstream = { ...createLibraryNode('image', { x: -500, y: 0 }), id: 'unready-image' };
  const target = { ...createLibraryNode('image', { x: 500, y: 0 }), id: 'target' } as CanvasImage;
  const wires = [edge(source.id, target.id, 'prompt', 'text'), edge(upstream.id, source.id, 'image-0', 'result')];
  for (const model of ['gpt-image-2-6', 'seedream-5-5', 'nano-banana-2-1', 'nano-banana-pro'] as const) {
    for (const text of ['', '当前选中的生成结果']) {
      const selected = { ...source, data: { ...source.data, text } };
      const image: CanvasImage = { ...target, data: { ...target.data, composer: { ...target.data.composer, prompt: '保留本地草稿',
        selection: { modelIds: [model], autoSelect: false, multiple: false } } } };
      const h = harness({ nodes: [upstream, selected, image], edges: wires });
      try {
        await h.engine.run([target.id], 1);
        assert.equal(h.requests.length, 1);
        const task = h.requests[0];
        assert.equal(task.nodeId, target.id);
        assert.equal(task.imageRequest?.prompt ?? task.seedreamRequest?.prompt ?? task.nanoBananaRequest?.prompt, text || source.data.textComposer.prompt);
        assert.deepEqual(h.node(source.id).data, selected.data);
        assert.equal((h.node(target.id) as typeof image).data.composer.prompt, '保留本地草稿');
      } finally { h.engine.dispose(); }
    }
  }
  const empty = { ...source, data: { ...source.data, textComposer: { ...source.data.textComposer, prompt: '' } } };
  const invalid = { nodes: [empty, target], edges: [wires[0]] };
  assert.throws(() => preflight(invalid, [target.id], 1), /非空/);
  assert.throws(() => prepareModel(invalid, target.id), /非空/);
});

test('Batch runs each prompt on the same target and retries only the chosen item', async () => {
  const batch = createLibraryNode('batch', { x: 0, y: 0 });
  batch.data.uploads = ['cat', 'dog'].map(text => ({ id: text, text }));
  const image = createLibraryNode('image', { x: 0, y: 0 });
  const h = harness({ nodes: [batch, image], edges: [edge(batch.id, image.id, 'prompt', 'batch')] });
  try {
    assert.ok(await h.engine.run([image.id], 1));
    assert.deepEqual(h.requests.map(task => task.imageRequest?.prompt).sort(), ['cat', 'dog']);
    const retryBinding = h.store.getSnapshot()[1].batchBinding;
    assert.ok(retryBinding);
    assert.throws(() => h.engine.run([image.id], 1, undefined, { retry: {} }), /已接入 Batch/);
    assert.ok(await h.engine.run([image.id], 1, undefined, { retry: { batchBinding: retryBinding } }));
    assert.equal(h.requests.length, 3);
    assert.equal(h.requests[2].imageRequest?.prompt, retryBinding.item);
  } finally { h.engine.dispose(); }
});
