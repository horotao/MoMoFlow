import { changeComposerSettings, composerChannel, composerModelId, composerModelSelection, composerSettings } from './imageComposerSettings.ts';
import { estimateApimartImageCredits, estimateImageCost, estimatedPromptTokens } from './imagePricing.ts';
import { extImageOutputCredits, isApimartExt, sunburstResolutions } from './sunburst.ts';
import { nanoBanana3ExtModel } from './nanoBanana.ts';
import { klingImageOutputCredits, klingImageResolutions } from './klingImage.ts';
import { seedreamOutputCredits, seedreamReferenceCredits, seedreamResolutions } from './seedream.ts';
import type { SunburstNode } from './types.ts';

type ImageData = SunburstNode['data'];

function modelCredits(data: ImageData, prompts: string[], references: number) {
  const model = composerModelId(data);
  const { resolution, channel: nanoChannel } = composerSettings(data);
  const quantity = data.composer!.quantity;
  const outputs = prompts.length * quantity;
  switch (model) {
    case 'seedream-5-5': {
      const tier = seedreamResolutions.find(value => value === resolution);
      return tier && outputs * (seedreamOutputCredits[tier] + references * seedreamReferenceCredits);
    }
    case 'kling-v4-image': {
      const tier = klingImageResolutions.find(value => value === resolution);
      return tier && outputs * klingImageOutputCredits[tier] + prompts.length * references * 0.0286;
    }
    case 'midjourney': return outputs * 0.4504; // Per imagine request, including its image grid.
    case 'grok-imagine-2.0-ext': return outputs * 0.15;
    case 'nano-banana-pro': return outputs * (resolution === '4K' ? 0.3 : 0.2);
    case 'nano-banana-3':
    case 'nano-banana-2-1': {
      // APIMart Gold, https://apimart.ai/zh/model/nano-banana-3 (2026-12-09).
      // Estimate one output per run. Thinking and extra layers vary by response.
      if (model === 'nano-banana-3' && nanoChannel === nanoBanana3ExtModel) {
        const price = { '1K': 0.12, '2K': 0.14, '4K': 0.18, '8K': 0.2 }[resolution];
        return price && outputs * price;
      }
      const referenceTokens = model === 'nano-banana-3' ? 1120 : 1536;
      const tokens = resolution === '8K' && model === 'nano-banana-3' ? 11340
        : { '1K': 1120, '2K': 1680, '4K': 3780 }[resolution];
      if (!tokens) return;
      return quantity * prompts.reduce((sum, prompt) => sum +
        (tokens * 240 + (estimatedPromptTokens(prompt) + references * referenceTokens) * 12) / 1e6, 0);
    }
  }
  const channel = composerChannel(data);
  if (isApimartExt(channel)) {
    const tier = sunburstResolutions.find(value => value === resolution);
    return tier && outputs * extImageOutputCredits[tier];
  }
  let total = 0;
  for (const prompt of prompts) {
    // Pixel-sized direct requests use the output calculator at the equivalent Gold token rates.
    const credits = channel === 'openai' ? estimateImageCost(data, prompt, references, quantity)
      : estimateApimartImageCredits({ ...data, channelModel: channel }, prompt, references, quantity);
    if (credits === undefined) return;
    total += channel === 'openai' ? credits * 8 : credits;
  }
  return total;
}

export function imageComposerCredits(data: ImageData, prompts: string[], references: number) {
  const selection = composerModelSelection(data);
  if (!data.composer || selection.autoSelect || !selection.modelIds.length) return;
  let total = 0;
  for (const model of new Set(selection.modelIds)) {
    const branch = model === composerModelId(data) ? data : { ...data, ...changeComposerSettings(data, {
      selection: { modelIds: [model], autoSelect: false, multiple: false },
    }) };
    const credits = modelCredits(branch, prompts, references);
    if (credits === undefined) return;
    total += credits;
  }
  return total;
}
