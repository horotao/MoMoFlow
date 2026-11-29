import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildImageRemoveBackgroundRequest,
  buildRemoveBackgroundNodeData,
  cleanRemoveBackgroundPrompt,
  IMAGE_REMOVE_BACKGROUND_MODEL,
  IMAGE_REMOVE_BACKGROUND_SYSTEM_PROMPT,
} from './imageRemoveBackground.ts';
import { validateSunburstSettings } from './sunburst.ts';

test('buildImageRemoveBackgroundRequest targets DeepSeek V4.1 Flash with system prompt and image', () => {
  const request = buildImageRemoveBackgroundRequest('blob:https://example.com/photo');
  assert.equal(request.model, IMAGE_REMOVE_BACKGROUND_MODEL);
  assert.equal(request.systemPrompt, IMAGE_REMOVE_BACKGROUND_SYSTEM_PROMPT);
  assert.deepEqual(request.images, ['blob:https://example.com/photo']);
  assert.equal(request.reasoningEffort, 'low');
  assert.equal(request.webSearch, false);
  assert.ok(request.prompt.trim().length > 0);
  assert.throws(() => buildImageRemoveBackgroundRequest('   '));
});

test('cleanRemoveBackgroundPrompt strips accidental quotes and code fences', () => {
  assert.equal(cleanRemoveBackgroundPrompt('  "Remove the studio backdrop."  '), 'Remove the studio backdrop.');
  assert.equal(cleanRemoveBackgroundPrompt('```text\nIsolate the ceramic mug.\n```'), 'Isolate the ceramic mug.');
  assert.equal(cleanRemoveBackgroundPrompt('Keep "Brand" text intact.'), 'Keep "Brand" text intact.');
  assert.equal(cleanRemoveBackgroundPrompt('   '), '');
});

test('buildRemoveBackgroundNodeData uses APIMart EXT GPT Image 2.6 Sunburst with PNG by default', () => {
  const data = buildRemoveBackgroundNodeData('Remove the wall and table, keep the sneaker.', {
    dimensions: { width: 1200, height: 1600 },
  });
  assert.equal(data.label, '移除背景');
  assert.equal(data.provider, 'apimart');
  assert.equal(data.channelModel, 'gpt-image-2.6-ext');
  assert.equal(data.variant, 'Sunburst');
  assert.equal(data.outputFormat, 'png');
  assert.equal(data.composer.prompt, 'Remove the wall and table, keep the sneaker.');
  assert.equal(data.composer.quantity, 1);
  assert.equal(data.composer.ratio, '3:4');
  assert.equal(data.composer.followReferenceRatio, true);
  assert.deepEqual(data.composer.selection, { modelIds: ['gpt-image-2-6'], autoSelect: false, multiple: false });
  assert.equal(validateSunburstSettings(data).size, '3:4');
});

test('background removal keeps preset quality and resolution and selects an EXT-supported reference ratio', () => {
  const data = buildRemoveBackgroundNodeData('Isolate the product on a transparent background.', {
    dimensions: { width: 3000, height: 1000 },
    preset: { quality: 'high', resolution: '2K' },
  });
  assert.equal(data.quality, 'high');
  assert.equal(data.resolution, '2K');
  assert.equal(data.composer.ratio, '21:9');
  assert.equal(validateSunburstSettings(data).size, '21:9');
});
