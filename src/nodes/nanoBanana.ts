export const nanoBananaModel = 'gemini-nano-banana-2.1';
export const nanoBananaProModel = 'gemini-3-pro-image-preview';
export const nanoBanana3Model = 'gemini-nano-banana-3';
export const nanoBanana3ExtModel = 'nano-banana-3-ext';
// APIMart Gold per output. EXT publishes a single price table by resolution.
export const nanoBanana3ExtCredits: Readonly<Record<string, number>> = { '1K': 0.12, '2K': 0.14, '4K': 0.18, '8K': 0.2 };
export const isNanoBanana3 = (model: unknown) => model === nanoBanana3Model || model === nanoBanana3ExtModel;
export const nanoBanana3Choices = {
  channel: [nanoBanana3Model, nanoBanana3ExtModel],
  resolution: ['1K', '2K', '4K', '8K'],
  thinkingLevel: ['minimal', 'medium', 'high'],
  background: ['auto', 'transparent', 'opaque'],
} as const;
export type NanoBananaModel = typeof nanoBanana3Choices.channel[number] | typeof nanoBananaModel | typeof nanoBananaProModel;
export const nanoBananaName = 'Nano Banana';
// Keep the existing application limits for reference images.
export const nanoBananaMaxImages = 14;
export const nanoBananaAspectRatios = ['auto', '1:1', '2:3', '3:2', '3:4', '4:3', '4:5', '5:4', '1:4', '4:1', '1:8', '8:1', '9:16', '16:9', '21:9'] as const;
export const nanoBananaProAspectRatios = ['auto', '1:1', '2:3', '3:2', '3:4', '4:3', '4:5', '5:4', '9:16', '16:9', '21:9'] as const;
export const nanoBananaImageSizes = ['1K', '2K', '4K'] as const;
export const nanoBananaInputFormats = ['image/png', 'image/jpeg', 'image/webp'];
export const nanoBananaImageLimitMiB = (model: NanoBananaModel) => model === nanoBanana3ExtModel ? 10 : 20;
export const nanoBananaMaxInputBytes = 46 * 1024 * 1024;
export const nanoBananaFormats = ['png', 'jpeg'] as const;
export type NanoBananaSettings = {
  aspectRatio: typeof nanoBananaAspectRatios[number];
  imageSize: typeof nanoBanana3Choices.resolution[number];
  thinkingLevel?: typeof nanoBanana3Choices.thinkingLevel[number];
  background?: typeof nanoBanana3Choices.background[number];
  outputFormat: typeof nanoBananaFormats[number];
};
export type NanoBananaRequest = NanoBananaSettings & { elementEdits?: import('./elementEditImages').ElementBoxEdit[]; model?: NanoBananaModel; prompt: string; images: string[] };
export const defaultNanoBananaSettings: NanoBananaSettings = { aspectRatio: 'auto', imageSize: '1K', outputFormat: 'png' };
export const nanoBananaFieldLabels: Record<keyof NanoBananaSettings, string> = { thinkingLevel: 'Thinking Level', background: 'Background', aspectRatio: 'Aspect Ratio', imageSize: 'Resolution', outputFormat: 'Output Format' };
export const nanoBananaChoices = { aspectRatio: nanoBananaAspectRatios, imageSize: nanoBananaImageSizes, outputFormat: nanoBananaFormats };

export function validateNanoBananaModel(value: unknown = nanoBananaModel): NanoBananaModel {
  if (value === nanoBanana3ExtModel || value === nanoBanana3Model || value === nanoBananaModel || value === nanoBananaProModel) return value;
  throw new Error('不支持的 Nano Banana 模型。');
}

export function validateNanoBananaSettings(value: unknown, model: NanoBananaModel = nanoBananaModel): NanoBananaSettings {
  if (!value || typeof value !== 'object') throw new Error('图片参数格式错误。');
  const input = value as Record<string, unknown>;
  const ratios = model === nanoBananaProModel ? nanoBananaProAspectRatios : nanoBananaAspectRatios;
  if (isNanoBanana3(model)) {
    const aspectRatio = ratios.find(option => option === input.aspectRatio);
    const imageSize = nanoBanana3Choices.resolution.find(option => option === input.imageSize);
    const thinkingLevel = nanoBanana3Choices.thinkingLevel.find(option => option === (input.thinkingLevel ?? 'medium'));
    const background = nanoBanana3Choices.background.find(option => option === (input.background ?? 'auto'));
    if (!aspectRatio || !imageSize || !thinkingLevel || !background) throw new Error('不支持的 Nano Banana 3 图片参数。');
    return { aspectRatio, imageSize, thinkingLevel, background, outputFormat: background === 'opaque' ? 'jpeg' : 'png' };
  }
  if (!ratios.some(option => option === input.aspectRatio)
    || !nanoBananaImageSizes.some(option => option === input.imageSize)
    || !nanoBananaFormats.some(option => option === input.outputFormat)) throw new Error('不支持的 Nano Banana 图片参数。');
  return { aspectRatio: input.aspectRatio, imageSize: input.imageSize, outputFormat: input.outputFormat } as NanoBananaSettings;
}
