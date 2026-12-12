import { createImportedCanvasImage } from '../../nodes/importCanvasImage.ts';
import { packageTechnique } from '../../nodes/technique.ts';
import type { FileAsset } from '../../nodes/types.ts';
import { libraryNodeFactories as create } from '../libraryCatalog.ts';
import { candidates, initialListing } from './model.ts';
import { techniqueTemplate, wire } from './techniqueLibrary.ts';
import { swapBackgroundId, example, instruction, scenePresets } from '../../nodes/swapBackgroundExample.ts';

export function swapBackgroundTemplate(origin: string) {
  function photo(file: string, name: string, width: number, height: number): FileAsset {
    const url = new URL('/techniques/swap-background/' + file + '.jpg', origin).href;
    return { id: crypto.randomUUID(), kind: 'image', name, url, width, height, mimeType: 'image/jpeg' };
  }

  // Unsplash: Laura Chouette (IBY3ImxMilY).
  const subject = createImportedCanvasImage(photo('subject', '主体图', 900, 1200), { x: 64, y: 0 });
  const background = createImportedCanvasImage(photo('background', '背景图', 1536, 1152), { x: 0, y: 640 });
  const text = create.text({ x: 800, y: 320 });
  text.data.label = '生成换背景提示词';
  text.data.text = example;
  text.data.textComposer = {
    ...text.data.textComposer,
    prompt: instruction,
    reasoningEffort: 'low',
    selection: { modelIds: ['gpt-6.1-terra'], autoSelect: false, multiple: false },
  };

  const result = photo('result', '换背景后的图片', 1536, 1152);
  const image = create.image({ x: 1536, y: 320 });
  image.data = {
    label: result.name,
    provider: 'openai',
    variant: 'Sunburst',
    size: '1536x1152',
    resolution: '1K',
    quality: 'medium',
    background: 'auto',
    outputFormat: 'png',
    imageInputs: 16,
    composer: {
      prompt: '',
      quantity: 1,
      ratio: '4:3',
      selection: { modelIds: ['gpt-image-2-6'], autoSelect: false, multiple: false },
    },
    results: [result],
    activeResultId: result.id,
  };

  // The editor needs the original pixels as well as the generated instruction.
  const nodes = [subject, background, text, image];
  const edges = [
    ...[text, image].flatMap(target => [wire(subject, target, 'image-0'), wire(background, target, 'image-1')]),
    wire(text, image, 'prompt', 'text'),
  ];
  const { content } = candidates(nodes, edges);
  const inputs = [content.get(subject.id)!, content.get(background.id)!];
  inputs[0].description = '选择包含要保留的人物或物品的图片。';
  inputs[1].description = '选择要放入主体的新场景。';
  const output = content.get(image.id)!;
  inputs[1].presets = scenePresets(inputs[1].presets[0]);
  output.presets = scenePresets(result.url, '-out');
  output.enabled = ['模型', '渠道商', '宽高比', '分辨率', '质量'];
  const listing = {
    ...initialListing,
    name: '更换背景',
    description: '把第一张图的主体放进第二张图的场景，匹配光线、阴影和反射。',
    cover: result.url,
    coverOutput: image.id,
  };
  const data = packageTechnique(listing, inputs, [output], nodes, edges, swapBackgroundId);
  return techniqueTemplate(data, swapBackgroundId);
}
