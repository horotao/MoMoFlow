import assert from 'node:assert/strict';
import test from 'node:test';
import { modelInputSignatureVersion } from './generationRecord.ts';
import { canCopyNodeToBatch, canExtractNodeOutputs, copyNodeToBatch, extractNodeOutputs } from './nodeOutputs.ts';
import { defaultSunburstSettings } from './sunburst.ts';
import { isCanvasImageNode, type AppNode, type CanvasAudio, type CanvasImage, type CanvasText, type FileAsset } from './types.ts';

function generatedImage(id: string, prompt: string, width = 384, height = 512): FileAsset {
  return {
    id,
    name: `${id}.png`,
    url: `blob:${id}`,
    kind: 'image',
    width,
    height,
    generation: {
      version: 1,
      taskId: `task-${id}`,
      inputSignature: JSON.stringify([modelInputSignatureVersion, 'nano-banana-2', { prompt }]),
      outputSignature: id,
    },
  };
}

function makeImageNode(results: FileAsset[], overrides?: Partial<CanvasImage>): CanvasImage {
  return {
    id: 'img-1',
    type: 'sunburst',
    origin: [0.5, 0],
    position: { x: 292, y: 100 }, // top-left = (100, 100) for width 384
    measured: { width: 384, height: 544 },
    data: {
      ...defaultSunburstSettings,
      label: '白瓷杯照',
      imageInputs: 16,
      composer: { prompt: '默认提示词', quantity: 1, ratio: '3:4', mentions: [{ nodeId: 'ref-1', from: 0, to: 2 }] },
      results,
      activeResultId: results[0]?.id,
    },
    ...overrides,
  };
}

test('extractNodeOutputs expands image results into a 2-column grid beside the source without dodging neighbors', () => {
  const source = makeImageNode([
    generatedImage('a', '白瓷杯'),
    generatedImage('b', '气泡玻璃杯'),
    generatedImage('c', '琥珀色玻璃杯'),
  ]);
  // Neighbor occupying the exact right-hand area where extracted nodes should land.
  const neighbor: AppNode = {
    id: 'neighbor-1',
    type: 'batch',
    origin: [0.5, 0],
    position: { x: 724, y: 100 },
    measured: { width: 384, height: 384 },
    data: { label: 'Existing' },
  };
  let seq = 0;
  const extracted = extractNodeOutputs(source, [source, neighbor], () => `out-${++seq}`);

  assert.equal(extracted.length, 3);
  assert.equal(canExtractNodeOutputs(source), true);

  // Source top-left is (100, 100), width 384, gap 48 => startX = 532.
  // Each extracted node has width 384 (origin 0.5 => center x = left + 192), height 512 + 32 = 544, gapY = 48.
  assert.deepEqual(extracted.map(n => n.position), [
    { x: 532 + 192, y: 100 },
    { x: 532 + 384 + 48 + 192, y: 100 },
    { x: 532 + 192, y: 100 + 544 + 48 },
  ]);

  extracted.forEach((item, index) => {
    assert.equal(isCanvasImageNode(item), true);
    assert.equal(item.selected, true);
    if (!isCanvasImageNode(item)) return;
    assert.equal(item.data.label, '白瓷杯照');
    assert.equal(item.data.locked, false);
    assert.equal(item.data.results?.length, 1);
    assert.equal(item.data.results?.[0].id, ['a', 'b', 'c'][index]);
    assert.equal(item.data.activeResultId, ['a', 'b', 'c'][index]);
    assert.equal(item.data.composer?.prompt, ['白瓷杯', '气泡玻璃杯', '琥珀色玻璃杯'][index]);
    assert.equal(item.data.composer?.mentions, undefined);
  });
});

test('copyNodeToBatch creates a Batch node beside the source with all outputs and does not dodge neighbors', () => {
  const source = makeImageNode([
    generatedImage('a', '白瓷杯'),
    generatedImage('b', '气泡玻璃杯'),
    generatedImage('c', '琥珀色玻璃杯'),
  ]);
  const neighbor: AppNode = {
    id: 'neighbor-1',
    type: 'export',
    origin: [0.5, 0],
    position: { x: 724, y: 100 },
    measured: { width: 384, height: 384 },
    data: { label: '导出' },
  };
  let seq = 0;
  const batch = copyNodeToBatch(source, [source, neighbor], () => `batch-${++seq}`);

  assert.ok(batch);
  assert.equal(batch.type, 'batch');
  assert.equal(batch.selected, true);
  assert.equal(batch.data.label, '白瓷杯照 — Batch');
  // Placed directly at startX = 532 (anchored center = 532 + 192 = 724), overlapping neighbor without dodging.
  assert.deepEqual(batch.position, { x: 532 + 192, y: 100 });
  assert.equal(batch.data.uploads?.length, 3);
  assert.deepEqual(
    batch.data.uploads?.map(item => ('asset' in item ? item.asset.id : '')),
    ['a', 'b', 'c'],
  );
});

test('extract and copyToBatch handle empty nodes, text history, audio and grouped sources', () => {
  const emptyImage = makeImageNode([]);
  assert.equal(canExtractNodeOutputs(emptyImage), false);
  assert.equal(canCopyNodeToBatch(emptyImage), false);
  assert.deepEqual(extractNodeOutputs(emptyImage, [emptyImage]), []);
  assert.equal(copyNodeToBatch(emptyImage, [emptyImage]), undefined);

  const textNode: CanvasText = {
    id: 'txt-1',
    type: 'text',
    origin: [0.5, 0],
    position: { x: 192, y: 50 },
    measured: { width: 384, height: 384 },
    data: {
      label: '文案',
      text: '结果二',
      textHistory: [
        { id: 't1', text: '结果一', prompt: 'P1', model: 'gpt-6.2-sol', responseId: 'r1', createdAt: 1 },
        { id: 't2', text: '结果二', prompt: 'P2', model: 'gpt-6.2-sol', responseId: 'r2', createdAt: 2 },
      ],
      activeTextResultId: 't2',
      textComposer: {
        prompt: 'P2',
        format: 'txt',
        quantity: 2,
        selection: { modelIds: ['gpt-6.2-sol'], autoSelect: false, multiple: false },
      },
    },
  };
  const extractedTexts = extractNodeOutputs(textNode, [textNode]);
  assert.equal(extractedTexts.length, 2);
  const textBatch = copyNodeToBatch(textNode, [textNode]);
  assert.equal(textBatch?.data.label, '文案 — Batch');
  assert.deepEqual(
    textBatch?.data.uploads?.map(item => ('text' in item ? item.text : '')),
    ['结果一', '结果二'],
  );

  const audioNode: CanvasAudio = {
    id: 'aud-1',
    type: 'audio',
    origin: [0.5, 0],
    position: { x: 192, y: 50 },
    data: {
      label: '音频',
      audioHistory: [{
        id: 'a1',
        createdAt: 1,
        prompt: 'rain',
        model: 'suno-v6',
        asset: { id: 'aud-file-1', name: 'rain.mp3', url: 'blob:rain', kind: 'audio' },
      }],
    },
  };
  assert.equal(canExtractNodeOutputs(audioNode), true);
  assert.equal(canCopyNodeToBatch(audioNode), false);
});
