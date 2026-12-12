import test from 'node:test';
import assert from 'node:assert/strict';
import type { AppNode, SunburstNode } from './types';
import { connectionChoices, choiceConnection, type PendingConnection } from './connectionRecommendations.ts';
import { canConnect } from './connectionRules.ts';
import { defaultSunburstSettings } from './sunburst.ts';

const text: AppNode = { id: 'text', type: 'text', position: { x: 0, y: 0 }, data: { text: '' } };
const image: AppNode = { id: 'image', type: 'file', position: { x: 0, y: 0 }, data: { assets: [{ id: 'a', name: 'a.png', url: 'blob:a', kind: 'image' }] } };
const generator: SunburstNode = { id: 'generator', type: 'sunburst', position: { x: 0, y: 0 }, data: { ...defaultSunburstSettings, imageInputs: 1 } };
function pending(nodeId: string, direction: 'source' | 'target' = 'source', handleId: string | null = null): PendingConnection {
  return { nodeId, direction, handleId, screen: { x: 400, y: 300 }, position: { x: 200, y: 150 } };
}

test('empty Image composers wire together and recommend compatible Image or Text targets', () => {
  const first: SunburstNode = { ...generator, id: 'first', data: { ...generator.data, composer: { prompt: '', ratio: '1:1', quantity: 1 } } };
  const second = { ...first, id: 'second' };
  const nodes = [first, second, generator, text, image];
  const link = { source: first.id, sourceHandle: 'result', target: second.id, targetHandle: 'image-0' };
  assert.ok(canConnect(link, nodes, []));
  for (const source of [generator.id, image.id]) {
    assert.equal(canConnect({ ...link, source, sourceHandle: source === image.id ? 'file' : 'result' }, nodes, []), false);
  }
  assert.equal(canConnect({ ...link, target: generator.id }, nodes, []), false);
  assert.equal(canConnect({ ...link, source: text.id, sourceHandle: null, targetHandle: 'prompt' }, nodes, []), false);
  for (const [origin, direction, handle] of [[first.id, 'source', 'result'], [second.id, 'target', 'image-0']] as const) {
    const start = pending(origin, direction, handle);
    const choices = connectionChoices(start, nodes);
    assert.deepEqual(choices.map(choice => choice.itemId), direction === 'source' ? ['image', 'text', 'video', 'blur', 'color-grade', 'color-tint', 'shader-effect', 'image-filter', 'overlay-image', 'export', 'batch', 'router'] : ['image', 'batch', 'router']);
    assert.deepEqual(choiceConnection(start, choices[0], origin === first.id ? second.id : first.id), link);
  }
  assert.deepEqual(connectionChoices(pending(second.id, 'target', 'prompt'), nodes).map(choice => choice.itemId), ['text', 'batch', 'router']);
});

test('quick-created targets align their input with the drop using the source image ratio', () => {
  const size = (width: number, height: number): SunburstNode => ({ ...generator, data: {
    ...generator.data, composer: { prompt: '', ratio: 'auto', quantity: 1 },
    results: [{ id: 'asset', name: 'source.png', kind: 'image', url: 'blob:source', width, height }],
  } });
  const start = pending(generator.id, 'source', 'result');
  for (const [width, height, portX, portY] of [[3, 4, -24, 288], [2, 1, -216, 224]]) {
    const [choice] = connectionChoices(start, [size(width, height)]);
    assert.deepEqual([choice.portX, choice.portY], [portX, portY]);
  }
});

test('Video enforces three typed inputs, slot limits and compatible forward and reverse recommendations', async () => {
  const { createLibraryNode } = await import('../components/libraryCatalog.ts');
  const { migrateLegacyImageGraph } = await import('../persistence/legacyImageMigration.ts');
  const position = { x: 0, y: 0 };
  const target = createLibraryNode('video', position);
  const movie = { ...target, id: 'import', data: { label: 'example.mp4', asset: { id: 'asset', kind: 'video' as const, name: 'example.mp4', url: 'blob:test' } } };
  const still = createLibraryNode('image', position), prompt = createLibraryNode('text', position);
  const nodes = [target, movie, still, prompt];
  const wire = (source: string, sourceHandle: string, targetHandle: string) => ({ id: source, source, sourceHandle, target: target.id, targetHandle });
  const inputs = [wire(prompt.id, 'text', 'prompt'), wire(still.id, 'result', 'image-9'), wire(movie.id, 'video', 'video-4')];
  for (const edge of inputs) assert.ok(canConnect(edge, nodes, []));
  for (const edge of [wire(prompt.id, 'text', 'video-0'), wire(still.id, 'result', 'image-10'), wire(movie.id, 'video', 'video-5'),
    { ...inputs[2], target: movie.id }, { ...inputs[0], target: movie.id }]) assert.equal(canConnect(edge, nodes, []), false);
  assert.equal(canConnect(inputs[2], nodes, inputs), false);
  assert.deepEqual(connectionChoices(pending(movie.id, 'source', 'video'), nodes).map(choice => choice.handleId), ['video-0', 'item-0', 'in']);
  assert.deepEqual(connectionChoices(pending(target.id, 'target', 'video-0'), nodes).map(choice => choice.handleId), ['video', 'batch', 'out']);
  for (const legacy of [[], [text]]) {
    const restored = migrateLegacyImageGraph([...nodes, ...legacy], inputs);
    assert.deepEqual(new Set(restored.edges.map(edge => edge.id)), new Set(inputs.map(edge => edge.id)));
  }
});

test('Seedance frame ports, mentions and generation agree after mode switches', async () => {
  const { libraryNodeFactories: create } = await import('../components/libraryCatalog.ts');
  const { editPromptMentions } = await import('./promptMentions.ts');
  const { videoRunInput } = await import('./videoRunInput.ts');
  const position = { x: 0, y: 0 };
  const video = create.video(position);
  const first = create.image(position), last = create.image(position);
  for (const node of [first, last]) node.data.results = [{ id: node.id, name: 'image.png', url: 'blob:' + node.id, kind: 'image' }];
  const nodes = [first, last, video, create.video(position), create.audio(position)];
  const wire = (index: number, sourceHandle: string, targetHandle: string) => ({
    id: targetHandle, source: nodes[index].id, sourceHandle, target: video.id, targetHandle,
  });
  const start = wire(0, 'result', 'first-frame'), end = wire(1, 'result', 'last-frame');
  const ref = wire(0, 'result', 'image-0'), clip = wire(3, 'video', 'video-0'), music = wire(4, 'audio', 'audio-0');
  const run = (...edges: typeof start[]) => videoRunInput(video.id, video.data.videoComposer!, { nodes, edges });
  video.data.videoComposer!.modelOptions = { seedance: { mode: 'first' } };
  assert.ok(canConnect(start, nodes, []));
  for (const edge of [end, ref, clip, music]) {
    assert.equal(canConnect(edge, nodes, []), false);
    assert.throws(() => run(start, edge), /帧图片/);
  }
  assert.equal(editPromptMentions(video.id, { prompt: '', mentions: [] }, nodes, [], first.id)?.added?.targetHandle, 'first-frame');
  assert.throws(() => run(), /帧图片/);
  assert.deepEqual(run(start).images.map(image => image.nodeId), [first.id]);
  video.data.videoComposer!.modelOptions = { seedance: { imageMode: 'first-last' } };
  assert.ok(canConnect(end, nodes, [start]));
  assert.throws(() => run(start), /帧图片/);
  assert.deepEqual(run(end, start).images.map(image => image.nodeId), [first.id, last.id]);
  for (const mode of ['reference', 'edit', 'extend'] as const) {
    video.data.videoComposer!.modelOptions = { seedance: { mode } };
    for (const edge of [ref, clip, music]) assert.ok(canConnect(edge, nodes, []));
    assert.throws(() => run(start), /断开帧图片/);
    assert.throws(() => run(), mode === 'reference' ? /参考素材/ : /视频/);
  }
});

test('Audio connects both ways to Seedance Auto and its slots survive workflow restoration', async () => {
  const { createLibraryNode } = await import('../components/libraryCatalog.ts');
  const { migrateLegacyImageGraph } = await import('../persistence/legacyImageMigration.ts');
  const position = { x: 0, y: 0 };
  const source = createLibraryNode('audio', position), target = createLibraryNode('video', position);
  assert.ok(target.type === 'video' && target.data.videoComposer);
  const nodes = [source, target];
  const wire = { id: 'music', source: source.id, sourceHandle: 'audio', target: target.id, targetHandle: 'audio-4' };
  assert.ok(canConnect(wire, nodes, []));
  assert.equal(canConnect({ ...wire, targetHandle: 'audio-5' }, nodes, []), false);
  assert.equal(canConnect(wire, nodes, [wire]), false);
  assert.equal(connectionChoices(pending(source.id, 'source', 'audio'), nodes)[0].handleId, 'audio-0');
  assert.equal(connectionChoices(pending(target.id, 'target', 'audio-4'), nodes)[0].itemId, 'audio');
  for (const extra of [[], [text]]) assert.deepEqual(migrateLegacyImageGraph([...nodes, ...extra], [wire]).edges, [wire]);
  for (const options of [{ model: 'kling' }, { model: 'minimax' }, { modelOptions: { seedance: { imageMode: 'first-last' } } }] as const) {
    const other: AppNode = { ...target, data: { ...target.data, videoComposer: { ...target.data.videoComposer, ...options } } };
    assert.equal(canConnect(wire, [source, other], []), false);
    assert.deepEqual(connectionChoices(pending(other.id, 'target', 'audio-0'), [source, other]), []);
  }
});

test('MAGI-2 accepts expanded reference slots and restores them, while frame mode accepts only frame images and prompts', async () => {
  const { createLibraryNode } = await import('../components/libraryCatalog.ts');
  const { migrateLegacyImageGraph } = await import('../persistence/legacyImageMigration.ts');
  const position = { x: 0, y: 0 };
  const target = createLibraryNode('video', position);
  assert.ok(target.type === 'video' && target.data.videoComposer);
  const composer = { ...target.data.videoComposer, model: 'magi' as const };
  const magi = { ...target, data: { ...target.data, videoComposer: composer } };
  const sources = [createLibraryNode('image', position), createLibraryNode('video', position), createLibraryNode('audio', position)];
  const nodes = [magi, ...sources];
  const inputs = [['result', 'image-9'], ['video', 'video-4'], ['audio', 'audio-4']].map(([sourceHandle, targetHandle], index) => ({
    id: targetHandle, source: sources[index].id, sourceHandle, target: magi.id, targetHandle,
  }));
  for (const edge of inputs) assert.ok(canConnect(edge, nodes, []));
  assert.deepEqual(migrateLegacyImageGraph(nodes, inputs).edges, inputs);
  const frames = { ...magi, data: { ...magi.data, videoComposer: { ...composer, modelOptions: { magi: { imageMode: 'first-last' as const } } } } };
  for (const edge of inputs) assert.equal(canConnect(edge, [frames, ...sources], []), false);
  assert.ok(canConnect({ ...inputs[0], targetHandle: 'first-frame' }, [frames, ...sources], []));
});

test('selection creation gives every source a distinct compatible input or omits the destination', async () => {
  const { createLibraryNode } = await import('../components/libraryCatalog.ts');
  const { selectionConnectionChoices } = await import('./selectionConnections.ts');
  const make = (type: string) => createLibraryNode(type, { x: 0, y: 0 })!;
  const choices = (...nodes: AppNode[]) => selectionConnectionChoices(nodes, nodes.map(node => node.id));
  const images = Array.from({ length: 17 }, () => make('image'));
  const prompt = make('text'), video = make('video'), audio = make('audio');
  const mixed = [images[1], prompt, images[0]];
  const plans = choices(...mixed);
  assert.deepEqual(plans.map(plan => plan.itemId), ['image', 'text', 'video']);
  for (const plan of plans) {
    assert.deepEqual(plan.links.map(link => link.source), mixed.map(node => node.id));
    assert.deepEqual(plan.links.map(link => link.targetHandle), ['image-0', plan.itemId === 'text' ? 'text' : 'prompt', 'image-1']);
  }
  const [all] = choices(...mixed, video, audio);
  assert.equal(all.itemId, 'video');
  assert.deepEqual(all.links.slice(-2).map(link => link.targetHandle), ['video-0', 'audio-0']);
  assert.deepEqual(choices(prompt, make('text')).map(plan => plan.itemId), ['concat-text', 'batch']);
  assert.deepEqual(choices(...images.slice(0, 16)).map(plan => plan.itemId), ['image', 'text', 'export', 'batch']);
  assert.deepEqual(choices(...images).map(plan => plan.itemId), ['batch']);
  assert.deepEqual(choices({ ...prompt, data: { ...prompt.data, locked: true } } as AppNode, video), []);
  assert.deepEqual(selectionConnectionChoices([prompt], [prompt.id, 'removed']), []);
});
