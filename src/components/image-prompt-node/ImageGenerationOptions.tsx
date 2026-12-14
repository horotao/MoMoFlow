import { NumberControl } from '../../nodes/actionNode/shared/NumberControl';
import { midjourneyCodeFields, midjourneyModel, midjourneyRanges, midjourneySettings, midjourneyVersions, normalizeMidjourneyCodes } from '../../nodes/midjourney';
import { consumerBatch } from '../../nodes/batch';
import { grokImageModel } from '../../nodes/grokImage.ts';
import { useContext, useRef, useState } from 'react';
import { HugeiconsIcon } from '@hugeicons/react';
import { PencilLineIcon } from '@hugeicons/core-free-icons';
import { useReactFlow, useStore } from '@xyflow/react';
import { CanvasHistoryContext } from '../useCanvasHistory';
import { resolveTextValue } from '../../nodes/textVariables';
import { isImageInputHandle } from '../../nodes/connectionRules';
import { imageComposerEstimate, imageEstimateLabel } from '../../nodes/imageComposerPricing';
import { routedEdges } from '../../nodes/router';
import { GenerationOptionsPanel } from './GenerationOptionsPanel';
import type { AppNode, SunburstNode } from '../../nodes/types';
import { changeComposerChannel, changeComposerSettings, composerAspectRatio, composerAspectRatios, composerChannel, composerModelId, composerModelSelection, composerSettings } from '../../nodes/imageComposerSettings';
import { isApimartExt, imageQualities, imageQualityLabels, sunburstChannels, sunburstChannelLabels, type SunburstChannel } from '../../nodes/sunburst';
import { seedreamChoices } from '../../nodes/seedream';
import { klingImageModel, klingImageModes, klingImageResolutions } from '../../nodes/klingImage';
import { nanoBanana3Choices, nanoBanana3ExtModel } from '../../nodes/nanoBanana.ts';
import { imagePromptGenerationAspectRatios } from './imagePromptAspectRatios';
import { defaultPinnedImageModelIds, gptImageVariants, gptImage25Channels, imagePromptModels, inpaintModels, type ImagePromptModelId } from './imagePromptModels';
import { MediaModelPicker } from '../../nodes/MediaModelPicker';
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

function MidjourneyCodeInput({ field, value, disabled, onChange }: {
  field: typeof midjourneyCodeFields[number]; value: string; disabled: boolean; onChange: (value: string) => void;
}) {
  const history = useContext(CanvasHistoryContext);
  const editButton = useRef<HTMLButtonElement>(null);
  const { label, key } = field;
  // Selecting another node can unmount the inspector before blur. Save as we
  // type, keeping the raw draft local for caret position and trailing spaces.
  const [draft, setDraft] = useState<{ initial: string; text: string }>();
  return <div className="generation-option-row"><span>{label}</span>
    {draft && !disabled ? <input className="generation-option-code" type="text" aria-label={label} autoFocus
      placeholder="多个 code 用空格分隔" autoComplete="off" autoCapitalize="off" spellCheck={false} value={draft.text}
      onFocus={history.endEditGroup}
      onChange={event => {
        const text = event.currentTarget.value;
        setDraft({ ...draft, text });
        const next = normalizeMidjourneyCodes(key, text);
        if (next !== value) onChange(next);
      }}
      onBlur={() => setDraft(undefined)}
      onKeyDown={event => {
        if (event.nativeEvent.isComposing || (event.key !== 'Enter' && event.key !== 'Escape')) return;
        event.preventDefault();
        if (event.key === 'Escape' && draft.initial !== value) onChange(draft.initial);
        event.currentTarget.blur();
        requestAnimationFrame(() => editButton.current?.focus({ preventScroll: true }));
      }} /> : <div className="generation-option-code-preview">
      {value && <span title={value}>{value}</span>}
      <button ref={editButton} type="button" aria-label={`编辑${label}`} disabled={disabled}
        onClick={() => setDraft({ initial: value, text: value })}>
        <HugeiconsIcon icon={PencilLineIcon} size={16} aria-hidden="true" />
      </button>
    </div>}
  </div>;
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
  const [pinned, setPinned] = useState<ImagePromptModelId[]>(() => [...defaultPinnedImageModelIds]);
  const locked = Boolean(data.locked || (data.lessonPreset && !data.results?.length));
  if (!data?.composer) return null;
  const composer = data.composer;
  const selection = composerModelSelection(data);
  const modelId = composerModelId(data);
  const model = imagePromptModels.find(item => item.id === modelId);
  const settings = composerSettings(data);
  const seedream = modelId === 'seedream-5-5';
  const nano3 = modelId === 'nano-banana-3';
  const nano = modelId.startsWith('nano-banana');
  const nanoExt = nano3 && settings.channel === nanoBanana3ExtModel;
  const mj = modelId === midjourneyModel ? midjourneySettings(composer.modelSettings?.midjourney) : undefined;
  const grok = modelId === grokImageModel;
  const kling = modelId === klingImageModel;
  const channel = composerChannel(data);
  const gpt25 = channel.startsWith('gpt-image-2.5');
  const prompts = (batchPrompts ?? [prompt]).map(value => value ?? prompt ?? composer.prompt);
  const estimate = imageComposerEstimate(data, prompts, referenceCount);
  const hasUsd = estimate?.usd !== undefined;
  const creditTip = selection.modelIds.includes('nano-banana-3')
    ? '按 APIMart 黄金价估算。Nano Banana 3 每次按一张输出预估。标准版计入提示词和参考图，按实际 Token 结算。EXT 按分辨率和实际输出张数结算。'
    : '按 APIMart 黄金价和本次生成参数估算。按 token 计费的模型以实际用量结算。';
  const costTip = !hasUsd ? creditTip : estimate.credits !== undefined
    ? 'OpenAI 官方费用按美元估算，APIMart 用量按积分估算。各渠道分别结算。'
    : estimate.usd === null ? 'OpenAI 官方按实际用量以美元结算，当前设置无法提前估算费用。'
    : '按 OpenAI 官方美元定价估算，包含提示词、参考图和图像输出的预计费用。实际费用以 OpenAI 账单为准。';
  const showBackground = nano3 || !nano && !kling && !mj && !grok && (seedream || !isApimartExt(channel));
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
      [key]: value, ...(!nano3 && key === 'background' && value === 'transparent' && !(svgAvailable && settings.outputFormat === 'svg') ? { outputFormat: 'png' } : {}),
    }));
  }
  return <GenerationOptionsPanel className={className}>
      <MediaModelPicker appearance="inspector" label="选择生成模型" menuLabel="选择图像模型"
        name={selection.autoSelect ? '自动选择模型' : selection.modelIds.length > 1 ? `${selection.modelIds.length} 个模型` : model?.name ?? '自动选择模型'}
        brand={model?.brand ?? 'openai'} models={inpaintOnly ? inpaintModels : imagePromptModels}
        singleSelection={inpaintOnly} selection={selection} disabled={locked}
        pinned={pinned} onPinnedChange={setPinned}
        onChange={selection => edit(changeComposerSettings(data, { selection }))} />
      {nano3 && <div className="generation-option-row"><span>渠道商</span><GenerationOptionSelect label="渠道商" value={settings.channel ?? nanoBanana3ExtModel}
        choices={nanoBanana3Choices.channel} labels={['APIMart 标准', 'APIMart EXT']} disabled={locked}
        onChange={value => setSetting('channel', value)} /></div>}
      {!inpaintOnly && gptImageVariants[modelId] && <div className="generation-option-row"><span>渠道商</span><GenerationOptionSelect label="渠道商" value={channel}
        choices={gpt25 ? gptImage25Channels : sunburstChannels} labels={(gpt25 ? gptImage25Channels : sunburstChannels).map(value => sunburstChannelLabels[value])} disabled={locked}
        onChange={value => edit(changeComposerChannel(data, value as SunburstChannel))} /></div>}
      {mj && <div className="generation-option-row"><span>版本</span>
        <GenerationOptionSelect label="版本" value={mj.version} choices={midjourneyVersions}
          labels={midjourneyVersions.map(version => 'v' + version)} disabled={locked} onChange={value => setSetting('version', value)} /></div>}
      <div className="generation-option-row"><span>画面比例</span><GenerationOptionSelect key={`ratio-${modelId}`} label="画面比例" value={composerAspectRatio(data)} choices={ratios}
        labels={ratios.map(value => value === 'auto' ? '自动' : value)} disabled={locked}
        onChange={ratio => edit(changeComposerSettings(data, { ratio }))} /></div>
      {mj && midjourneyCodeFields.map(field => <MidjourneyCodeInput key={field.key} field={field} value={mj[field.key]}
        disabled={locked} onChange={value => setSetting(field.key, value)} />)}
      {nano3 && <div className="generation-option-row"><span>思考等级</span><GenerationOptionSelect label="思考等级" value={settings.thinkingLevel ?? 'medium'}
        choices={nanoBanana3Choices.thinkingLevel} labels={['最低', '中等', '高']} disabled={locked} onChange={value => setSetting('thinkingLevel', value)} /></div>}
      {mj && <fieldset className="generation-ranges" disabled={locked}>
        {midjourneyRanges.map(field => <NumberControl key={field.key} field={field} value={mj[field.key]}
          change={value => setSetting(field.key, String(value))} />)}
      </fieldset>}
      {!mj && !grok && <div className="generation-option-row"><span>分辨率{automaticSize && <ImagePromptInfoTip label="自动分辨率说明">OpenAI 自动比例下，选择分辨率会将画面比例设为 1:1。也可以先选择其他画面比例。</ImagePromptInfoTip>}</span><GenerationOptionSelect key={`resolution-${modelId}`} label="分辨率" value={automaticSize ? 'auto' : settings.resolution}
        choices={nano3 ? nanoBanana3Choices.resolution : automaticSize ? ['auto', '1K', '2K', '4K'] : seedream ? seedreamChoices.resolution : kling ? klingImageResolutions : ['1K', '2K', '4K']}
        labels={automaticSize ? ['自动', '1K', '2K', '4K'] : undefined} disabled={locked}
        onChange={value => { if (value !== 'auto') setSetting('resolution', value); }} /></div>}
      {showBackground && <div className="generation-option-row"><span>背景{nano3 && <ImagePromptInfoTip label="分层输出说明">{nanoExt
        ? '分层时请选择自动背景，在提示词中要求分别输出背景和每个前景物体。使用 PNG 保留透明通道，按实际输出张数计费。每张参考图最多 10 MB。'
        : '透明背景输出 PNG，不透明背景输出 JPEG。分层时可在提示词中写“请分别输出完整背景和每个前景物体，每个物体单独一张透明底图，保持原位置”。一次任务可能返回多张图，每张按实际用量计费。'}</ImagePromptInfoTip>}</span><GenerationOptionSelect label="背景" value={settings.background ?? 'auto'}
        choices={['auto', 'transparent', 'opaque']} labels={['自动', '透明', '不透明']} disabled={locked} onChange={value => setSetting('background', value)} /></div>}
      {!seedream && !nano && !kling && !mj && !grok && <div className="generation-option-row"><span>画质</span><GenerationOptionSelect label="画质" value={settings.quality ?? 'medium'}
        choices={imageQualities} labels={imageQualities.map(value => imageQualityLabels[value])} disabled={locked} onChange={value => setSetting('quality', value)} /></div>}
      {kling && <div className="generation-option-row"><span>生成模式<ImagePromptInfoTip label="Kling 生成模式说明">普通生成支持 1–9 张。关联组图支持 2–4 张，张数在节点生成按钮旁调整。</ImagePromptInfoTip></span>
        <GenerationOptionSelect label="生成模式" value={settings.mode ?? 'standard'} choices={klingImageModes} labels={['普通生成', '关联组图']}
          disabled={locked} onChange={value => setSetting('mode', value)} /></div>}
      {!nano3 && !mj && !grok && <div className="generation-option-row"><span>输出格式</span><GenerationOptionSelect label="输出格式" value={settings.outputFormat}
        choices={formats} labels={formats.map(format => format.toUpperCase())}
        disabled={locked} onChange={value => setSetting('outputFormat', value)} /></div>}
      {data.lessonPreset ? <div className="generation-options-cost"><span>课程预设</span><span>不消耗积分</span></div> : <div className="generation-options-cost">
        <span>{hasUsd ? '预计费用' : '预计用量'}<ImagePromptInfoTip label="生成费用">{costTip}</ImagePromptInfoTip></span>
        <span aria-live="polite">{(estimate && imageEstimateLabel(estimate)) ?? '待确定'}</span>
      </div>}
  </GenerationOptionsPanel>;
}
