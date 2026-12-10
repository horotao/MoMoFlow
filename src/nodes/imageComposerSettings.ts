import { midjourneyModel, midjourneyRatios } from './midjourney.ts';
import { grokImageModel, grokImageRatios } from './grokImage.ts';
import { isApimartStandard, isApimartExt, imageSizes, imageSizeLabels, sunburstPresetSize, sunburstSizePreset, sunburstProviderSettings, apimartAspectRatios, apimartStandardAspectRatios, migrateSunburstProvider, type SunburstChannel, type SunburstProvider, type SunburstResolution } from './sunburst.ts';
import { defaultSeedreamSettings, seedreamChoices } from './seedream.ts';
import { nanoBanana3Choices, nanoBanana3ExtModel, defaultNanoBananaSettings, nanoBananaAspectRatios, nanoBananaProAspectRatios, nanoBananaProModel } from './nanoBanana.ts';
import { defaultKlingImageSettings, klingImageModel, klingImageQuantityRange, klingImageRatios } from './klingImage.ts';
import { defaultImagePromptModelSelection, gptImageVariants, gptImage25Channel, restoreImagePromptModelSelection, type ImagePromptModelId } from '../components/image-prompt-node/imagePromptModels.ts';
import type { ImageComposerData, SunburstNode, ImageGeneratorNode, NanoBananaNode, SeedreamNode } from './types';

export function composerModelSelection(data: SunburstNode['data']) {
  const selection = restoreImagePromptModelSelection(data.composer?.selection ?? defaultImagePromptModelSelection);
  // Older projects stored Flare in variant and used the shared GPT Image menu ID.
  if (data.variant !== 'Flare' || !selection.modelIds.includes('gpt-image-2-6')
    || selection.modelIds.includes('gpt-image-2-6-flare')) return selection;
  return { ...selection, modelIds: selection.modelIds.map(id => id === 'gpt-image-2-6' ? 'gpt-image-2-6-flare' : id) };
}

export const composerModelId = (data: SunburstNode['data']) => composerModelSelection(data).modelIds[0] ?? 'gpt-image-2-6';

export function composerChannel(data: SunburstNode['data']): SunburstChannel {
  const fixedChannel = gptImage25Channel(composerModelId(data), data.inpaint && data.inpaint.mode !== 'outpaint' ? 'gpt-image-2.5' : data.channelModel);
  if (fixedChannel) return fixedChannel;
  if (data.inpaint && data.inpaint.mode !== 'outpaint') return 'openai';
  const migrated = migrateSunburstProvider(data.provider);
  if (migrated) return migrated.channelModel;
  return data.provider === 'apimart' ? data.channelModel ?? 'gpt-image-2.6-ext' : 'openai';
}

export function composerAspectRatios(data: SunburstNode['data']): readonly string[] {
  const model = composerModelId(data);
  if (model === midjourneyModel) return midjourneyRatios;
  if (model === grokImageModel) return grokImageRatios;
  if (model === klingImageModel) return klingImageRatios;
  if (model === 'seedream-5-5') return seedreamChoices.size;
  if (model === 'nano-banana-pro') return nanoBananaProAspectRatios;
  if (model === 'nano-banana-3' || model === 'nano-banana-2-1') return nanoBananaAspectRatios;
  const channel = composerChannel(data);
  if (isApimartExt(channel)) return apimartAspectRatios;
  if (isApimartStandard(channel)) return apimartStandardAspectRatios;
  return ['auto', ...imageSizeLabels.slice(1)];
}

export function composerAspectRatio(data: SunburstNode['data']) {
  const ratio = data.composer?.ratio ?? 'auto';
  const model = composerModelId(data);
  if (model === midjourneyModel && !midjourneyRatios.some(choice => choice === ratio)) return '1:1';
  if (model === grokImageModel && !grokImageRatios.some(choice => choice === ratio)) return '1:1';
  if (model === klingImageModel && !klingImageRatios.some(choice => choice === ratio)) return 'auto';
  // Pro could already be saved with an unsupported ratio while it was a placeholder.
  return model === 'nano-banana-pro' && !nanoBananaProAspectRatios.some(choice => choice === ratio)
    ? 'auto' : ratio;
}

export function savedComposerModelSettings(byModel: ImageComposerData['modelSettings'], model: ImagePromptModelId) {
  return byModel?.[model] ?? (model === 'nano-banana-2-1' ? byModel?.['nano-banana-2'] : undefined);
}

export function composerQuantityRange(data: SunburstNode['data']) {
  const selection = composerModelSelection(data);
  if (selection.autoSelect || !selection.modelIds.includes(klingImageModel)) return { min: 1, max: 20 };
  return klingImageQuantityRange(data.composer?.modelSettings?.[klingImageModel]?.mode);
}

export function composerKlingSettings(data: SunburstNode['data']) {
  const saved = savedComposerModelSettings(data.composer?.modelSettings, klingImageModel);
  return { resolution: saved?.resolution ?? defaultKlingImageSettings.resolution,
    mode: saved?.mode ?? defaultKlingImageSettings.mode, outputFormat: defaultKlingImageSettings.outputFormat };
}

export function composerSettings(data: SunburstNode['data']): {
  resolution: string; outputFormat: string; channel?: string; thinkingLevel?: string; background?: string; quality?: string; mode?: string;
} {
  const model = composerModelId(data);
  if (model === klingImageModel) return composerKlingSettings(data);
  const saved = savedComposerModelSettings(data.composer?.modelSettings, model);
  if (model === 'seedream-5-5') return { ...defaultSeedreamSettings, resolution: '2K', ...saved };
  if (model === 'nano-banana-3') return { resolution: '1K', thinkingLevel: 'medium', background: 'auto', ...saved,
    channel: nanoBanana3Choices.channel.find(value => value === saved?.channel) ?? nanoBanana3ExtModel,
    outputFormat: saved?.background === 'opaque' ? 'jpeg' : 'png' };
  if (model.startsWith('nano-banana')) return { ...defaultNanoBananaSettings, resolution: '1K', ...saved };
  return { quality: data.quality, background: data.background, outputFormat: data.outputFormat,
    resolution: data.resolution ?? sunburstSizePreset(data.size)?.resolution ?? '1K' };
}

// Toolbar and generation options write the same ratio and API size in one edit.
export function changeComposerSettings(data: SunburstNode['data'], change: Partial<ImageComposerData>, settings: Record<string, string> = {}) {
  const composer = { ...data.composer!, ...change };
  const model = change.selection?.modelIds[0] ?? composerModelId({ ...data, composer });
  const variant = gptImageVariants[model];
  const nextVariant = change.selection?.modelIds.map(id => gptImageVariants[id]).find(Boolean);
  const selectedVariant = nextVariant ? { variant: nextVariant } : {};
  const fixedChannel = gptImage25Channel(model, data.channelModel);
  const channelPatch = fixedChannel ? { provider: 'apimart' as const, channelModel: fixedChannel,
    ...sunburstProviderSettings(data, 'apimart', fixedChannel), ...(data.outputFormat === 'svg' ? { outputFormat: 'png' as const } : {}) }
    : change.selection && data.channelModel?.startsWith('gpt-image-2.5')
      ? { channelModel: isApimartExt(data.channelModel) ? 'gpt-image-2.6-ext' as const : 'gpt-image-2.6' as const } : {};
  const updated = { ...data, ...selectedVariant, ...channelPatch, composer };
  if (!variant) composer.modelSettings = {
    ...composer.modelSettings, [model]: { ...savedComposerModelSettings(composer.modelSettings, model), ...settings },
  };
  const { min, max } = composerQuantityRange(updated);
  composer.quantity = Math.max(min, Math.min(max, composer.quantity));
  if (change.ratio !== undefined) delete composer.followReferenceRatio;
  if (change.selection && !composerAspectRatios(updated).includes(composer.ratio)) composer.ratio = composerAspectRatios(updated)[0];
  if (!variant) return { ...selectedVariant, composer };
  if (change.ratio === undefined && settings.resolution === undefined && !change.selection) return { ...settings, composer };
  const next = { ...composerSettings(updated), ...settings };
  const usesApimart = composerChannel(updated) !== 'openai';
  // OpenAI accepts a pixel size, so choosing a tier from automatic sizing also
  // chooses an explicit square ratio. Keep the toolbar and request in sync.
  if (settings.resolution !== undefined && composer.ratio === 'auto' && !usesApimart) composer.ratio = '1:1';
  const ratio = composer.ratio;
  const resolution = next.resolution as SunburstResolution;
  const size = usesApimart ? ratio : ratio === 'auto' ? 'auto'
    : sunburstPresetSize(imageSizes[imageSizeLabels.indexOf(ratio)] ?? 'auto', resolution);
  return { ...settings, ...selectedVariant, ...channelPatch, size, resolution, composer };
}

export function changeComposerChannel(data: SunburstNode['data'], channel: SunburstChannel) {
  const provider: SunburstProvider = channel === 'openai' ? 'openai' : 'apimart';
  const channelModel = channel === 'openai' ? data.channelModel : channel;
  const converted = sunburstProviderSettings(data, provider, channelModel);
  if (channel !== 'openai' && data.outputFormat === 'svg') converted.outputFormat = 'png';
  const next = { ...data, ...converted, provider, channelModel };
  const previousRatio = data.composer!.ratio;
  const ratio = next.outputFormat !== 'gif' && composerAspectRatios(next).includes(previousRatio) ? previousRatio : 'auto';
  const patch = changeComposerSettings(next, { ratio });
  if (data.composer?.followReferenceRatio) patch.composer.followReferenceRatio = true;
  return { ...converted, provider, channelModel, ...patch };
}

// Keep the canvas node stable while adapting its settings to existing clients.
export function composerExecutionNode(node: ImageGeneratorNode): ImageGeneratorNode {
  if (node.type !== 'sunburst' || !node.data.composer) return node;
  const selection = composerModelSelection(node.data);
  const [model] = selection.modelIds;
  if (selection.autoSelect || !model || (selection.modelIds.length > 1 && (!selection.multiple || node.data.inpaint))) {
    throw new Error('请选择一个生成模型。');
  }
  const variant = gptImageVariants[model];
  const fixedChannel = gptImage25Channel(model, node.data.inpaint && node.data.inpaint.mode !== 'outpaint' ? 'gpt-image-2.5' : node.data.channelModel);
  if (variant) return { ...node, data: { ...node.data, ...(fixedChannel ? { provider: 'apimart' as const, channelModel: fixedChannel } : {}), variant, imageInputs: node.data.inpaint ? 1 : 16 } };
  if (node.data.inpaint) throw new Error('局部重绘需要选择 GPT Image 2.6 Sunburst 或 Flare。');
  if (model === klingImageModel || model === grokImageModel || model === midjourneyModel) return node;
  const settings = composerSettings(node.data);
  const common = { locked: node.data.locked, label: node.data.label, imageInputs: 16, results: node.data.results, activeResultId: node.data.activeResultId };
  if (model === 'seedream-5-5') return { ...node, type: 'seedream', data: {
    ...common, ...defaultSeedreamSettings, ...settings, size: node.data.composer.ratio,
  } } as SeedreamNode;
  if (model === 'nano-banana-3' || model === 'nano-banana-2-1' || model === 'nano-banana-pro') return { ...node, type: 'nano-banana', data: {
    ...common, ...(node.data.elementEdits && { elementEdits: node.data.elementEdits }), ...defaultNanoBananaSettings, outputFormat: settings.outputFormat,
    aspectRatio: composerAspectRatio(node.data), imageSize: settings.resolution,
    ...(model === 'nano-banana-3' ? { model: settings.channel, thinkingLevel: settings.thinkingLevel, background: settings.background } : {}),
    ...(model === 'nano-banana-pro' ? { model: nanoBananaProModel } : {}),
  } } as NanoBananaNode;
  throw new Error('请选择可用的生成模型。');
}
