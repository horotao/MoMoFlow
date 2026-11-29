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

test('buildRemoveBackgroundNodeData uses APIMart standard GPT Image 2.6 Sunburst with transparent PNG by default', () => {
  const data = buildRemoveBackgroundNodeData('Remove the wall and table, keep the sneaker.', {
    dimensions: { width: 1200, height: 1600 },
  });
  assert.equal(data.label, '移除背景');
  assert.equal(data.provider, 'apimart');
  assert.equal(data.channelModel, 'gpt-image-2.6');
  assert.equal(data.variant, 'Sunburst');
  assert.equal(data.background, 'transparent');
  assert.equal(data.outputFormat, 'png');
  assert.equal(data.composer.prompt, 'Remove the wall and table, keep the sneaker.');
  assert.equal(data.composer.quantity, 1);
  assert.equal(data.composer.ratio, '3:4');
  assert.equal(data.composer.followReferenceRatio, true);
  assert.deepEqual(data.composer.selection, { modelIds: ['gpt-image-2-6'], autoSelect: false, multiple: false });
  assert.equal(validateSunburstSettings(data).background, 'transparent');
});

test('buildRemoveBackgroundNodeData preserves OpenAI channel when source or preset uses OpenAI', () => {
  const fromSource = buildRemoveBackgroundNodeData('Isolate the portrait.', {
    dimensions: { width: 1600, height: 900 },
    sourceProvider: 'openai',
    preset: { provider: 'apimart', quality: 'high', resolution: '2K' },
  });
  assert.equal(fromSource.provider, 'openai');
  assert.equal(fromSource.variant, 'Sunburst');
  assert.equal(fromSource.background, 'transparent');
  assert.equal(fromSource.outputFormat, 'png');
  assert.equal(fromSource.quality, 'high');
  assert.equal(fromSource.resolution, '2K');
  assert.equal(fromSource.composer.ratio, '16:9');
  assert.equal(validateSunburstSettings(fromSource).background, 'transparent');

  const fromPreset = buildRemoveBackgroundNodeData('Isolate the product.', {
    dimensions: { width: 1024, height: 1024 },
    preset: { provider: 'openai', quality: 'medium', resolution: '1K' },
  });
  assert.equal(fromPreset.provider, 'openai');
  assert.equal(fromPreset.size, '1024x1024');
  assert.equal(validateSunburstSettings(fromPreset).background, 'transparent');
});
