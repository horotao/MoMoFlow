import test from 'node:test';
import assert from 'node:assert/strict';
import {
  IMAGE_PROMPT_ENHANCE_MODEL,
  IMAGE_PROMPT_ENHANCE_SYSTEM_PROMPT,
  buildImageEnhanceRequest,
  cleanEnhancedPrompt,
  decodePromptMentions,
  encodePromptMentions,
} from './imagePromptEnhance.ts';
import { deepSeekFlashModel } from './textGeneration.ts';

test('buildImageEnhanceRequest defaults to APIMart DeepSeek V4.1 Flash with system prompt', () => {
  assert.equal(IMAGE_PROMPT_ENHANCE_MODEL, deepSeekFlashModel);
  const { request, placeholders } = buildImageEnhanceRequest({ prompt: '一只橘猫在窗台晒太阳' });
  assert.equal(request.model, deepSeekFlashModel);
  assert.equal(request.systemPrompt, IMAGE_PROMPT_ENHANCE_SYSTEM_PROMPT);
  assert.equal(request.prompt, '一只橘猫在窗台晒太阳');
  assert.deepEqual(request.images, []);
  assert.equal(request.reasoningEffort, 'low');
  assert.equal(request.webSearch, false);
  assert.deepEqual(placeholders, []);
  assert.throws(() => buildImageEnhanceRequest({ prompt: '   ' }));
});

test('buildImageEnhanceRequest marks inpaint prompts and preserves mention spans with surrounding whitespace', () => {
  const prompt = '  让 cat.png 戴上红色帽子 ';
  const start = prompt.indexOf('cat.png');
  const { request, placeholders } = buildImageEnhanceRequest({
    prompt,
    mentions: [{ nodeId: 'img-1', from: start, to: start + 'cat.png'.length }],
    inpaint: true,
  });
  assert.equal(request.prompt, '[Local Inpainting Edit Prompt]\n让 [[REF_1]] 戴上红色帽子');
  assert.deepEqual(placeholders, [{ token: '[[REF_1]]', nodeId: 'img-1', label: 'cat.png' }]);
});

test('encodePromptMentions and decodePromptMentions round-trip single, multiple, and repeated mentions', () => {
  const prompt = '把 hero.png 放在 bg.png 前面，保留 hero.png 的服装';
  const firstHero = prompt.indexOf('hero.png');
  const bg = prompt.indexOf('bg.png');
  const secondHero = prompt.lastIndexOf('hero.png');
  const encoded = encodePromptMentions(prompt, [
    { nodeId: 'n-hero', from: firstHero, to: firstHero + 8 },
    { nodeId: 'n-bg', from: bg, to: bg + 6 },
    { nodeId: 'n-hero', from: secondHero, to: secondHero + 8 },
  ]);
  assert.equal(encoded.text, '把 [[REF_1]] 放在 [[REF_2]] 前面，保留 [[REF_1]] 的服装');
  assert.equal(encoded.placeholders.length, 2);

  const enhancedText = '电影感构图，[[REF_1]] 站在柔和逆光下的 [[REF_2]] 前方，细节延续 [[REF_1]] 的衣料质感。';
  const decoded = decodePromptMentions(enhancedText, encoded.placeholders);
  assert.equal(decoded.prompt, '电影感构图，hero.png 站在柔和逆光下的 bg.png 前方，细节延续 hero.png 的衣料质感。');
  assert.equal(decoded.mentions.length, 3);
  assert.deepEqual(
    decoded.mentions.map(m => ({ nodeId: m.nodeId, text: decoded.prompt.slice(m.from, m.to) })),
    [
      { nodeId: 'n-hero', text: 'hero.png' },
      { nodeId: 'n-bg', text: 'bg.png' },
      { nodeId: 'n-hero', text: 'hero.png' },
    ],
  );
});

test('cleanEnhancedPrompt trims whitespace and strips matching outer quotes only when added by the model', () => {
  assert.equal(cleanEnhancedPrompt('  "A sunlit studio portrait"  ', 'portrait'), 'A sunlit studio portrait');
  assert.equal(cleanEnhancedPrompt('「暖光下的咖啡杯特写」', '咖啡杯'), '暖光下的咖啡杯特写');
  assert.equal(cleanEnhancedPrompt('"A sign reading "OPEN" at dusk"', 'sign'), '"A sign reading "OPEN" at dusk"');
  assert.equal(cleanEnhancedPrompt('"Keep my quotes"', '"Keep my quotes"'), '"Keep my quotes"');
  assert.equal(cleanEnhancedPrompt('   ', 'cat'), '');
});
