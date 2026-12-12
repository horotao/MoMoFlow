import { createImportedCanvasImage } from '../../nodes/importCanvasImage.ts';
import { nanoBanana3ExtModel } from '../../nodes/nanoBanana.ts';
import { defaultSunburstSettings } from '../../nodes/sunburst.ts';
import { packageTechnique } from '../../nodes/technique.ts';
import type { FileAsset } from '../../nodes/types.ts';
import { libraryNodeFactories as create } from '../libraryCatalog.ts';
import { candidates, initialListing } from './model.ts';
import { techniqueTemplate, wire } from './techniqueLibrary.ts';

type MapRecipe = {
  id: string;
  name: string;
  description: string;
  analysis: { label: string; instruction: string; example: string };
  output: { name: string; file: string; description: string };
};

export function perceptionMapTemplate(origin: string, recipe: MapRecipe) {
  // Reuse the same camera render for both maps and preserve existing preset URLs.
  function sample(file: string, name: string): FileAsset {
    const url = new URL('/techniques/' + file, origin).href;
    return { id: crypto.randomUUID(), kind: 'image', name, url, width: 960, height: 640, mimeType: 'image/png' };
  }
  const source = createImportedCanvasImage(sample('normal-map/camera.png', '原图'), { x: 0, y: 384 });
  const text = create.text({ x: 800, y: 0 });
  text.data.label = recipe.analysis.label;
  text.data.textComposer = {
    ...text.data.textComposer,
    prompt: recipe.analysis.instruction,
    selection: { modelIds: ['gpt-6.1-terra'], autoSelect: false, multiple: false },
  };
  text.data.text = recipe.analysis.example;

  const result = sample(recipe.output.file, recipe.output.name);
  const image = create.image({ x: 1504, y: 384 });
  image.data = {
    ...defaultSunburstSettings,
    label: result.name,
    imageInputs: 16,
    composer: {
      prompt: '',
      quantity: 1,
      ratio: 'auto',
      selection: { modelIds: ['nano-banana-3'], autoSelect: false, multiple: false },
      modelSettings: {
        'nano-banana-3': { channel: nanoBanana3ExtModel, resolution: '2K', thinkingLevel: 'high', background: 'auto' },
      },
    },
    results: [result],
    activeResultId: result.id,
  };
  const nodes = [source, text, image];
  const edges = [wire(source, text, 'image-0'), wire(source, image, 'image-0'), wire(text, image, 'prompt', 'text')];
  const { content } = candidates(nodes, edges);
  const input = content.get(source.id)!;
  input.description = '上传或连接一张要转换的图片。';
  const output = content.get(image.id)!;
  output.description = recipe.output.description;
  output.enabled = ['模型', '渠道商', '宽高比', '分辨率', '思考'];
  const listing = {
    ...initialListing,
    name: recipe.name,
    description: recipe.description,
    cover: result.url,
    coverOutput: image.id,
  };
  const data = packageTechnique(listing, [input], [output], nodes, edges, recipe.id);
  return techniqueTemplate(data, recipe.id);
}
