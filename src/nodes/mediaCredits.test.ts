import test from 'node:test';
import assert from 'node:assert/strict';
import { settledTaskCredits, creditLabel } from './mediaCredits.ts';
import { videoGenerationCredits } from './apimartVideo.ts';
import { imageComposerEstimate, imageEstimateLabel } from './imageComposerPricing.ts';
import { changeComposerChannel } from './imageComposerSettings.ts';
import { defaultSunburstSettings } from './sunburst.ts';
import type { SunburstNode, VideoComposer } from './types.ts';

test('only the OpenAI channel shows GPT Image 2.6 prices in USD when switching providers', () => {
  const data: SunburstNode['data'] = { ...defaultSunburstSettings, imageInputs: 16, provider: 'openai',
    size: '1024x1024', quality: 'xhigh', composer: { quantity: 1, prompt: '', ratio: '1:1' } };
  const quote = () => imageComposerEstimate(data, [''], 0)!;
  assert.deepEqual(quote(), { usd: 0.09366 });
  assert.equal(imageEstimateLabel(quote()), '≈$0.09366');
  Object.assign(data, changeComposerChannel(data, 'gpt-image-2.6'));
  assert.equal(imageEstimateLabel(quote()), '0.74928 积分');
  Object.assign(data, changeComposerChannel(data, 'gpt-image-2.6-ext'));
  assert.equal(imageEstimateLabel(quote()), '0.085 积分');
  Object.assign(data, changeComposerChannel(data, 'openai'));
  assert.equal(imageEstimateLabel(quote()), '≈$0.09366');
  data.outputFormat = 'svg';
  assert.deepEqual(quote(), { usd: null });
  assert.equal(imageEstimateLabel(quote()), undefined);
});

test('OpenAI batches include prompts and references, with APIMart branches billed separately', () => {
  const data: SunburstNode['data'] = { ...defaultSunburstSettings, provider: 'openai', imageInputs: 16,
    size: '1024x1024', quality: 'xhigh', composer: { quantity: 2, prompt: '', ratio: '1:1',
      selection: { modelIds: ['gpt-image-2-6', 'gpt-image-2-6-flare', 'nano-banana-3'], multiple: true, autoSelect: false } } };
  const estimate = imageComposerEstimate(data, ['猫', 'dog'], 1)!;
  assert.equal(imageEstimateLabel(estimate), '≈$0.847624 + 0.48 积分');
  data.composer!.selection!.modelIds = ['nano-banana-3', 'gpt-image-2-6-flare'];
  assert.equal(imageEstimateLabel(imageComposerEstimate(data, [''], 0)!), '≈$0.18732 + 0.24 积分');
});

test('Gold quotes include every image branch and batch, and charge Kling references per request', () => {
  const data: SunburstNode['data'] = { ...defaultSunburstSettings, imageInputs: 2, provider: 'apimart',
    channelModel: 'gpt-image-2.5-ext', composer: { quantity: 3, prompt: '', ratio: '1:1',
      selection: { modelIds: ['gpt-image-2-5', 'kling-v4-image'], multiple: true, autoSelect: false } } };
  assert.equal(imageEstimateLabel(imageComposerEstimate(data, ['', ''], 2)!), creditLabel(6 * (0.085 + 0.5714) + 4 * 0.0286));
  data.channelModel = 'gpt-image-2.5';
  data.composer!.selection!.modelIds = ['gpt-image-2-5'];
  assert.deepEqual(imageComposerEstimate(data, [''], 0), { credits: 3 * 439 * 240 / 1e6 });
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
  assert.equal(imageEstimateLabel(imageComposerEstimate(data, [''], 0)!), '0.12 积分');
  for (const [resolution, credits] of Object.entries({ '1K': 0.2688, '2K': 0.4032, '4K': 0.9072, '8K': 2.7216 })) {
    composer.modelSettings = { 'nano-banana-3': { channel: 'gemini-nano-banana-3', resolution } };
    assert.deepEqual(imageComposerEstimate(data, [''], 0), { credits });
  }
  composer.quantity = 2;
  composer.selection = { modelIds: ['nano-banana-3', 'nano-banana-pro'], multiple: true, autoSelect: false };
  const total = imageComposerEstimate(data, ['猫', 'dog'], 2);
  assert.equal(imageEstimateLabel(total!), creditLabel(4 * (2.7216 + (1 + 2 * 1120) * 12 / 1e6 + 0.2)));
});

test('Nano Banana 3 EXT charges per output without token surcharges', () => {
  for (const [resolution, price] of Object.entries({ '1K': 0.12, '2K': 0.14, '4K': 0.18, '8K': 0.2 })) {
    assert.deepEqual(imageComposerEstimate({ ...defaultSunburstSettings, imageInputs: 14, composer: {
      quantity: 2, prompt: '', ratio: 'auto', selection: { modelIds: ['nano-banana-3'], multiple: false, autoSelect: false },
      modelSettings: { 'nano-banana-3': { channel: 'nano-banana-3-ext', resolution } },
    } }, ['猫', 'dog'], 3), { credits: 4 * price });
  }
});
