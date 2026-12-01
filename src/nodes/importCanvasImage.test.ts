import assert from 'node:assert/strict';
import test from 'node:test';
import { canvasImageSize } from './canvasImageGeometry.ts';
import { modelInputSignatureVersion, savedImagePrompt } from './generationRecord.ts';
import { createExtractedCanvasImage } from './importCanvasImage.ts';
import { defaultSunburstSettings } from './sunburst.ts';
import { isImportedCanvasImage, type CanvasImage, type FileAsset } from './types.ts';

function generatedSourceData(prompt: string): CanvasImage['data'] {
  return {
    ...defaultSunburstSettings,
    label: 'Generated Image',
    provider: 'apimart',
    channelModel: 'gpt-image-2.6-ext',
    imageInputs: 16,
    locked: true,
    colorTags: ['red'],
    composer: {
      prompt,
      quantity: 3,
      ratio: '3:2',
      mentions: [{ nodeId: 'ref-1', from: 0, to: 5 }],
      selection: { modelIds: ['gpt-image-2-6'], autoSelect: false, multiple: false },
    },
  };
}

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

  const node = createExtractedCanvasImage(source, { x: 200, y: 400 }, { dimensions: { width: 800, height: 1200 } });
  const expectedSize = canvasImageSize('auto', { width: 800, height: 1200 });

  assert.equal(node.data.label, 'Image');
  assert.deepEqual(node.position, { x: 200, y: 400 - expectedSize.height / 2 });
  assert.equal(node.data.results?.[0]?.width, 800);
  assert.equal(node.data.results?.[0]?.height, 1200);
});

test('createExtractedCanvasImage keeps generated node type, asset prompt, and model settings when original image has a prompt', () => {
  const source: FileAsset = {
    id: 'gen-asset-1',
    kind: 'image',
    name: 'iced-tea.png',
    url: 'blob:iced-tea',
    width: 1200,
    height: 800,
    generation: {
      version: 1,
      inputSignature: JSON.stringify([modelInputSignatureVersion, 'sunburst', { prompt: 'Iced tea in sunlit glass' }]),
      outputSignature: 'gen-asset-1',
    },
  };

  const node = createExtractedCanvasImage(source, { x: 640, y: 360 }, {
    sourceData: generatedSourceData('Different current draft prompt'),
    prompt: 'Different current draft prompt',
  });

  assert.equal(isImportedCanvasImage(node), false);
  assert.equal(node.data.imageSource, undefined);
  assert.equal(node.data.composer.prompt, 'Iced tea in sunlit glass');
  assert.equal(node.data.composer.quantity, 1);
  assert.equal(node.data.composer.mentions, undefined);
  assert.equal(node.data.provider, 'apimart');
  assert.equal(node.data.channelModel, 'gpt-image-2.6-ext');
  assert.equal(node.data.locked, undefined);
  assert.equal(node.data.colorTags, undefined);

  const extracted = node.data.results?.[0];
  assert.ok(extracted);
  assert.notEqual(extracted.id, source.id);
  assert.equal(extracted.generation?.outputSignature, extracted.id);
  assert.equal(savedImagePrompt(extracted), 'Iced tea in sunlit glass');
});

test('createExtractedCanvasImage falls back to source prompt when asset lacks a generation record and to imported node when prompt is empty', () => {
  const asset: FileAsset = {
    id: 'legacy-1',
    kind: 'image',
    name: 'cup.png',
    url: 'blob:cup',
    width: 1024,
    height: 1024,
  };

  const withFallbackPrompt = createExtractedCanvasImage(asset, { x: 300, y: 300 }, {
    sourceData: generatedSourceData('Minimal ceramic coffee cup'),
    prompt: 'Minimal ceramic coffee cup',
  });
  assert.equal(isImportedCanvasImage(withFallbackPrompt), false);
  assert.equal(withFallbackPrompt.data.composer.prompt, 'Minimal ceramic coffee cup');

  const withoutPrompt = createExtractedCanvasImage(asset, { x: 300, y: 300 }, {
    sourceData: generatedSourceData('   '),
    prompt: '   ',
  });
  assert.equal(isImportedCanvasImage(withoutPrompt), true);
});
