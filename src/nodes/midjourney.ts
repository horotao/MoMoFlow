import { imagePromptGenerationAspectRatios } from '../components/image-prompt-node/imagePromptAspectRatios.ts';
import { snap } from './actionNode/shared/range.ts';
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
export const midjourneyCodeFields = [
  { key: 'personalize', label: '情绪板 / 个性化' },
  { key: 'sref', label: '风格参考' },
] as const;
export const midjourneyRanges = [
  { key: 'sw', label: '风格权重', min: 0, max: 1000, step: 10, initial: 100, rounding: 'floor' },
  { key: 'stylize', label: '风格化强度', min: 0, max: 1000, step: 10, initial: 100, rounding: 'floor' },
  { key: 'chaos', label: '混乱度', min: 0, max: 100, step: 5, initial: 0, rounding: 'floor' },
  { key: 'weird', label: '怪异度', min: 0, max: 3000, step: 1, initial: 0 },
] as const;

export function normalizeMidjourneyCodes(key: typeof midjourneyCodeFields[number]['key'], value: unknown) {
  const codes = typeof value === 'string' ? value.trim().replace(/\s+/g, ' ') : '';
  return key === 'sref' ? codes.replace(/^--sref(?: |$)/i, '') : codes;
}

export function midjourneySettings(saved: Record<string, string> = {}) {
  const [sw, stylize, chaos, weird] = midjourneyRanges.map(field => {
    const value = Number(saved[field.key] ?? field.initial);
    // Align older integer settings without masking invalid requests.
    return Number.isInteger(value) && value >= field.min && value <= field.max ? snap(value, field) : value;
  });
  return {
    version: saved.version ?? midjourneyVersions[0], sw, stylize, chaos, weird,
    personalize: normalizeMidjourneyCodes('personalize', saved.personalize),
    sref: normalizeMidjourneyCodes('sref', saved.sref),
  };
}

export function validateMidjourneyRequest(input: Record<string, unknown>) {
  const prompt = typeof input.prompt === 'string' ? input.prompt.trim() : '';
  if (!prompt) throw new Error('请输入 Midjourney 提示词。');
  const size = midjourneyRatios.find(value => value === input.size);
  const version = midjourneyVersions.find(value => value === input.version);
  if (!size || !version) throw new Error('Midjourney 版本或画面比例无效。');
  if (input.personalize !== undefined && typeof input.personalize !== 'string') throw new Error('Midjourney 个性化 code 必须是字符串。');
  const personalize = normalizeMidjourneyCodes('personalize', input.personalize);
  const references = Array.isArray(input.sref) && input.sref.every(item => typeof item === 'string') ? input.sref.join(' ') : input.sref;
  if (references !== undefined && typeof references !== 'string') throw new Error('Midjourney 风格参考须为字符串或字符串数组。');
  const sref = normalizeMidjourneyCodes('sref', references);
  const images = input.images;
  if (!Array.isArray(images) || !images.every((url): url is string => typeof url === 'string')) throw new Error('参考图片无效。');
  const [sw, stylize, chaos, weird] = midjourneyRanges.map(({ key, label, min, max, initial }) => {
    const value = key === 'sw' && input.sw === undefined ? initial : input[key];
    if (typeof value !== 'number' || !Number.isInteger(value) || value < min || value > max) throw new Error(`${label}须为 ${min}–${max} 的整数。`);
    return value;
  });
  // With no panel reference, leave any --sref / --sw in the prompt untouched.
  return { prompt, size, version, stylize, chaos, weird, images, ...(personalize && { personalize }), ...(sref && { sref, sw }) };
}
export type MidjourneyRequest = ReturnType<typeof validateMidjourneyRequest>;
