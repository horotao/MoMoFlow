import { NumberControl } from '../../nodes/actionNode/shared/NumberControl';
import { midjourneyModel, midjourneyRanges, midjourneySettings, midjourneyVersions } from '../../nodes/midjourney';
import { consumerBatch } from '../../nodes/batch';
import { grokImageModel } from '../../nodes/grokImage.ts';
import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { useReactFlow, useStore } from '@xyflow/react';
import { resolveTextValue } from '../../nodes/textVariables';
import { isImageInputHandle } from '../../nodes/connectionRules';
import { imageComposerCredits } from '../../nodes/imageComposerPricing';
import { routedEdges } from '../../nodes/router';
import { creditLabel } from '../../nodes/mediaCredits';
import { GenerationOptionsPanel } from './GenerationOptionsPanel';
import type { AppNode, SunburstNode } from '../../nodes/types';
import { changeComposerChannel, changeComposerSettings, composerAspectRatio, composerAspectRatios, composerChannel, composerModelId, composerModelSelection, composerSettings } from '../../nodes/imageComposerSettings';
import { isApimartExt, imageQualities, imageQualityLabels, sunburstChannels, sunburstChannelLabels, type SunburstChannel } from '../../nodes/sunburst';
import { seedreamChoices } from '../../nodes/seedream';
import { klingImageModel, klingImageModes, klingImageResolutions } from '../../nodes/klingImage';
import { imagePromptGenerationAspectRatios } from './imagePromptAspectRatios';
import { defaultPinnedImageModelIds, gptImageVariants, gptImage25Channels, imagePromptModels, inpaintModels, type ImagePromptModelId } from './imagePromptModels';
import { ImagePromptModelBrand, ImagePromptModelMenu } from './ImagePromptModelMenu';
import { ImagePromptIcon } from './ImagePromptIcon';
import { ImagePromptInfoTip } from './ImagePromptInfoTip';
import { GenerationOptionSelect } from './GenerationOptionSelect';
import { sunburstPreset } from '../imageNodePresets';
import './image-generation-options.css';

export function ImageGenerationOptions() {
  const selectedId = useStore(state => {
    const selected = state.nodes.filter(node => node.selected);
    return selected.length === 1 && selected[0].type === 'sunburst' && selected[0].data.composer
      && selected[0].data.imageSource !== 'imported' ? selected[0].id : null;
  });
  return selectedId ? <GenerationOptions key={selectedId} nodeId={selectedId} /> : null;
}

function GenerationOptions({ nodeId }: { nodeId: string }) {
  const data = useStore(state => state.nodeLookup.get(nodeId)?.data) as SunburstNode['data'] | undefined;
  const upstreamPrompt = useStore(state => {
    const edge = routedEdges(state.edges).find(edge => edge.target === nodeId && edge.targetHandle === 'prompt');
    return edge ? resolveTextValue(edge.source, state.nodes as AppNode[], state.edges) : undefined;
  });
  const batchPrompts = useStore(state => consumerBatch(nodeId, { nodes: state.nodes as AppNode[], edges: routedEdges(state.edges) })?.entries
    .map(entry => entry.item && 'text' in entry.item ? entry.item.text : undefined), (a, b) => a === b || Boolean(a && b && a.length === b.length && a.every((v, i) => v === b[i])));
  const referenceCount = useStore(state => routedEdges(state.edges).filter(edge => edge.target === nodeId && isImageInputHandle(edge.targetHandle)).length);
  const { updateNodeData } = useReactFlow<AppNode>();
  if (!data?.composer) return null;
  return <ImageGenerationSettings data={data} batchPrompts={batchPrompts} prompt={data.inpaint ? undefined : upstreamPrompt} referenceCount={data.inpaint ? 1 : referenceCount} inpaintOnly={Boolean(data.inpaint)} onChange={patch => {
    if (!data.inpaint) sunburstPreset.remember({ ...data, ...patch });
    updateNodeData(nodeId, patch);
  }} />;
}

export function ImageGenerationSettings({ data, onChange, inpaintOnly = false, prompt, batchPrompts, referenceCount = 0, className }: {
  data: SunburstNode['data'];
  onChange: (patch: Partial<SunburstNode['data']>) => void;
  inpaintOnly?: boolean;
  className?: string;
  prompt?: string;
  referenceCount?: number;
  batchPrompts?: (string | undefined)[];
}) {
  const [modelOpen, setModelOpen] = useState(false);
  const [pinned, setPinned] = useState<ImagePromptModelId[]>(() => [...defaultPinnedImageModelIds]);
  const trigger = useRef<HTMLButtonElement>(null);
  const id = useId();
  const locked = Boolean(data.locked || (data.lessonPreset && !data.results?.length));
  useEffect(() => { if (locked) setModelOpen(false); }, [locked]);
  const closeModel = useCallback((restoreFocus = false) => {
    setModelOpen(false);
    if (restoreFocus) trigger.current?.focus({ preventScroll: true });
  }, []);
  if (!data?.composer) return null;
  const composer = data.composer;
  const selection = composerModelSelection(data);
  const modelId = composerModelId(data);
  const model = imagePromptModels.find(item => item.id === modelId);
  const settings = composerSettings(data);
  const seedream = modelId === 'seedream-5-5';
  const nano = modelId.startsWith('nano-banana');
  const mj = modelId === midjourneyModel ? midjourneySettings(composer.modelSettings?.midjourney) : undefined;
  const grok = modelId === grokImageModel;
  const kling = modelId === klingImageModel;
  const channel = composerChannel(data);
  const gpt25 = channel.startsWith('gpt-image-2.5');
  const prompts = (batchPrompts ?? [prompt]).map(value => value ?? prompt ?? composer.prompt);
  const estimate = imageComposerCredits(data, prompts, referenceCount);
  const showBackground = !nano && !kling && !mj && !grok && (seedream || !isApimartExt(channel));
  const transparent = showBackground && settings.background === 'transparent';
  const svgAvailable = channel === 'openai' && !inpaintOnly
    && (modelId === 'gpt-image-2-6' || modelId === 'gpt-image-2-6-flare');
  const formats = transparent || kling ? ['png'] : ['png', 'jpeg'];
  if (svgAvailable) formats.push('svg');
  const automaticSize = Boolean(gptImageVariants[modelId]) && channel === 'openai' && composer.ratio === 'auto';
  const supportedRatios = composerAspectRatios(data);
  const ratios = imagePromptGenerationAspectRatios.filter(ratio => supportedRatios.includes(ratio));
  function edit(patch: Partial<SunburstNode['data']>) {
    if (!locked) onChange(patch);
  }
  function setSetting(key: string, value: string) {
    edit(changeComposerSettings(data, {}, {
      [key]: value, ...(key === 'background' && value === 'transparent' && !(svgAvailable && settings.outputFormat === 'svg') ? { outputFormat: 'png' } : {}),
    }));
  }
  return <GenerationOptionsPanel className={className} onCollapse={() => setModelOpen(false)}>
      <button ref={trigger} type="button" className="generation-options-model" disabled={locked}
        aria-label={`选择生成模型：${model?.name ?? '自动选择模型'}`} aria-haspopup="dialog" aria-expanded={modelOpen && !locked}
        onClick={() => setModelOpen(!modelOpen)}>
        <ImagePromptModelBrand brand={model?.brand ?? 'openai'} /><span>{selection.autoSelect ? '自动选择模型'
          : selection.modelIds.length > 1 ? `${selection.modelIds.length} 个模型` : model?.name}</span><ImagePromptIcon name="chevron" />
      </button>
      {modelOpen && !locked && <ImagePromptModelMenu models={inpaintOnly ? inpaintModels : imagePromptModels} singleSelection={inpaintOnly}
        id={`${id}-models`} anchor={trigger} selection={selection}
        pinned={pinned} onPinnedChange={setPinned} onClose={closeModel}
        onChange={selection => edit(changeComposerSettings(data, { selection }))} />}
      {!inpaintOnly && gptImageVariants[modelId] && <div className="generation-option-row"><span>渠道商</span><GenerationOptionSelect label="渠道商" value={channel}
        choices={gpt25 ? gptImage25Channels : sunburstChannels} labels={(gpt25 ? gptImage25Channels : sunburstChannels).map(value => sunburstChannelLabels[value])} disabled={locked}
        onChange={value => edit(changeComposerChannel(data, value as SunburstChannel))} /></div>}
      {mj && <div className="generation-option-row"><span>版本</span>
        <GenerationOptionSelect label="版本" value={mj.version} choices={midjourneyVersions}
          labels={midjourneyVersions.map(version => 'v' + version)} disabled={locked} onChange={value => setSetting('version', value)} /></div>}
      <div className="generation-option-row"><span>画面比例</span><GenerationOptionSelect key={`ratio-${modelId}`} label="画面比例" value={composerAspectRatio(data)} choices={ratios}
        labels={ratios.map(value => value === 'auto' ? '自动' : value)} disabled={locked}
        onChange={ratio => edit(changeComposerSettings(data, { ratio }))} /></div>
      {mj && <fieldset className="generation-ranges" disabled={locked}>
        {midjourneyRanges.map(field => <NumberControl key={field.key} field={field} value={mj[field.key]}
          change={value => setSetting(field.key, String(value))} />)}
      </fieldset>}
      {!mj && !grok && <div className="generation-option-row"><span>分辨率{automaticSize && <ImagePromptInfoTip label="自动分辨率说明">OpenAI 自动比例下，选择分辨率会将画面比例设为 1:1。也可以先选择其他画面比例。</ImagePromptInfoTip>}</span><GenerationOptionSelect key={`resolution-${modelId}`} label="分辨率" value={automaticSize ? 'auto' : settings.resolution}
        choices={automaticSize ? ['auto', '1K', '2K', '4K'] : seedream ? seedreamChoices.resolution : kling ? klingImageResolutions : ['1K', '2K', '4K']}
        labels={automaticSize ? ['自动', '1K', '2K', '4K'] : undefined} disabled={locked}
        onChange={value => { if (value !== 'auto') setSetting('resolution', value); }} /></div>}
      {showBackground && <div className="generation-option-row"><span>背景</span><GenerationOptionSelect label="背景" value={settings.background ?? 'auto'}
        choices={['auto', 'transparent', 'opaque']} labels={['自动', '透明', '不透明']} disabled={locked} onChange={value => setSetting('background', value)} /></div>}
      {!seedream && !nano && !kling && !mj && !grok && <div className="generation-option-row"><span>画质</span><GenerationOptionSelect label="画质" value={settings.quality ?? 'medium'}
        choices={imageQualities} labels={imageQualities.map(value => imageQualityLabels[value])} disabled={locked} onChange={value => setSetting('quality', value)} /></div>}
      {kling && <div className="generation-option-row"><span>生成模式<ImagePromptInfoTip label="Kling 生成模式说明">普通生成支持 1–9 张。关联组图支持 2–4 张，张数在节点生成按钮旁调整。</ImagePromptInfoTip></span>
        <GenerationOptionSelect label="生成模式" value={settings.mode ?? 'standard'} choices={klingImageModes} labels={['普通生成', '关联组图']}
          disabled={locked} onChange={value => setSetting('mode', value)} /></div>}
      {!mj && !grok && <div className="generation-option-row"><span>输出格式</span><GenerationOptionSelect label="输出格式" value={settings.outputFormat}
        choices={formats} labels={formats.map(format => format.toUpperCase())}
        disabled={locked} onChange={value => setSetting('outputFormat', value)} /></div>}
      {data.lessonPreset ? <div className="generation-options-cost"><span>课程预设</span><span>不消耗积分</span></div> : <div className="generation-options-cost">
        <span>预计用量<ImagePromptInfoTip label="生成费用">按 APIMart 黄金价和本次生成参数估算。按 token 计费的模型以实际用量结算。</ImagePromptInfoTip></span>
        <span aria-live="polite">{estimate === undefined ? '待确定' : creditLabel(estimate)}</span>
      </div>}
  </GenerationOptionsPanel>;
}
