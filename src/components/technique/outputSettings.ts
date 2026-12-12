import { isCanvasImageNode, isCanvasTextNode, isCanvasVideo, type AppNode } from '../../nodes/types.ts';
import type { TechniqueData } from '../../nodes/technique.ts';
import {
  changeComposerSettings,
  composerAspectRatio,
  composerAspectRatios,
  composerModelId,
  composerSettings,
} from '../../nodes/imageComposerSettings.ts';
import { imageQualityLabels, imageQualities } from '../../nodes/sunburst.ts';
import { nanoBanana3Choices } from '../../nodes/nanoBanana.ts';
import { midjourneyRanges, midjourneySettings } from '../../nodes/midjourney.ts';
import { videoCapabilities, videoModelId } from '../../nodes/apimartVideo.ts';
import type { ActionRange } from '../../nodes/actionNode/shared/range.ts';
import { kindName } from './model.ts';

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

type Setting = {
  label: string;
  value: string;
  choices: readonly string[];
  labels?: readonly string[];
  range?: ActionRange;
  patch: (value: string) => object;
};

function settingFor(node: AppNode, label: string): Setting | undefined {
  function selectRow(
    value: string,
    choices: readonly string[],
    patch: Setting['patch'],
    labels?: readonly string[]
  ) {
    return { label, value, choices, labels, patch };
  }

  if (isCanvasImageNode(node)) {
    const data = node.data;
    const settings = composerSettings(data);
    const model = composerModelId(data);
    const set = (key: string, value: string) =>
      changeComposerSettings(data, {}, {
        [key]: value,
        ...(key === 'background' && value === 'transparent' ? { outputFormat: 'png' } : {}),
      });

    if (label === '宽高比') {
      const ratios = composerAspectRatios(data);
      return selectRow(
        composerAspectRatio(data),
        ratios,
        (ratio) => changeComposerSettings(data, { ratio }),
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
      return {
        label,
        range,
        value: String(midjourneySettings(data.composer.modelSettings?.midjourney)[range.key]),
        choices: [],
        patch: (v) => set(range.key, v),
      };
    }
  }

  if (isCanvasTextNode(node)) {
    const c = node.data.textComposer;
    if (label === '推理强度') {
      const choices = ['low', 'medium', 'high', 'xhigh', 'max'] as const;
      return selectRow(
        c.reasoningEffort ?? 'medium',
        choices,
        (v) => ({ textComposer: { ...c, reasoningEffort: v } }),
        choices.map((v) => reasoningEffortLabels[v])
      );
    }
    if (label === '联网搜索') {
      const choices = ['false', 'true'] as const;
      return selectRow(
        String(!!c.webSearch),
        choices,
        (v) => ({ textComposer: { ...c, webSearch: v === 'true' } }),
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
        (ratio) => ({ videoComposer: { ...c, ratio } }),
        cap.ratios.map((ratio) => (ratio === 'auto' ? '自动' : ratio))
      );
    }
    if (label === '时长') {
      const seconds = Array.from({ length: cap.max - cap.min + 1 }, (_, i) => String(i + cap.min));
      return selectRow(
        String(c.seconds),
        seconds,
        (v) => ({ videoComposer: { ...c, seconds: Number(v) } }),
        seconds.map((v) => `${v} 秒`)
      );
    }
  }
}

export type OutputRow = Omit<Setting, 'patch' | 'value'> & {
  ids: string[];
  value: string | undefined;
  scope?: string;
};

export function outputSettings({ outputs, graph }: TechniqueData) {
  const nodes = new Map(graph.nodes.map((node) => [node.id, node]));
  const groups = outputs.map(({ id, name, kind, enabled }) => {
    const node = nodes.get(id);
    const rows: OutputRow[] = [];
    for (const label of enabled) {
      const setting = node && settingFor(node, label);
      if (!setting) continue;
      const { value, choices, labels, range } = setting;
      rows.push({ label, value, choices, labels, range, ids: [id] });
    }
    return { id, name, kind, rows };
  }).filter((group) => group.rows.length);

  // Keep image and video ratios independent. Only expose values every target accepts.
  const byField = new Map<string, { kind: keyof typeof kindName; rows: OutputRow[] }>();
  for (const { kind, rows } of groups) {
    for (const row of rows) {
      const key = kind + '/' + row.label;
      const field = byField.get(key);
      if (field) field.rows.push(row);
      else byField.set(key, { kind, rows: [row] });
    }
  }
  const shared: OutputRow[] = [];
  for (const { kind, rows } of byField.values()) {
    if (rows.length < 2) continue;
    const first = rows[0];
    const choices = first.choices.filter((v) => rows.every((row) => row.choices.includes(v)));
    if (!first.range && !choices.length) continue;
    const ids = rows.flatMap((row) => row.ids);
    shared.push({
      ...first,
      ids,
      choices,
      labels: first.labels && choices.map((v) => first.labels![first.choices.indexOf(v)]),
      value: rows.every((row) => row.value === first.value) ? first.value : undefined,
      scope: rows.length === groups.length ? undefined : kindName[kind] + ' × ' + rows.length,
    });
  }
  return { groups, shared };
}

// Resolve each patch against its own current node, even for a single bulk edit.
export function changeOutputSetting(data: TechniqueData, row: OutputRow, value: string) {
  const targets = new Set(data.outputs
    .filter((slot) => row.ids.includes(slot.id) && slot.enabled.includes(row.label))
    .map((slot) => slot.id));
  const nodes = data.graph.nodes.map((node) => {
    if (!targets.has(node.id)) return node;
    const setting = settingFor(node, row.label);
    if (!setting || setting.value === value || (!setting.range && !setting.choices.includes(value))) return node;
    return Object.assign({ ...node }, { data: { ...node.data, ...setting.patch(value) } });
  });
  return { ...data.graph, nodes };
}
