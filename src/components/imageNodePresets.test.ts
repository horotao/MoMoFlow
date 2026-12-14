import test, { type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { createLibraryNode } from './libraryCatalog.ts';
import { sunburstPreset } from './imageNodePresets.ts';
import { changeComposerChannel, changeComposerSettings, composerModelId, composerSettings } from '../nodes/imageComposerSettings.ts';
import { defaultImagePromptModelSelection } from './image-prompt-node/imagePromptModels.ts';
import { prepareModel } from '../nodes/executionGraph.ts';
import { referenceRatioSettings } from '../nodes/imageReferenceRatio.ts';
import { modelTaskLabel } from '../nodes/taskQueue.ts';

function storage(t: TestContext) {
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  const values = new Map<string, string>();
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => values.set(key, value),
  } });
  t.after(() => { if (previous) Object.defineProperty(globalThis, 'localStorage', previous); else Reflect.deleteProperty(globalThis, 'localStorage'); });
  return values;
}
const image = () => createLibraryNode('image', { x: 100, y: 200 })!;

test('fresh Image uses APIMart EXT, 1:1 and a request with the same parameters', t => {
  storage(t);
  const node = image();
  assert.equal(node.data.provider, 'apimart');
  assert.equal(node.data.channelModel, 'gpt-image-2.6-ext');
  assert.equal(node.data.size, '1:1');
  assert.equal(node.data.composer!.ratio, '1:1');
  assert.equal(node.data.outputFormat, 'png');
  node.data.composer!.prompt = 'A green leaf';
  const request = prepareModel({ nodes: [node], edges: [] }, node.id)[0];
  assert.equal(request.model, 'gpt-image-2.6-ext');
  assert.equal(request.imageRequest!.size, '1:1');
});

test('new Image immediately inherits the last generation options without copying canvas content', t => {
  const values = storage(t);
  const source = image();
  Object.assign(source.data, changeComposerChannel(source.data, 'gpt-image-2.6'));
  Object.assign(source.data, changeComposerSettings(source.data, { ratio: '16:9', quantity: 3, prompt: 'Private prompt' }, {
    resolution: '2K', quality: 'high', outputFormat: 'jpeg',
  }));
  Object.assign(source.data, { locked: true, label: 'Private label', results: [{ id: 'secret', name: 'Private result', kind: 'image', url: 'blob:private' }] });
  sunburstPreset.remember(source.data);
  const node = image();
  for (const key of ['provider', 'channelModel', 'size', 'resolution', 'quality', 'outputFormat'] as const) assert.equal(node.data[key], source.data[key]);
  assert.equal(node.data.channelModel, 'gpt-image-2.6');
  assert.equal(node.data.composer!.ratio, '16:9');
  assert.equal(node.data.composer!.quantity, 3);
  assert.equal(node.data.composer!.prompt, '');
  assert.equal(node.data.results, undefined);
  assert.equal(node.data.locked, undefined);
  assert.equal(node.data.label, undefined);
  assert.equal(node.data.imageInputs, 16);
  const saved = [...values.values()][0];
  for (const secret of ['Private prompt', 'Private label', 'blob:private']) assert.ok(!saved.includes(secret));
  node.data.composer!.ratio = '1:1';
  assert.equal(image().data.composer!.ratio, '16:9');
});

test('OpenAI channel and transparent background survive creating another node', t => {
  storage(t);
  const source = image();
  Object.assign(source.data, changeComposerChannel(source.data, 'openai'));
  Object.assign(source.data, changeComposerSettings(source.data, { ratio: '9:21' }, {
    resolution: '4K', quality: 'max', background: 'transparent', outputFormat: 'png',
  }));
  sunburstPreset.remember(source.data);
  const node = image();
  assert.equal(node.data.provider, 'openai');
  assert.equal(node.data.channelModel, 'gpt-image-2.6-ext');
  assert.equal(node.data.resolution, '4K');
  assert.equal(node.data.background, 'transparent');
  assert.equal(node.data.quality, 'max');
  assert.equal(node.data.size, '1632x3808');
  assert.equal(node.data.composer!.ratio, '9:21');
});

test('Flare shares GPT Image options and runs with its own model after preset restoration', t => {
  storage(t);
  const source = image();
  Object.assign(source.data, changeComposerChannel(source.data, 'openai'));
  Object.assign(source.data, changeComposerSettings(source.data, {
    selection: { ...defaultImagePromptModelSelection, modelIds: ['gpt-image-2-6-flare'] },
  }));
  Object.assign(source.data, changeComposerSettings(source.data, { ratio: '16:9' }, {
    resolution: '2K', quality: 'high', background: 'transparent', outputFormat: 'png',
  }));
  sunburstPreset.remember(source.data);

  const restored = image();
  restored.data.composer!.prompt = 'A green leaf';
  assert.equal(composerModelId(restored.data), 'gpt-image-2-6-flare');
  const run = () => prepareModel({ nodes: [restored], edges: [] }, restored.id)[0];
  const flareTask = run();
  assert.equal(flareTask.model, 'gpt-image-2.6-flare');
  assert.match(modelTaskLabel(flareTask), /Flare/);
  assert.equal(flareTask.imageRequest!.size, '2048x1152');
  assert.equal(flareTask.imageRequest!.quality, 'high');
  assert.equal(flareTask.imageRequest!.background, 'transparent');
  assert.equal(flareTask.imageRequest!.outputFormat, 'png');

  Object.assign(restored.data, changeComposerSettings(restored.data, { selection: defaultImagePromptModelSelection }));
  const sunburstTask = run();
  assert.equal(sunburstTask.model, 'gpt-image-2.6-sunburst');
  assert.deepEqual(sunburstTask.imageRequest, { ...flareTask.imageRequest, variant: 'Sunburst' });

  restored.data.variant = 'Flare'; // Projects from before Flare had its own menu entry.
  assert.equal(composerModelId(restored.data), 'gpt-image-2-6-flare');
  assert.deepEqual(run().imageRequest, flareTask.imageRequest);
});

test('advanced edits on reference-following nodes preserve the last manually chosen default ratio', t => {
  storage(t);
  const source = image();
  source.data.composer!.followReferenceRatio = true;
  Object.assign(source.data, referenceRatioSettings(source.data, { width: 1600, height: 900 }));
  Object.assign(source.data, changeComposerSettings(source.data, {}, { resolution: '2K', quality: 'high' }));
  sunburstPreset.remember(source.data);
  assert.equal(source.data.composer!.ratio, '16:9');
  const next = image();
  assert.equal(next.data.composer!.ratio, '1:1');
  assert.equal(next.data.size, '1:1');
  assert.equal(next.data.resolution, '2K');
  assert.equal(next.data.quality, 'high');
  Object.assign(source.data, changeComposerSettings(source.data, { ratio: '4:3' }));
  sunburstPreset.remember(source.data);
  assert.equal(image().data.composer!.ratio, '4:3');
});

test('model choice and model-specific options are retained across subsequent edits', t => {
  storage(t);
  const source = image();
  Object.assign(source.data, changeComposerSettings(source.data, { ratio: '2:1', selection: {
    modelIds: ['seedream-5-5'], multiple: false, autoSelect: false,
  } }, { resolution: '2K', background: 'transparent', outputFormat: 'png' }));
  sunburstPreset.remember(source.data);
  const node = image();
  assert.deepEqual(node.data.composer!.selection!.modelIds, ['seedream-5-5']);
  node.data.composer!.prompt = 'A tree';
  const request = prepareModel({ nodes: [node], edges: [] }, node.id)[0].seedreamRequest!;
  assert.equal(request.size, '2:1');
  assert.equal(request.resolution, '2K');
  assert.equal(request.background, 'transparent');
  Object.assign(node.data, changeComposerSettings(node.data, { selection: { modelIds: ['gpt-image-2-6'], multiple: false, autoSelect: false } }));
  sunburstPreset.remember(node.data);
  assert.equal(image().data.composer!.ratio, 'auto');
  assert.equal(image().data.composer!.modelSettings!['seedream-5-5'].background, 'transparent');
});

test('recovering a removed Nano Banana 2 model preserves its generation options under 2.1', t => {
  const values = storage(t);
  const old = image();
  const saved = { ...old.data, composer: {
    ...old.data.composer, ratio: '21:9',
    selection: { modelIds: ['nano-banana-2'], multiple: false, autoSelect: false },
    modelSettings: { 'nano-banana-2': { resolution: '2K', outputFormat: 'jpeg' } },
  } };
  const existing = JSON.parse(JSON.stringify(saved)) as typeof old.data;
  assert.equal(composerModelId(existing), 'nano-banana-2-1');
  assert.equal(composerSettings(existing).resolution, '2K');
  Object.assign(existing, changeComposerSettings(existing, {}, { outputFormat: 'png' }));
  assert.equal(composerSettings(existing).resolution, '2K');

  values.set('momoflow-sunburst-preset-v1', JSON.stringify(saved));
  const restored = image();
  assert.equal(composerModelId(restored.data), 'nano-banana-2-1');
  assert.equal(restored.data.composer?.ratio, '21:9');
  assert.equal(composerSettings(restored.data).resolution, '2K');
  assert.equal(composerSettings(restored.data).outputFormat, 'jpeg');
});

test('legacy presets recover ratio, and corrupt or inaccessible storage uses factory defaults', t => {
  const values = storage(t);
  const old = { ...image().data, composer: undefined, provider: 'openai', size: '2048x1152', resolution: undefined };
  values.set('momoflow-sunburst-preset-v1', JSON.stringify(old));
  assert.equal(image().data.composer!.ratio, '16:9');
  assert.equal(image().data.resolution, '2K');
  values.set('momoflow-sunburst-preset-v1', '{invalid');
  assert.equal(image().data.composer!.ratio, '1:1');
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, get() { throw new Error('denied'); } });
  assert.equal(image().data.provider, 'apimart');
  assert.doesNotThrow(() => sunburstPreset.remember(image().data));
});

test('Midjourney restores version, ratio and integer controls without carrying over prompts', t => {
  storage(t);
  const node = image();
  const selection = { modelIds: ['midjourney' as const], autoSelect: false, multiple: false };
  Object.assign(node.data, changeComposerSettings(node.data, { selection, prompt: 'paint', ratio: 'auto' }));
  const request = (item: typeof node) => prepareModel({ nodes: [item], edges: [] }, item.id)[0].midjourneyRequest;
  assert.deepEqual(request(node), { prompt: 'paint', images: [], size: '1:1', version: '8.2', stylize: 100, chaos: 0, weird: 0 });
  for (const version of ['8.1', '7']) {
    Object.assign(node.data, changeComposerSettings(node.data, { ratio: '3:4' }, { version, stylize: '700', chaos: '20', weird: '1500' }));
    sunburstPreset.remember(node.data);
    const next = image();
    assert.equal(next.data.composer!.prompt, '');
    next.data.composer!.prompt = 'new';
    assert.deepEqual(request(next), { prompt: 'new', images: [], size: '3:4', version, stylize: 700, chaos: 20, weird: 1500 });
  }
});

test('Midjourney rounds legacy controls down to the slider steps in requests and presets', t => {
  storage(t);
  const node = image();
  const selection = { modelIds: ['midjourney' as const], autoSelect: false, multiple: false };
  Object.assign(node.data, changeComposerSettings(node.data, { selection, prompt: 'paint' },
    { sref: '3893674858', sw: '107', stylize: '439', chaos: '13', weird: '147' }));
  assert.deepEqual(prepareModel({ nodes: [node], edges: [] }, node.id)[0].midjourneyRequest, {
    prompt: 'paint', images: [], size: '1:1', version: '8.2', sref: '3893674858', sw: 100, stylize: 430, chaos: 10, weird: 147,
  });
  sunburstPreset.remember(node.data);
  assert.deepEqual(image().data.composer?.modelSettings?.midjourney, {
    sref: '3893674858', sw: '100', stylize: '430', chaos: '10', weird: '147',
  });
});

test('Midjourney personalization follows the model preset and can be cleared', t => {
  storage(t);
  const node = image();
  const selection = { modelIds: ['midjourney' as const], autoSelect: false, multiple: false };
  const prepare = (item: typeof node) => prepareModel({ nodes: [item], edges: [] }, item.id)[0];
  Object.assign(node.data, changeComposerSettings(node.data, { selection, prompt: 'paint' }, { personalize: '  m123    AbC09 ' }));
  assert.equal(prepare(node).midjourneyRequest?.personalize, 'm123 AbC09');
  Object.assign(node.data, changeComposerSettings(node.data, { selection: defaultImagePromptModelSelection }));
  assert.equal('personalize' in prepare(node).imageRequest!, false);
  sunburstPreset.remember(node.data);

  const next = image();
  Object.assign(next.data, changeComposerSettings(next.data, { selection, prompt: 'new' }));
  assert.equal(next.data.composer?.modelSettings?.midjourney.personalize, 'm123 AbC09');
  assert.equal(prepare(next).midjourneyRequest?.personalize, 'm123 AbC09');
  Object.assign(next.data, changeComposerSettings(next.data, {}, { personalize: '' }));
  sunburstPreset.remember(next.data);
  assert.equal('personalize' in prepare(next).midjourneyRequest!, false);
  assert.equal(image().data.composer?.modelSettings?.midjourney.personalize, undefined);
});

test('Midjourney style references keep their weight separate from stylize and personalization', t => {
  storage(t);
  const node = image();
  const selection = { modelIds: ['midjourney' as const], autoSelect: false, multiple: false };
  const prepare = (item: typeof node) => prepareModel({ nodes: [item], edges: [] }, item.id)[0];
  Object.assign(node.data, changeComposerSettings(node.data, { selection, prompt: 'paint' },
    { sref: '  --sref 3893674858   0123 ', personalize: 'm123', stylize: '750' }));
  assert.deepEqual(prepare(node).midjourneyRequest, {
    prompt: 'paint', images: [], size: '1:1', version: '8.2', stylize: 750, chaos: 0, weird: 0,
    sref: '3893674858 0123', sw: 100, personalize: 'm123',
  });
  Object.assign(node.data, changeComposerSettings(node.data, {}, { sw: '0' }));
  Object.assign(node.data, changeComposerSettings(node.data, { selection: defaultImagePromptModelSelection }));
  const other = prepare(node).imageRequest!;
  assert.equal('sref' in other || 'sw' in other, false);
  sunburstPreset.remember(node.data);

  const next = image();
  Object.assign(next.data, changeComposerSettings(next.data, { selection, prompt: 'new' }));
  const restored = prepare(next).midjourneyRequest!;
  assert.equal(restored.sref, '3893674858 0123');
  assert.equal(restored.sw, 0);
  assert.equal(restored.stylize, 750);
  assert.equal(restored.personalize, 'm123');
  const prompt = 'new --sref 123 --sw 400';
  Object.assign(next.data, changeComposerSettings(next.data, { prompt }, { sref: '' }));
  const cleared = prepare(next).midjourneyRequest!;
  assert.equal('sref' in cleared || 'sw' in cleared, false);
  assert.equal(cleared.prompt, prompt);
  assert.equal(cleared.personalize, 'm123');
  sunburstPreset.remember(next.data);
  assert.equal(image().data.composer?.modelSettings?.midjourney.sref, undefined);
});
