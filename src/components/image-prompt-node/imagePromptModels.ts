import { grokImageModel, grokImageName } from '../../nodes/grokImage.ts';
import type { ApimartChannelModel, SunburstVariant } from '../../nodes/sunburst';
import { klingImageModel, klingImageName } from '../../nodes/klingImage.ts';

export const imageRunEstimates: Readonly<Partial<Record<string, number>>> = {
  [grokImageModel]: 15,
  [klingImageModel]: 60,
};

// Listed timings are reference presentation, not live estimates.
export const imagePromptModels = [
  { id: 'gpt-image-2-5', name: 'GPT Image 2.5 Sunburst', brand: 'openai', time: '1 分钟', channel: 'APIMart', description: '精细图像创作与编辑，支持 APIMart 标准和 EXT 渠道。' },
  { id: 'gpt-image-2-5-flare', name: 'GPT Image 2.5 Flare', brand: 'openai', time: '30 秒', channel: 'APIMart', description: '快速图像生成与编辑，支持 APIMart 标准和 EXT 渠道。' },
  { id: 'nano-banana-3', name: 'Nano Banana 3', brand: 'google', time: '耗时不定', channel: 'APIMart', isNew: true, description: '支持 8K、透明背景和最多 14 张参考图。可在提示词中要求分层输出。' },
  { id: 'nano-banana-2-1', name: 'Nano Banana 2.1', brand: 'google', time: '40 秒', description: 'Google 快速图像生成与编辑模型，最高支持 4K。' },
  { id: 'nano-banana-pro', name: 'Nano Banana Pro', brand: 'google', time: '15 秒', description: 'Google 高画质图像模型，最高支持 4K。' },
  { id: 'gpt-image-2-6', name: 'GPT Image 2.6 Sunburst', brand: 'openai', time: '1 分钟', description: 'OpenAI 旗舰图像模型，擅长精细创作。' },
  { id: 'gpt-image-2-6-flare', name: 'GPT Image 2.6 Flare', brand: 'openai', time: '30 秒', description: 'OpenAI 图像生成与编辑模型，适合快速迭代。' },
  { id: 'seedream-5-5', name: 'Seedream 5.5', brand: 'bytedance', time: '25 秒', isNew: true, description: '字节跳动图像模型，支持最多 10 张参考图和透明背景。' },
  { id: 'midjourney', name: 'Midjourney', brand: 'midjourney', time: '耗时不定', channel: 'APIMart', description: '支持文生图和参考图。每次生成通常返回 4 张图片。' },
  { id: grokImageModel, name: grokImageName, brand: 'grok', time: `${imageRunEstimates[grokImageModel]} 秒`, channel: 'APIMart', description: '支持文生图和最多 5 张参考图。' },
  { id: klingImageModel, name: klingImageName, brand: 'kling', time: `${imageRunEstimates[klingImageModel]} 秒`, channel: 'APIMart', description: '可灵图像模型，支持最多 10 张参考图、8K PNG 和关联组图。' },
] as const;
export type ImagePromptModelId = typeof imagePromptModels[number]['id'];
export const defaultPinnedImageModelIds = ['gpt-image-2-6', 'gpt-image-2-6-flare'] as const satisfies readonly ImagePromptModelId[];
export const gptImageVariants: Partial<Record<ImagePromptModelId, SunburstVariant>> = {
  'gpt-image-2-5-flare': 'Flare',
  'gpt-image-2-5': 'Sunburst',
  'gpt-image-2-6': 'Sunburst',
  'gpt-image-2-6-flare': 'Flare',
};
export const gptImage25Channels = ['gpt-image-2.5', 'gpt-image-2.5-ext'] as const;
export function gptImage25Channel(model: string, channel?: ApimartChannelModel): typeof gptImage25Channels[number] | undefined {
  if (model !== 'gpt-image-2-5' && model !== 'gpt-image-2-5-flare') return undefined;
  return channel === 'gpt-image-2.5' || channel === 'gpt-image-2.6' ? 'gpt-image-2.5' : 'gpt-image-2.5-ext';
}
export const inpaintModels = imagePromptModels.filter(model => gptImageVariants[model.id]);

export interface ImagePromptModelSelection {
  modelIds: ImagePromptModelId[];
  autoSelect: boolean;
  multiple: boolean;
}
export const defaultImagePromptModelSelection: ImagePromptModelSelection = {
  modelIds: ['gpt-image-2-6'], autoSelect: false, multiple: false,
};

export function restoreImagePromptModelSelection(selection: ImagePromptModelSelection) {
  const removedModel = 'nano-banana-2';
  const savedIds: readonly (ImagePromptModelId | typeof removedModel | 'gpt-image-2-5-ext')[] = selection.modelIds;
  if (!savedIds.includes(removedModel) && !savedIds.includes('gpt-image-2-5-ext')) return selection;
  const modelIds = savedIds.map(id => id === removedModel ? 'nano-banana-2-1' : id === 'gpt-image-2-5-ext' ? 'gpt-image-2-5' : id);
  return { ...selection, modelIds: [...new Set(modelIds)] };
}
