import type { Edge } from '@xyflow/react';
import type { AppNode, FileAsset, SunburstNode } from '../../nodes/types.ts';
import { libraryNodeFactories as create } from '../libraryCatalog.ts';
import { candidates, graphError, initialListing, outputParameters, type Slot } from './model.ts';
import { routingFields } from './outputModels.ts';
import { createImportedCanvasImage } from '../../nodes/importCanvasImage.ts';
import { canConnect } from '../../nodes/connectionRules.ts';
import { characterLockListing } from '../../nodes/characterLockListing.ts';
import { packageTechnique } from '../../nodes/technique.ts';
import { wire } from './techniqueLibrary.ts';

// Adapted from DJ Kim's FLORA Character Lock. Keep the sample's port order.
const portrait =
  'Head-and-shoulders portrait, from a little above the crown down to the upper chest. Include the entire hairstyle and chin.';
const body =
  'Full length, from head to toe with space above the hair and below both shoes. Straight standing posture, arms resting naturally at the sides, feet on the floor.';
const identity =
  'Preserve the subject’s identity, facial proportions, skin tone, hair color, cut and texture, eyewear, accessories, outfit, patterns and material details. Keep the original visual medium. Single subject on seamless white, soft neutral studio lighting. Upright eye-level camera, natural perspective. No props, text, collage or border.';
function front(crop: string) {
  return (
    'Create a clean front-facing studio reference of the same character. Face and shoulders square to the lens, head level. Remove handheld items, keep wearable accessories. ' +
    crop +
    ' ' +
    identity
  );
}
const views = {
  45: 'Front three-quarter view at 45 degrees. The nose points diagonally toward screen right. Both eyes are visible and the far cheek is foreshortened.',
  90: 'Exact side profile at 90 degrees facing screen right. Only the near eye is visible. Nose in profile against white, shoulders seen edge-on.',
  180: 'Direct rear view at 180 degrees. Show the back of the head, hair and clothing. No visible face or glance over the shoulder.',
};
function orbit(crop: string, angle: keyof typeof views) {
  return (
    views[angle] +
    ' Move the photographer around the same stationary character. Keep the head, shoulders and torso aligned in one direction. Match the reference pose and subject scale. Keep the photograph upright without tilting the frame. ' +
    crop +
    ' ' +
    identity
  );
}
export const steps = [
  ['portrait', '正面头像', 'character', front(portrait)],
  ['angle1', '头像 · 90°', 'portrait', orbit(portrait, 90)],
  ['angle2', '头像 · 45°', 'portrait', orbit(portrait, 45)],
  ['angle3', '头像 · 180°', 'portrait', orbit(portrait, 180)],
  ['body', '正面全身', 'character', front(body)],
  ['angle4', '全身 · 180°', 'body', orbit(body, 180)],
  ['angle5', '全身 · 90°', 'body', orbit(body, 90)],
  ['angle6', '全身 · 45°', 'body', orbit(body, 45)],
];
export function characterLockGraph(media: Record<string, FileAsset> = {}) {
  const reference = { ...media.character, name: '角色参考图' };
  const position = { x: 0, y: 1780 };
  const images: Record<string, SunburstNode> = {
    character: media.character ? createImportedCanvasImage(reference, position) : create.image(position),
  };
  images.character.data.label = reference.name;
  const nodes: AppNode[] = [images.character],
    edges: Edge[] = [];
  const finished = steps.every(([key]) => media[key]);
  const outputs: SunburstNode[] = [];
  for (const [i, [key, label, parent, prompt]] of steps.entries()) {
    const full = i >= 4;
    const base = parent === 'character';
    // Leave a clear lane from each front view to the three connected angles.
    const row = [1, 0, 2, 3, 2, 0, 1, 3][i];
    const y = full ? 2100 + row * 620 : row * 510;
    const text = create.text({ x: base ? 0 : 900, y: y + (full ? 64 : 0) });
    text.data.label = '提示词 · ' + label;
    text.data.textComposer.prompt = prompt;
    const image = create.image({ x: base ? 900 : 1800, y });
    const data = image.data;
    delete data.channelModel;
    Object.assign(data, {
      label,
      provider: 'openai',
      variant: 'Sunburst',
      size: full ? '1152x1536' : '1024x1024',
      resolution: '1K',
      quality: 'medium',
      outputFormat: 'png',
    });
    data.composer = {
      prompt: '',
      quantity: 1,
      ratio: full ? '3:4' : '1:1',
      selection: { modelIds: ['gpt-image-2-6'], autoSelect: false, multiple: false },
    };
    if (media[key]) {
      data.results = [{ ...media[key], name: label }];
      data.activeResultId = media[key].id;
    }
    nodes.push(text, image);
    edges.push(wire(text, image, 'prompt', 'text'), wire(images[parent], image, 'image-0'));
    images[key] = image;
    if (!base) outputs.push(image);
  }
  for (const n of nodes) n.selected = false;
  for (const [i, e] of edges.entries()) {
    if (!canConnect(e, nodes, edges.slice(0, i))) throw Error('无效连线 ' + e.targetHandle);
  }
  const graph = candidates(nodes, edges);
  const input: Slot = graph.inputs.find((s) => s.id === images.character.id) ?? {
    id: images.character.id,
    name: reference.name,
    kind: 'image',
    presets: [],
    optional: false,
    description: '',
    placeholder: '',
    settings: [],
    enabled: [],
  };
  input.description = '上传一张看得清五官和服装的角色图。';
  const slots = outputs.map((image, i) => {
    const slot = graph.outputs.find((s) => s.id === image.id);
    if (finished && !slot) throw Error('缺少输出 ' + image.data.label);
    return {
      ...(slot ?? input),
      settings: slot?.settings ?? [...routingFields, ...outputParameters(image)],
      enabled: [...routingFields],
      id: image.id,
      presets: slot?.presets ?? [],
      name: 'Angle ' + (i + 1) + ' · ' + image.data.label,
      description: image.data.label ?? '',
    };
  });
  if (finished) {
    const error = graphError(graph, [input], slots, nodes);
    if (error) throw Error(error);
  }
  const listing = {
    ...initialListing,
    ...characterLockListing,
    cover: (media.angle1 ?? reference).url ?? '',
    coverOutput: finished ? slots[0].id : '',
  };
  const id = media.character ? crypto.randomUUID() : 'character-lock';
  const data = packageTechnique(listing, [input], slots, nodes, edges, id);
  return { data, id, nodes, edges, reference, finished, images, outputs, input };
}
