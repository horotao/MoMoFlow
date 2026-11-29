import { defaultImagePromptModelSelection } from '../components/image-prompt-node/imagePromptModels.ts';
import { referenceRatioSettings } from './imageReferenceRatio.ts';
import { apimartFixedSettings, defaultSunburstSettings, type SunburstProvider } from './sunburst.ts';
import { deepSeekFlashModel, type TextRequest } from './textGeneration.ts';
import { requestText } from './textGenerationClient.ts';
import type { CanvasImage } from './types.ts';

export const IMAGE_REMOVE_BACKGROUND_MODEL = deepSeekFlashModel;

export const IMAGE_REMOVE_BACKGROUND_SYSTEM_PROMPT = `You are a precision visual segmentation analyst and image-editing prompt engineer for GPT Image 2.6 Sunburst.
Your task is to examine the provided image, accurately distinguish the main foreground subject(s) from the background, and write a single, directly usable image-editing prompt that instructs GPT Image 2.6 to remove the background cleanly onto a true transparent alpha background.

Rules:
1. Output ONLY the final English editing prompt as one cohesive paragraph (around 80–160 words). Never include preambles, labels, headings, bullet points, markdown formatting, code fences, or surrounding quotation marks.
2. Start by explicitly stating the exact task: remove the entire background from the reference image and isolate only the main foreground subject(s) on a completely transparent background with true alpha transparency (no checkerboard pattern, no solid color fill, no backdrop, and no cast shadows on the floor or wall).
3. Precisely identify and list the foreground subject(s) to KEEP:
   - Name the primary subject(s) and every integral detail belonging to them (e.g., person, hair, clothing, accessories, held or worn props, pet, product body, packaging, printed text, logos, labels, or attached base if part of the object).
   - Explicitly require preserving the subject's exact appearance, facial features, expression, pose, proportions, colors, textures, lighting, text/logos, scale, framing, and position identically to the original image without redrawing, restyling, cropping, zooming, or shifting.
4. Precisely identify and list the background and unwanted elements to REMOVE completely:
   - Explicitly name all visible background surroundings (e.g., walls, sky, ground, floor, tabletop, studio backdrop, furniture, scenery, bystanders, clutter, surface reflections, cast shadows, and borders).
   - Explicitly call out any enclosed negative-space gaps or cutouts inside or around the subject (e.g., spaces between arms/legs and torso, inside handles, loops, frames, spokes, or gaps between hair/foliage strands) so those interior areas also become fully transparent.
5. Specify clean, crisp, natural cutout edges suited to the actual subject (such as fine stray hair or fur strands, translucent or glass areas, or sharp product contours) with zero background color fringing or haloing.`;

export const IMAGE_REMOVE_BACKGROUND_USER_PROMPT = 'Analyze this image carefully to identify the main foreground subject(s) to keep and all background elements and interior gaps to remove, then write the exact background-removal editing prompt.';

export function buildImageRemoveBackgroundRequest(imageUrl: string): TextRequest {
  if (!imageUrl.trim()) throw new Error('找不到可用于移除背景的图片。');
  return {
    model: IMAGE_REMOVE_BACKGROUND_MODEL,
    systemPrompt: IMAGE_REMOVE_BACKGROUND_SYSTEM_PROMPT,
    prompt: IMAGE_REMOVE_BACKGROUND_USER_PROMPT,
    images: [imageUrl],
    reasoningEffort: 'low',
    webSearch: false,
  };
}

export function cleanRemoveBackgroundPrompt(raw: string): string {
  let text = raw.trim();
  if (!text) return '';
  const fenced = text.match(/^```(?:\w+)?\s*([\s\S]*?)\s*```$/);
  if (fenced) text = fenced[1].trim();
  const pairs: readonly [string, string][] = [['"', '"'], ['“', '”'], ['「', '」'], ['『', '』']];
  for (const [open, close] of pairs) {
    if (text.startsWith(open) && text.endsWith(close) && text.length > open.length + close.length) {
      const inner = text.slice(open.length, -close.length).trim();
      if (inner && !inner.includes(open) && !inner.includes(close)) return inner;
    }
  }
  return text;
}

export async function analyzeImageForBackgroundRemoval(imageUrl: string, signal: AbortSignal): Promise<string> {
  const request = buildImageRemoveBackgroundRequest(imageUrl);
  const result = await requestText(request, signal, () => {});
  const cleaned = cleanRemoveBackgroundPrompt(result.text);
  if (!cleaned) throw new Error('未能生成移除背景提示词，请重试。');
  return cleaned;
}

export function buildRemoveBackgroundNodeData(
  prompt: string,
  options: {
    dimensions?: { width?: number; height?: number };
    sourceProvider?: SunburstProvider;
    preset?: Pick<CanvasImage['data'], 'provider' | 'quality' | 'resolution'>;
  } = {},
): CanvasImage['data'] {
  const useOpenAI = options.sourceProvider === 'openai'
    || (options.sourceProvider === undefined && options.preset?.provider === 'openai');
  const provider: SunburstProvider = useOpenAI ? 'openai' : 'apimart';
  const base: CanvasImage['data'] = {
    ...defaultSunburstSettings,
    ...apimartFixedSettings,
    label: '移除背景',
    provider,
    channelModel: 'gpt-image-2.6',
    variant: 'Sunburst',
    quality: options.preset?.quality ?? defaultSunburstSettings.quality,
    resolution: options.preset?.resolution ?? '1K',
    background: 'transparent',
    outputFormat: 'png',
    size: 'auto',
    imageInputs: 16,
    composer: {
      prompt,
      quantity: 1,
      ratio: 'auto',
      followReferenceRatio: true,
      selection: { ...defaultImagePromptModelSelection, modelIds: ['gpt-image-2-6'] },
    },
  };
  const ratioPatch = referenceRatioSettings(base, options.dimensions);
  return ratioPatch ? { ...base, ...ratioPatch } : base;
}
