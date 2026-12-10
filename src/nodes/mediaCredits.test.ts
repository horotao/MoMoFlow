import test from 'node:test';
import assert from 'node:assert/strict';
import { settledTaskCredits, creditLabel } from './mediaCredits.ts';
import { videoGenerationCredits } from './apimartVideo.ts';
import { imageComposerCredits } from './imageComposerPricing.ts';
import { defaultSunburstSettings } from './sunburst.ts';
import type { SunburstNode, VideoComposer } from './types.ts';

test('Gold quotes include every image branch and batch, and charge Kling references per request', () => {
  const data: SunburstNode['data'] = { ...defaultSunburstSettings, imageInputs: 2, provider: 'apimart',
    channelModel: 'gpt-image-2.5-ext', composer: { quantity: 3, prompt: '', ratio: '1:1',
      selection: { modelIds: ['gpt-image-2-5', 'kling-v4-image'], multiple: true, autoSelect: false } } };
  assert.equal(creditLabel(imageComposerCredits(data, ['', ''], 2)!), creditLabel(6 * (0.085 + 0.5714) + 4 * 0.0286));
  data.channelModel = 'gpt-image-2.5';
  data.composer!.selection!.modelIds = ['gpt-image-2-5'];
  assert.equal(imageComposerCredits(data, [''], 0), 3 * 439 * 240 / 1e6);
});

test('video estimates use model-specific reference seconds, free image allowance and auto precharge', () => {
  const config: VideoComposer = { model: 'kling', ratio: '16:9', seconds: 3, prompt: '' };
  assert.equal(videoGenerationCredits(config, 0, [1.5, 1.54]), 7 * 0.5714);
  assert.equal(videoGenerationCredits({ ...config, model: 'minimax', seconds: 5 }, 7, [2]), 7 * 0.9144 + 2 * 0.2288);
  assert.equal(videoGenerationCredits({ ...config, model: 'seedance', seconds: -1 }, 1, [2]), 32 * 0.864);
  assert.equal(videoGenerationCredits(config, 0, [undefined]), undefined);
  assert.equal(videoGenerationCredits({ ...config, model: 'magi', seconds: 5 }, 2, [undefined]), 4);
});

test('settlement preserves a zero charge, prefers reported credits and ignores holds', () => {
  assert.deepEqual(settledTaskCredits({ credits_cost: 0, cost: 1 }), { taskCredits: 0 });
  assert.deepEqual(settledTaskCredits({ cost: 0.4 }), { taskCredits: 4 });
  assert.deepEqual(settledTaskCredits({ billing_status: 'held', credits_cost: 4 }), {});
  assert.deepEqual(settledTaskCredits({}), {});
});

test('Nano Banana 3 Gold estimates cover all tiers, inputs, batches and other selected models', () => {
  const data: SunburstNode['data'] = { ...defaultSunburstSettings, imageInputs: 14,
    composer: { quantity: 1, prompt: '', ratio: 'auto',
      selection: { modelIds: ['nano-banana-3'], multiple: false, autoSelect: false } } };
  const composer = data.composer!;
  assert.equal(creditLabel(imageComposerCredits(data, [''], 0)!), '0.12 积分');
  for (const [resolution, credits] of Object.entries({ '1K': 0.2688, '2K': 0.4032, '4K': 0.9072, '8K': 2.7216 })) {
    composer.modelSettings = { 'nano-banana-3': { channel: 'gemini-nano-banana-3', resolution } };
    assert.equal(imageComposerCredits(data, [''], 0), credits);
  }
  composer.quantity = 2;
  composer.selection = { modelIds: ['nano-banana-3', 'nano-banana-pro'], multiple: true, autoSelect: false };
  const total = imageComposerCredits(data, ['猫', 'dog'], 2);
  assert.equal(creditLabel(total!), creditLabel(4 * (2.7216 + (1 + 2 * 1120) * 12 / 1e6 + 0.2)));
});

test('Nano Banana 3 EXT charges per output without token surcharges', () => {
  for (const [resolution, price] of Object.entries({ '1K': 0.12, '2K': 0.14, '4K': 0.18, '8K': 0.2 })) {
    assert.equal(imageComposerCredits({ ...defaultSunburstSettings, imageInputs: 14, composer: {
      quantity: 2, prompt: '', ratio: 'auto', selection: { modelIds: ['nano-banana-3'], multiple: false, autoSelect: false },
      modelSettings: { 'nano-banana-3': { channel: 'nano-banana-3-ext', resolution } },
    } }, ['猫', 'dog'], 3), 4 * price);
  }
});
