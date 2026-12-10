import { imagePromptGenerationAspectRatios } from '../components/image-prompt-node/imagePromptAspectRatios.ts';

export const midjourneyModel = 'midjourney';
export const midjourneyVersions = ['8.2', '8.1', '7'] as const;
export const midjourneyRatios = imagePromptGenerationAspectRatios.filter(value => !['auto', '8:1', '4:1', '1:4', '1:8'].includes(value));
export const midjourneyRanges = [
  { key: 'stylize', label: '风格化强度', min: 0, max: 1000, step: 1, initial: 100 },
  { key: 'chaos', label: '混乱度', min: 0, max: 100, step: 1, initial: 0 },
  { key: 'weird', label: '怪异度', min: 0, max: 3000, step: 1, initial: 0 },
] as const;

export function midjourneySettings(saved: Record<string, string> = {}) {
  const [stylize, chaos, weird] = midjourneyRanges.map(({ key, initial }) => Number(saved[key] ?? initial));
  return { version: saved.version ?? midjourneyVersions[0], stylize, chaos, weird };
}

export function validateMidjourneyRequest(input: Record<string, unknown>) {
  const prompt = typeof input.prompt === 'string' ? input.prompt.trim() : '';
  if (!prompt) throw new Error('请输入 Midjourney 提示词。');
  const size = midjourneyRatios.find(value => value === input.size);
  const version = midjourneyVersions.find(value => value === input.version);
  if (!size || !version) throw new Error('Midjourney 版本或画面比例无效。');
  const images = input.images;
  if (!Array.isArray(images) || !images.every((url): url is string => typeof url === 'string')) throw new Error('参考图片无效。');
  const [stylize, chaos, weird] = midjourneyRanges.map(({ key, label, min, max }) => {
    const value = input[key];
    if (typeof value !== 'number' || !Number.isInteger(value) || value < min || value > max) throw new Error(`${label}须为 ${min}–${max} 的整数。`);
    return value;
  });
  return { prompt, size, version, stylize, chaos, weird, images };
}
export type MidjourneyRequest = ReturnType<typeof validateMidjourneyRequest>;
