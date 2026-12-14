import { imagePromptGenerationAspectRatios } from '../components/image-prompt-node/imagePromptAspectRatios.ts';
import type { FileAsset } from './types';

export const midjourneyModel = 'midjourney';
export const midjourneyVariationLabels = { low: '弱变体', high: '强变体' } as const;
export const midjourneyVariationEvent = 'midjourney-variation';
export type MidjourneyVariationChoice = { sourceNodeId: string; sourceId: string; strength: keyof typeof midjourneyVariationLabels };
export type MidjourneySource = { taskId: string; index: number };
export type MidjourneyAction = MidjourneySource & { action: 'upscale' | 'low-variation' | 'high-variation' };
export type MidjourneyVariation = MidjourneySource & MidjourneyVariationChoice & {
  width?: number;
  height?: number;
  prompt?: string;
};

export function isMidjourneySource(source: { taskId?: unknown; index?: unknown }) {
  return typeof source.taskId === 'string' && /^[a-zA-Z0-9_-]{1,200}$/.test(source.taskId)
    && typeof source.index === 'number' && Number.isInteger(source.index) && source.index >= 1 && source.index <= 4;
}

// The provider can only vary the original pixels, not a locally edited copy.
export function midjourneySource(asset?: FileAsset) {
  if (asset?.kind !== 'image' || asset.crop || asset.generation?.outputSignature !== asset.id) return;
  if (asset.midjourney && isMidjourneySource(asset.midjourney)) return asset.midjourney;
}

export const midjourneyVersions = ['8.2', '8.1', '7'] as const;
export const midjourneyRatios = imagePromptGenerationAspectRatios.filter(value => !['auto', '8:1', '4:1', '1:4', '1:8'].includes(value));
export const midjourneyRanges = [
  { key: 'stylize', label: '风格化强度', min: 0, max: 1000, step: 1, initial: 100 },
  { key: 'chaos', label: '混乱度', min: 0, max: 100, step: 1, initial: 0 },
  { key: 'weird', label: '怪异度', min: 0, max: 3000, step: 1, initial: 0 },
] as const;

export function normalizeMidjourneyPersonalize(value: unknown) {
  return typeof value === 'string' ? value.trim().replace(/\s+/g, ' ') : '';
}

export function midjourneySettings(saved: Record<string, string> = {}) {
  const [stylize, chaos, weird] = midjourneyRanges.map(({ key, initial }) => Number(saved[key] ?? initial));
  return { version: saved.version ?? midjourneyVersions[0], stylize, chaos, weird, personalize: normalizeMidjourneyPersonalize(saved.personalize) };
}

export function validateMidjourneyRequest(input: Record<string, unknown>) {
  const prompt = typeof input.prompt === 'string' ? input.prompt.trim() : '';
  if (!prompt) throw new Error('请输入 Midjourney 提示词。');
  const size = midjourneyRatios.find(value => value === input.size);
  const version = midjourneyVersions.find(value => value === input.version);
  if (!size || !version) throw new Error('Midjourney 版本或画面比例无效。');
  if (input.personalize !== undefined && typeof input.personalize !== 'string') throw new Error('Midjourney 个性化 code 必须是字符串。');
  const personalize = normalizeMidjourneyPersonalize(input.personalize);
  const images = input.images;
  if (!Array.isArray(images) || !images.every((url): url is string => typeof url === 'string')) throw new Error('参考图片无效。');
  const [stylize, chaos, weird] = midjourneyRanges.map(({ key, label, min, max }) => {
    const value = input[key];
    if (typeof value !== 'number' || !Number.isInteger(value) || value < min || value > max) throw new Error(`${label}须为 ${min}–${max} 的整数。`);
    return value;
  });
  return { prompt, size, version, stylize, chaos, weird, images, ...(personalize && { personalize }) };
}
export type MidjourneyRequest = ReturnType<typeof validateMidjourneyRequest>;
