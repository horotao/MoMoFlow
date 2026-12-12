import { normalizeVideoComposer, videoModelId } from '../../nodes/apimartVideo.ts';
import { characterLockListing } from '../../nodes/characterLockListing.ts';
import {
  changeComposerChannel, changeComposerSettings, composerChannel, composerModelId, composerSettings,
} from '../../nodes/imageComposerSettings.ts';
import { nanoBanana3Choices, nanoBanana3ExtModel } from '../../nodes/nanoBanana.ts';
import { sunburstChannelLabels, sunburstChannels } from '../../nodes/sunburst.ts';
import { swapBackgroundId } from '../../nodes/swapBackgroundExample.ts';
import type { TechniqueData } from '../../nodes/technique.ts';
import { textModelSelection, textModels } from '../../nodes/textGeneration.ts';
import { isCanvasImageNode, isCanvasTextNode, isCanvasVideo, isImportedCanvasImage, type AppNode } from '../../nodes/types.ts';
import { videoModels } from '../../nodes/videoComposer.ts';
import type { PromptModelOption } from '../image-prompt-node/ImagePromptModelMenu';
import { gptImage25Channels, gptImageVariants, imagePromptModels, inpaintModels } from '../image-prompt-node/imagePromptModels.ts';
import type { Slot } from './model.ts';

export const routingFields = ['模型', '渠道商'];
export const textStepFields = ['模型', '推理强度'];

// Earlier builders saved text outputs with both controls off by default.
// Mark the slot once so subsequent builder edits, including opt-outs, survive reload.
export function enableTextOutputDefaults(slot: Slot, node: AppNode | undefined) {
  if (slot.kind !== 'text' || slot.textSettingsVersion || !node || !isCanvasTextNode(node) || node.data.textSource) return;
  slot.settings = [...new Set([...textStepFields, ...slot.settings])];
  slot.enabled = [...new Set([...textStepFields, ...slot.enabled])];
  slot.textSettingsVersion = 1;
}

export function outputModelFields(node: AppNode) {
  if (isCanvasImageNode(node) && !isImportedCanvasImage(node))
    return node.data.inpaint ? ['模型'] : routingFields;
  if ((isCanvasTextNode(node) && !node.data.textSource) || (isCanvasVideo(node) && node.data.videoComposer))
    return ['模型'];
  return [];
}

export function isCharacterLock(data: TechniqueData) {
  return data.techniqueId === 'character-lock' ||
    (data.name === characterLockListing.name && data.description === characterLockListing.description &&
      data.outputs.length === 6 && data.outputs.every((slot, i) => slot.name.startsWith('Angle ' + (i + 1) + ' · ')));
}

// Old packages store their own builder switches, even when there is no sample result.
export function restoreOutputModelFields(data: TechniqueData) {
  const builtIn = data.techniqueId === swapBackgroundId || isCharacterLock(data);
  for (const slot of data.outputs) {
    const node = data.graph.nodes.find(item => item.id === slot.id);
    enableTextOutputDefaults(slot, node);
    if (!node || slot.settings.includes('模型')) continue;
    const fields = outputModelFields(node);
    if (!fields.length) continue;
    slot.settings = [...fields, ...slot.settings];
    if (builtIn) slot.enabled = [...fields, ...slot.enabled];
  }
}

export type OutputModelMenu = { label: string; models: readonly PromptModelOption[] };

function selectModel<T extends string>(label: string, value: string, models: readonly PromptModelOption<T>[],
  patch: (selection: { modelIds: T[]; autoSelect: false; multiple: false }) => object) {
  return {
    label: '模型', value, choices: models.map(m => m.id), modelMenu: { label, models },
    patch: (next: string) => {
      const model = models.find(m => m.id === next);
      return model ? patch({ modelIds: [model.id], autoSelect: false, multiple: false }) : {};
    },
  };
}

// Use common menu values for bulk changes. Resolve each model's API id separately.
function channelRow<T extends string>(current: string, channels: readonly T[], labels: readonly string[],
  patch: (channel: T) => object) {
  return {
    label: '渠道商', value: labels[channels.findIndex(c => c === current)], choices: labels,
    patch: (next: string) => patch(channels[labels.indexOf(next)]),
  };
}

export function outputModelSetting(node: AppNode, label: string) {
  if (!outputModelFields(node).includes(label)) return;
  if (isCanvasTextNode(node)) {
    const c = node.data.textComposer;
    return selectModel('选择文本模型', textModelSelection(c.selection).modelIds[0], textModels,
      selection => ({ textComposer: { ...c, selection } }));
  }
  if (isCanvasVideo(node) && node.data.videoComposer) {
    const c = node.data.videoComposer;
    return selectModel('选择视频模型', videoModelId(c), videoModels,
      selection => ({ videoComposer: normalizeVideoComposer({ ...c, selection }) }));
  }
  if (!isCanvasImageNode(node)) return;
  const data = node.data;
  const model = composerModelId(data);
  if (label === '模型') {
    return selectModel('选择图像模型', model, data.inpaint ? inpaintModels : imagePromptModels,
      selection => changeComposerSettings(data, { selection }));
  }
  if (model === 'nano-banana-3') {
    return channelRow(composerSettings(data).channel ?? nanoBanana3ExtModel, nanoBanana3Choices.channel,
      ['APIMart 标准', 'APIMart EXT'], channel => changeComposerSettings(data, {}, { channel }));
  }
  if (gptImageVariants[model]) {
    const channel = composerChannel(data);
    const choices = channel.startsWith('gpt-image-2.5') ? gptImage25Channels : sunburstChannels;
    return channelRow(channel, choices, choices.map(key => sunburstChannelLabels[key]),
      next => changeComposerChannel(data, next));
  }
}
