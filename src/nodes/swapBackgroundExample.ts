import type { TechniqueData } from './technique.ts';
import { isCanvasTextNode } from './types.ts';

export const swapBackgroundId = 'swap-background';
export const instruction =
  '先识别图一主体的外形、材质、颜色与文字，再分析图二的场景、构图和光线。写一段约 45 个英文单词的图像编辑提示词，仅输出提示词。用图二替换原背景，保留图一的主体细节，主体完整居中、约占画面高度的六成。保留图二的场景细节，匹配透视、光影和反射。';
export const example =
  'Place the complete rectangular Chanel perfume bottle centered on the stone pedestal, occupying 60% of the frame height. Preserve its clear glass, pink liquid, faceted cap, gold trim, and exact label text. Retain the cream drapery, flowers, and window shadows; match warm sunlight, perspective, reflections, and contact shadows.';

export function scenePresets(first: string, suffix = '') {
  return [first, ...['blue', 'rose'].map(name => new URL(name + suffix + '.jpg', first).href)];
}

const previousInstruction =
  '请根据两张参考图写一段约 45 个英文单词的换背景指令，只输出英文指令。将图一的主体完整居中放入图二的场景，明确主体独有的轮廓、色彩、材质和文字细节，去除图一的原背景。保留图二的构图、环境和光线，说明主体如何自然落位，匹配透视、接触阴影与反射。不要添加新物件或文案。';
const previousResult =
  'Remove the original background and center the entire rectangular clear-glass perfume bottle on the wet sand. Preserve its pink liquid, faceted transparent cap, gold collar, and “COCO MADEMOISELLE CHANEL PARIS” label. Retain the beach composition and sunset light; match perspective, contact shadow, and reflection. Add nothing.';

// Projects and the recent menu can each retain the original packaged demo.
// Only refresh untouched example data. Keep edited prompts, port IDs and run history.
export function migrateSwapBackgroundExample(data: TechniqueData) {
  if (data.techniqueId !== swapBackgroundId) return;
  const text = data.graph.nodes.find(isCanvasTextNode);
  if (!text || text.data.text !== previousResult || text.data.textComposer.prompt !== previousInstruction ||
      text.data.textHistory?.length) return;
  const background = data.inputs[1];
  const output = data.outputs[0];
  if (background?.presets.length !== 1 || output?.presets.length !== 1 ||
      !/^https?:\/\/[^/]+\/techniques\/swap-background\/background\.jpg$/.test(background.presets[0]) ||
      !/^https?:\/\/[^/]+\/techniques\/swap-background\/result\.jpg$/.test(output.presets[0])) return;
  text.data.text = example;
  text.data.textComposer.prompt = instruction;
  background.presets = scenePresets(background.presets[0]);
  output.presets = scenePresets(output.presets[0], '-out');
}
