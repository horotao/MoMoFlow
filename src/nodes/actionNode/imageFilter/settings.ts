import { snap } from '../shared/range.ts';

const presets = {
  grayscale: '灰度',
  sepia: '棕褐色',
  invert: '反相',
  bw: '黑白',
  posterize: '色阶简化',
  solarize: '曝光反转',
  duotone: '双色调',
  clarendon: 'Clarendon',
  moon: 'Moon',
  nashville: 'Nashville',
  noir: '黑色电影',
  fade: '褪色',
  vignette: '暗角',
  colorpop: '局部留色',
  crossprocess: '交叉冲洗',
  halftone: '半调网点',
};
export type Filter = keyof typeof presets;
const range = (label: string, initial: number, min: number, max: number, step = 1) =>
  ({ kind: 'range', label, initial, min, max, step } as const);
const color = (label: string, initial: string) => ({ kind: 'color', label, initial } as const);

export const filterControls = {
  filter: { kind: 'select', label: '滤镜', options: presets, initial: 'grayscale' },
  intensity: range('强度', 1, 0, 1, 0.05),
  sepiaWarmth: range('暖度', 1, 0, 2, 0.05),
  bwThreshold: range('阈值', 128, 0, 255),
  posterizeBits: range('每通道位数', 3, 1, 8),
  solarizeThreshold: range('阈值', 128, 0, 255),
  shadowColor: color('阴影色', '#1a1033'),
  highlightColor: color('高光色', '#ffd9a6'),
  grain: range('颗粒', 8, 0, 50),
  vignetteStrength: range('暗角强度', 0.7, 0, 1, 0.05),
  vignetteSoftness: range('暗角柔和度', 0.6, 0.05, 1, 0.05),
  targetColor: color('保留颜色', '#d33b3b'),
  colorpopTolerance: range('颜色容差', 80, 1, 255),
  dotSize: range('网点大小 (px)', 10, 3, 40),
  dotAngle: range('网格角度 (°)', 45, 0, 90),
  dotColor: color('网点颜色', '#000000'),
  dotBg: color('背景颜色', '#ffffff'),
} as const;
type Key = keyof typeof filterControls;
export type FilterSettings = {
  [K in Key]: K extends 'filter' ? Filter : (typeof filterControls)[K]['initial'];
};
export type FilterData = { label: string; locked?: boolean; settings: Partial<FilterSettings> };

const extra: Partial<Record<Filter, Key[]>> = {
  sepia: ['sepiaWarmth'],
  bw: ['bwThreshold'],
  posterize: ['posterizeBits'],
  solarize: ['solarizeThreshold'],
  duotone: ['shadowColor', 'highlightColor'],
  noir: ['grain'],
  vignette: ['vignetteStrength', 'vignetteSoftness'],
  colorpop: ['targetColor', 'colorpopTolerance'],
  halftone: ['dotSize', 'dotAngle', 'dotColor', 'dotBg'],
};
export const filterKeys = Object.keys(filterControls) as Key[];
export function visibleFilterKeys(filter: Filter): Key[] {
  return ['filter', 'intensity', ...(extra[filter] ?? [])];
}

export function filterSettings(saved: Partial<FilterSettings> = {}): FilterSettings {
  return Object.fromEntries(
    filterKeys.map((key) => {
      const field = filterControls[key];
      const value = saved[key];
      if (
        field.kind === 'select' &&
        typeof value === 'string' &&
        Object.prototype.hasOwnProperty.call(presets, value)
      )
        return [key, value];
      if (field.kind === 'range' && typeof value === 'number' && Number.isFinite(value))
        return [key, snap(value, field)];
      if (field.kind === 'color' && typeof value === 'string' && /^#[\da-f]{6}$/i.test(value))
        return [key, value.toLowerCase()];
      return [key, field.initial];
    })
  ) as FilterSettings;
}

export function filterRenderKey(settings: FilterSettings) {
  return visibleFilterKeys(settings.filter).map((key) => settings[key]).join(',');
}
