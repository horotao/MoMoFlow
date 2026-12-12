import { audioModel } from '../../nodes/audioComposer.ts';
import { composerModelId } from '../../nodes/imageComposerSettings.ts';
import type { TechniqueData } from '../../nodes/technique.ts';
import { textModelSelection, textModels } from '../../nodes/textGeneration.ts';
import {
  type AppNode,
  isCanvasAudio,
  isCanvasImageNode,
  isCanvasTextNode,
  isCanvasVideo,
  isImportedCanvasImage,
} from '../../nodes/types.ts';
import { videoModelDisplay } from '../../nodes/videoComposer.ts';
import { imagePromptModels } from '../image-prompt-node/imagePromptModels.ts';
import { kindName } from './model.ts';

export interface TechniqueInspectorSummary {
  models: string[];
  nodeCount: number;
  portsLabel: string;
  portsDetail: string;
}

export function techniqueModelName(node: AppNode) {
  if (isCanvasImageNode(node) && !isImportedCanvasImage(node)) {
    const id = composerModelId(node.data);
    return imagePromptModels.find((item) => item.id === id)?.name ?? id;
  }
  if (isCanvasTextNode(node) && !node.data.textSource) {
    const id = textModelSelection(node.data.textComposer.selection).modelIds[0];
    return textModels.find((item) => item.id === id)?.name ?? id;
  }
  if (isCanvasVideo(node) && node.data.videoComposer) return videoModelDisplay(node.data.videoComposer).label;
  if (isCanvasAudio(node) && node.data.audioComposer) return audioModel.name;
}

export function techniqueSummary(data: TechniqueData): TechniqueInspectorSummary {
  const incoming = new Set(data.graph.edges.map((edge) => edge.target));
  const outputIds = new Set(data.outputs.map((slot) => slot.id));
  const replacedInputIds = new Set(data.inputs.filter((slot) => !slot.promptFor).map((slot) => slot.id));
  const models: string[] = [];

  for (const node of data.graph.nodes) {
    if (replacedInputIds.has(node.id)) continue;
    if (isCanvasTextNode(node) && !incoming.has(node.id) && !outputIds.has(node.id)) continue;
    const model = techniqueModelName(node);
    if (model && !models.includes(model)) models.push(model);
  }

  const formatKinds = (slots: TechniqueData['inputs']) =>
    Array.from(new Set(slots.map((slot) => kindName[slot.kind]))).join('、') || '无';

  return {
    models,
    nodeCount: data.graph.nodes.length,
    portsLabel: `${data.inputs.length} 入 · ${data.outputs.length} 出`,
    portsDetail: `输入：${formatKinds(data.inputs)} · 输出：${formatKinds(data.outputs)}`,
  };
}
