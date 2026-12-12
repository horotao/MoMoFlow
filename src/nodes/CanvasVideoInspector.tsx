import { creditLabel } from './mediaCredits';
import { useState, type ComponentProps } from 'react';
import { ImagePromptIcon } from '../components/image-prompt-node/ImagePromptIcon';
import { ImagePromptInfoTip } from '../components/image-prompt-node/ImagePromptInfoTip';
import { GenerationOptionsPanel } from '../components/image-prompt-node/GenerationOptionsPanel';
import { GenerationOptionSelect } from '../components/image-prompt-node/GenerationOptionSelect';
import { MediaInformationCard } from '../components/image-prompt-node/MediaInformationCard';
import { imageDateLabel, imageSizeLabel } from './imageMetadata';
import { downloadAsset, videoTimeLabel } from './fileMedia';
import { VideoModelPicker } from './VideoModelPicker';
import { magiOutputRatios, videoCapabilities, videoOptions, videoOutputSeconds, type VideoOptions, type VideoMode } from './apimartVideo';
import { videoStopNotice } from './apimartVideoClient';
import type { CanvasVideo, VideoComposer } from './types';
import './CanvasVideoInspector.css';

const modeLabels: Record<VideoMode, string> = {
  auto: 'Auto', reference: '参考生视频', first: '首帧', 'first-last': '首尾帧', last: '尾帧', edit: '视频编辑', extend: '视频延长',
};

function OptionRow(props: ComponentProps<typeof GenerationOptionSelect>) {
  return <div className="generation-option-row">
    <span>{props.label}</span>
    <GenerationOptionSelect {...props} />
  </div>;
}

type VideoSettingsProps = {
  estimatedCredits?: number; composer: VideoComposer; disabled: boolean; followsInputRatio: boolean; onEdit: (change: Partial<VideoComposer>) => void;
};

function VideoGenerationOptions({ estimatedCredits, composer, onEdit, disabled, followsInputRatio }: VideoSettingsProps) {
  const model = composer.model;
  const cap = videoCapabilities[model];
  const options = videoOptions(composer);
  const hasGenerationModes = model === 'seedance' || model === 'happywan';
  const duration = videoOutputSeconds(composer);
  const ratios = model === 'magi' && !followsInputRatio ? magiOutputRatios : cap.ratios;
  const seconds = Array.from({ length: cap.max - cap.min + 1 }, (_, index) => String(cap.min + index));
  if (hasGenerationModes) seconds.unshift('-1');
  function edit(change: Partial<VideoOptions>) {
    onEdit({ modelOptions: { ...composer.modelOptions, [model]: { ...options, ...change } } });
  }
  function toggle(label: string, key: 'generateAudio' | 'keepAudio', fallback = false) {
    return <OptionRow label={label} value={(options[key] ?? fallback) ? 'on' : 'off'}
      choices={['off', 'on']} labels={['关闭', '开启']} disabled={disabled} onChange={value => edit({ [key]: value === 'on' })} />;
  }

  return <GenerationOptionsPanel className="video-generation-options">
    <VideoModelPicker appearance="inspector" composer={composer} disabled={disabled} onEdit={onEdit} />
    {hasGenerationModes && <OptionRow label="生成模式" value={options.mode ?? 'auto'}
      choices={cap.modes} labels={cap.modes.map(mode => model === 'happywan' && mode === 'auto' ? '文本或参考素材' : modeLabels[mode])}
      disabled={disabled} onChange={mode => edit({ mode: mode as VideoMode })} />}
    {!hasGenerationModes && cap.modes.some(mode => mode === 'first-last') && <OptionRow label="图片模式" value={options.imageMode ?? 'auto'}
      choices={['auto', 'first-last']} labels={model === 'magi' ? ['参考素材', '首尾帧'] : ['Auto', '首尾帧']} disabled={disabled}
      onChange={value => edit({ imageMode: value === 'first-last' ? 'first-last' : 'auto' })} />}
    <OptionRow label="画面比例" value={followsInputRatio ? 'auto' : composer.ratio} choices={ratios}
      labels={ratios.map(ratio => ratio === 'auto' ? 'Auto' : ratio)} disabled={disabled || followsInputRatio}
      onChange={ratio => onEdit({ ratio })} />
    <OptionRow label="分辨率" value={options.resolution ?? cap.resolutions[0]} choices={cap.resolutions}
      disabled={disabled || model === 'magi'} onChange={resolution => edit({ resolution })} />
    <OptionRow label="时长" value={String(duration)} choices={seconds}
      labels={seconds.map(value => value === '-1' ? '自动' : value + ' 秒')}
      disabled={disabled || options.mode === 'edit'} onChange={value => onEdit({ seconds: Number(value) })} />
    {(model === 'seedance' || model === 'magi' || model === 'happywan') && toggle('生成声音', 'generateAudio', true)}
    {model === 'kling' && toggle('保留参考视频原声', 'keepAudio')}
    <div className="generation-options-cost"><span>{model === 'happywan' ? '费用' : duration === -1 ? '预计预扣' : '预计用量'}<ImagePromptInfoTip label="视频生成费用">{`生成会使用 APIMart 额度。${videoStopNotice}`}</ImagePromptInfoTip></span>
      <span aria-live="polite">{model === 'happywan' ? '按实际用量结算' : estimatedCredits === undefined ? '等待参考素材' : creditLabel(estimatedCredits)}</span></div>
    {model === 'seedance' && duration === -1 && <p className="video-cost-note">自动时长按 30 秒预扣，完成后按实际用量结算。</p>}
  </GenerationOptionsPanel>;
}

export function CanvasVideoInspector({ data, estimatedCredits, composer, onEdit, busy, followsInputRatio }: {
  data: CanvasVideo['data']; estimatedCredits?: number; composer?: VideoComposer; onEdit: VideoSettingsProps['onEdit']; busy: boolean; followsInputRatio: boolean;
}) {
  const [downloadError, setDownloadError] = useState('');
  const asset = data.asset;
  const disabled = busy || Boolean(data.locked);
  const rows = asset ? [
    ...(composer && asset.taskCredits !== undefined ? [['本次任务用量', creditLabel(asset.taskCredits)]] : []),
    ['格式', asset.mimeType === 'video/quicktime' || /\.mov$/i.test(asset.name) ? 'MOV' : 'MP4'],
    ['大小', imageSizeLabel(asset.size)],
    ['分辨率', asset.width && asset.height ? `${asset.width} × ${asset.height}` : '—'],
    ['时长', asset.duration !== undefined && Number.isFinite(asset.duration) ? videoTimeLabel(asset.duration) : '—'],
    ['创建时间', imageDateLabel(asset.createdAt)],
  ] : [];
  return <aside aria-label="视频检查器" className="image-inspector nodrag nopan nowheel"
    onPointerDown={e => e.stopPropagation()} onWheel={e => e.stopPropagation()} onDoubleClick={e => e.stopPropagation()}>
    <MediaInformationCard label="视频信息" name={asset?.name || data.label} rows={rows}>
      <footer>
        <button type="button" disabled aria-label="放大视频（预留）" title="放大视频（预留）"><ImagePromptIcon name="metadata-upscale" /></button>
        <button type="button" disabled aria-label="移除背景（预留）" title="移除背景（预留）"><ImagePromptIcon name="metadata-remove-background" /></button>
        <button type="button" disabled className="image-information-more" aria-label="更多视频操作（预留）" title="更多视频操作（预留）"><ImagePromptIcon name="metadata-more" /></button>
      </footer>
      {data.lastFrame && <footer><button type="button" className="video-inspector-import" onClick={() => {
        setDownloadError('');
        if (data.lastFrame) void downloadAsset(data.lastFrame).catch(() => setDownloadError('尾帧下载失败。'));
      }}>下载尾帧</button>{downloadError && <span role="alert">{downloadError}</span>}</footer>}
    </MediaInformationCard>
    {composer && <VideoGenerationOptions estimatedCredits={estimatedCredits} composer={composer} disabled={disabled} followsInputRatio={followsInputRatio} onEdit={onEdit} />}
  </aside>;
}
