import { deepSeekFlashModel, type TextRequest } from './textGeneration.ts';
import { requestText } from './textGenerationClient.ts';
import { validPromptMentions } from './promptMentionText.ts';
import type { PromptMention } from './types.ts';

export const IMAGE_PROMPT_ENHANCE_MODEL = deepSeekFlashModel;

export const IMAGE_PROMPT_ENHANCE_SYSTEM_PROMPT = `You are an expert visual director and AI image generation prompt engineer.
Your task is to transform a user's rough, brief, or draft image description into a vivid, cohesive, directly usable image generation prompt.

Rules:
1. Output ONLY the enhanced prompt text. Never include preambles, labels, explanations, bullet points, markdown formatting, or surrounding quotation marks.
2. Match the primary language of the user's input. If the user writes in Chinese, respond in natural, evocative Chinese. If in English, respond in English. If mixed, keep the same natural mix.
3. Stay faithful to the user's core subject, intent, mood, style direction, and explicit constraints. Preserve any quoted text meant to appear inside the image verbatim. Do not invent contradictory elements.
4. Enrich missing visual dimensions naturally without keyword stuffing:
   - Subject & details: posture, expression, materials, textures, and focal elements.
   - Composition & camera: framing, angle, perspective, and depth of field.
   - Environment & atmosphere: setting, spatial depth, time of day, weather, or ambiance.
   - Lighting & color: light direction, quality, contrast, shadows, and color palette.
   - Medium & style: photographic, cinematic, painterly, 3D, or illustrative qualities when appropriate. Avoid empty buzzword lists like "masterpiece, best quality, 8k, ultra detailed, trending on artstation".
5. Keep the prompt concise, focused, and well-paced (typically one cohesive paragraph, around 60–180 Chinese characters or 50–140 English words).
6. If the input contains reference placeholders such as [[REF_1]], [[REF_2]], they represent linked reference images. Keep every placeholder token verbatim in natural grammatical positions; never translate, rename, reformat, or remove them.
7. If the user is describing a local edit or inpainting change, keep the prompt focused on the requested modification and seamless integration with the surrounding image's lighting, perspective, and texture.`;

export interface MentionPlaceholder {
  token: string;
  nodeId: string;
  label: string;
}

export interface EncodedEnhancePrompt {
  text: string;
  placeholders: MentionPlaceholder[];
}

export function encodePromptMentions(prompt: string, mentions?: readonly PromptMention[]): EncodedEnhancePrompt {
  const valid = validPromptMentions(prompt, mentions);
  if (!valid.length) return { text: prompt, placeholders: [] };
  const placeholders: MentionPlaceholder[] = [];
  const tokenByNode = new Map<string, string>();
  let text = '';
  let offset = 0;
  for (const mention of valid) {
    let token = tokenByNode.get(mention.nodeId);
    if (!token) {
      token = `[[REF_${placeholders.length + 1}]]`;
      tokenByNode.set(mention.nodeId, token);
      placeholders.push({ token, nodeId: mention.nodeId, label: prompt.slice(mention.from, mention.to) });
    }
    text += prompt.slice(offset, mention.from) + token;
    offset = mention.to;
  }
  text += prompt.slice(offset);
  return { text, placeholders };
}

export function cleanEnhancedPrompt(raw: string, original: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  const pairs: readonly [string, string][] = [['"', '"'], ['“', '”'], ['「', '」'], ['『', '』']];
  for (const [open, close] of pairs) {
    if (trimmed.startsWith(open) && trimmed.endsWith(close) && trimmed.length > open.length + close.length) {
      const originalTrimmed = original.trim();
      if (!(originalTrimmed.startsWith(open) && originalTrimmed.endsWith(close))) {
        const inner = trimmed.slice(open.length, -close.length).trim();
        if (inner && !inner.includes(open) && !inner.includes(close)) return inner;
      }
    }
  }
  return trimmed;
}

export function decodePromptMentions(text: string, placeholders: readonly MentionPlaceholder[]): { prompt: string; mentions: PromptMention[] } {
  if (!placeholders.length) return { prompt: text, mentions: [] };
  const byToken = new Map(placeholders.map(item => [item.token, item]));
  const pattern = /\[\[REF_\d+\]\]/g;
  let prompt = '';
  const mentions: PromptMention[] = [];
  let lastIndex = 0;
  for (const match of text.matchAll(pattern)) {
    const index = match.index ?? 0;
    const item = byToken.get(match[0]);
    if (!item) continue;
    prompt += text.slice(lastIndex, index);
    const from = prompt.length;
    prompt += item.label;
    mentions.push({ nodeId: item.nodeId, from, to: prompt.length });
    lastIndex = index + match[0].length;
  }
  prompt += text.slice(lastIndex);
  return { prompt, mentions };
}

export function buildImageEnhanceRequest(input: {
  prompt: string;
  mentions?: readonly PromptMention[];
  inpaint?: boolean;
}): { request: TextRequest; placeholders: MentionPlaceholder[] } {
  if (!input.prompt.trim()) throw new Error('请先输入提示词。');
  const encoded = encodePromptMentions(input.prompt, input.mentions);
  const encodedText = encoded.text.trim();
  const userPrompt = input.inpaint
    ? `[Local Inpainting Edit Prompt]\n${encodedText}`
    : encodedText;
  return {
    request: {
      model: IMAGE_PROMPT_ENHANCE_MODEL,
      systemPrompt: IMAGE_PROMPT_ENHANCE_SYSTEM_PROMPT,
      prompt: userPrompt,
      images: [],
      reasoningEffort: 'low',
      webSearch: false,
    },
    placeholders: encoded.placeholders,
  };
}

export async function enhanceImagePrompt(input: {
  prompt: string;
  mentions?: readonly PromptMention[];
  inpaint?: boolean;
}, signal: AbortSignal): Promise<{ prompt: string; mentions?: PromptMention[] }> {
  const { request, placeholders } = buildImageEnhanceRequest(input);
  const result = await requestText(request, signal, () => {});
  const cleaned = cleanEnhancedPrompt(result.text, input.prompt);
  if (!cleaned) throw new Error('未能生成优化后的提示词，请重试。');
  const decoded = decodePromptMentions(cleaned, placeholders);
  return {
    prompt: decoded.prompt,
    mentions: decoded.mentions.length ? decoded.mentions : undefined,
  };
}
