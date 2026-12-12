import { changeComposerSettings, composerChannel, composerModelId, composerModelSelection, composerSettings } from './imageComposerSettings.ts';
import { gptImageVariants } from '../components/image-prompt-node/imagePromptModels.ts';
import { estimateApimartImageCredits, estimateImageCost, estimatedPromptTokens } from './imagePricing.ts';
import { creditLabel } from './mediaCredits.ts';
import { textCostLabel as usdLabel } from './textPricing.ts';
import { extImageOutputCredits, isApimartExt, sunburstResolutions } from './sunburst.ts';
import { nanoBanana3ExtModel } from './nanoBanana.ts';
import { klingImageOutputCredits, klingImageResolutions } from './klingImage.ts';
import { seedreamOutputCredits, seedreamReferenceCredits, seedreamResolutions } from './seedream.ts';
import type { SunburstNode } from './types.ts';

type ImageData = SunburstNode['data'];

// An absent unit is unused. A null amount means the channel bills by actual usage.
export type ImageEstimate = { usd?: number | null; credits?: number | null };

export function sumImageEstimates(estimates: ImageEstimate[]) {
  const total: ImageEstimate = {};
  for (const estimate of estimates) {
    for (const unit of ['usd', 'credits'] as const) {
      const amount = estimate[unit];
      if (amount === undefined || total[unit] === null) continue;
      total[unit] = amount === null ? null : (total[unit] ?? 0) + amount;
    }
  }
  return total;
}

export function imageEstimateLabel({ usd, credits }: ImageEstimate, count = 1) {
  if (usd === null || credits === null) return;
  const parts = [];
  if (usd !== undefined) parts.push(usdLabel(usd * count, true));
  if (credits !== undefined) parts.push(creditLabel(credits * count));
  return parts.join(' + ');
}

function modelCost(data: ImageData, prompts: string[], references: number) {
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
    const cost = channel === 'openai' ? estimateImageCost(data, prompt, references, quantity)
      : estimateApimartImageCredits({ ...data, channelModel: channel }, prompt, references, quantity);
    if (cost === undefined) return;
    total += cost;
  }
  return total;
}

export function imageComposerEstimate(data: ImageData, prompts: string[], references: number) {
  const selection = composerModelSelection(data);
  if (!data.composer || selection.autoSelect || !selection.modelIds.length) return;
  const estimates: ImageEstimate[] = [];
  for (const model of new Set(selection.modelIds)) {
    const branch = model === composerModelId(data) ? data : { ...data, ...changeComposerSettings(data, {
      selection: { modelIds: [model], autoSelect: false, multiple: false },
    }) };
    const amount = modelCost(branch, prompts, references) ?? null;
    estimates.push(gptImageVariants[model] && composerChannel(branch) === 'openai' ? { usd: amount } : { credits: amount });
  }
  return sumImageEstimates(estimates);
}
