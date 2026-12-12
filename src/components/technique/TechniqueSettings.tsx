import { useReactFlow } from '@xyflow/react';
import { isCanvasImageNode, isCanvasTextNode, isCanvasVideo, type AppNode } from '../../nodes/types';
import { isTechnique } from '../../nodes/technique';
import {
  changeComposerSettings,
  composerAspectRatio,
  composerAspectRatios,
  composerModelId,
  composerSettings,
} from '../../nodes/imageComposerSettings';
import { imageQualityLabels, imageQualities } from '../../nodes/sunburst';
import { nanoBanana3Choices } from '../../nodes/nanoBanana';
import { midjourneyRanges, midjourneySettings } from '../../nodes/midjourney';
import { videoCapabilities, videoModelId } from '../../nodes/apimartVideo';
import { NumberControl } from '../../nodes/actionNode/shared/NumberControl';
import { GenerationOptionSelect } from '../image-prompt-node/GenerationOptionSelect';
import type { Slot } from './model';

const thinkingLevelLabels: Record<string, string> = {
  minimal: '最低',
  medium: '中等',
  high: '高',
};

const reasoningEffortLabels: Record<string, string> = {
  low: '低',
  medium: '中',
  high: '高',
  xhigh: '超高',
  max: '最高',
};

const backgroundLabels: Record<string, string> = {
  auto: '自动',
  transparent: '透明',
  opaque: '不透明',
};

const booleanLabels: Record<string, string> = {
  true: '开启',
  false: '关闭',
};

function renderSettingRow(node: AppNode, label: string, disabled: boolean, patch: (data: object) => void) {
  function selectRow(
    value: string,
    choices: readonly string[],
    onChange: (next: string) => void,
    labels?: readonly string[]
  ) {
    return (
      <div className="generation-option-row" key={label}>
        <span>{label}</span>
        <GenerationOptionSelect
          label={label}
          value={value}
          choices={choices}
          labels={labels}
          disabled={disabled}
          onChange={onChange}
        />
      </div>
    );
  }

  if (isCanvasImageNode(node)) {
    const data = node.data;
    const settings = composerSettings(data);
    const model = composerModelId(data);
    const set = (key: string, value: string) =>
      patch(
        changeComposerSettings(
          data,
          {},
          { [key]: value, ...(key === 'background' && value === 'transparent' ? { outputFormat: 'png' } : {}) }
        )
      );

    if (label === '宽高比') {
      const ratios = composerAspectRatios(data);
      return selectRow(
        composerAspectRatio(data),
        ratios,
        (ratio) => patch(changeComposerSettings(data, { ratio })),
        ratios.map((ratio) => (ratio === 'auto' ? '自动' : ratio))
      );
    }
    if (label === '分辨率') {
      const resolutions = model === 'nano-banana-3' ? nanoBanana3Choices.resolution : (['1K', '2K', '4K'] as const);
      return selectRow(settings.resolution, resolutions, (v) => set('resolution', v));
    }
    if (label === '质量') {
      return selectRow(
        settings.quality ?? 'medium',
        imageQualities,
        (v) => set('quality', v),
        imageQualities.map((v) => imageQualityLabels[v])
      );
    }
    if (label === '背景') {
      const choices = ['auto', 'transparent', 'opaque'] as const;
      return selectRow(
        settings.background ?? 'auto',
        choices,
        (v) => set('background', v),
        choices.map((v) => backgroundLabels[v])
      );
    }
    if (label === '输出格式') {
      const choices = settings.background === 'transparent' ? (['png'] as const) : (['png', 'jpeg'] as const);
      return selectRow(
        settings.outputFormat,
        choices,
        (v) => set('outputFormat', v),
        choices.map((v) => v.toUpperCase())
      );
    }
    if (label === '思考') {
      return selectRow(
        settings.thinkingLevel ?? 'medium',
        nanoBanana3Choices.thinkingLevel,
        (v) => set('thinkingLevel', v),
        nanoBanana3Choices.thinkingLevel.map((v) => thinkingLevelLabels[v] ?? v)
      );
    }
    const range = midjourneyRanges.find(
      (r) => r.key === ({ 风格化: 'stylize', 多样性: 'chaos', 怪异度: 'weird' } as Record<string, string>)[label]
    );
    if (range) {
      return (
        <div className="generation-ranges tb-setting-range" key={label}>
          <NumberControl
            field={range}
            value={midjourneySettings(data.composer.modelSettings?.midjourney)[range.key]}
            change={(v) => set(range.key, String(v))}
          />
        </div>
      );
    }
  }

  if (isCanvasTextNode(node)) {
    const c = node.data.textComposer;
    if (label === '推理强度') {
      const choices = ['low', 'medium', 'high', 'xhigh', 'max'] as const;
      return selectRow(
        c.reasoningEffort ?? 'medium',
        choices,
        (v) => patch({ textComposer: { ...c, reasoningEffort: v } }),
        choices.map((v) => reasoningEffortLabels[v])
      );
    }
    if (label === '联网搜索') {
      const choices = ['false', 'true'] as const;
      return selectRow(
        String(!!c.webSearch),
        choices,
        (v) => patch({ textComposer: { ...c, webSearch: v === 'true' } }),
        choices.map((v) => booleanLabels[v])
      );
    }
  }

  if (isCanvasVideo(node) && node.data.videoComposer) {
    const c = node.data.videoComposer;
    const cap = videoCapabilities[videoModelId(c)];
    if (label === '宽高比') {
      return selectRow(
        c.ratio,
        cap.ratios,
        (ratio) => patch({ videoComposer: { ...c, ratio } }),
        cap.ratios.map((ratio) => (ratio === 'auto' ? '自动' : ratio))
      );
    }
    if (label === '时长') {
      const seconds = Array.from({ length: cap.max - cap.min + 1 }, (_, i) => String(i + cap.min));
      return selectRow(
        String(c.seconds),
        seconds,
        (v) => patch({ videoComposer: { ...c, seconds: Number(v) } }),
        seconds.map((v) => `${v} 秒`)
      );
    }
  }

  return null;
}

export function TechniqueSettings({
  id,
  node,
  slot,
  disabled,
}: {
  id: string;
  node?: AppNode;
  slot: Slot;
  disabled: boolean;
}) {
  const { updateNodeData } = useReactFlow<AppNode>();
  if (!node || !slot.enabled.length) return null;
  const patch = (change: object) =>
    updateNodeData(id, (current) => {
      if (!isTechnique(current)) return {};
      const graph = current.data.graph;
      return {
        graph: {
          ...graph,
          nodes: graph.nodes.map((n) =>
            n.id === node.id ? Object.assign({ ...n }, { data: { ...n.data, ...change } }) : n
          ),
        },
      };
    });
  return (
    <fieldset className="tb-runtime-settings nodrag nopan" aria-label={slot.name} disabled={disabled}>
      {slot.enabled.map((label) => renderSettingRow(node, label, disabled, patch))}
    </fieldset>
  );
}
