const modes = {
  multiply: '正片叠底（压暗着色）',
  screen: '滤色（提亮）',
  overlay: '叠加（增强对比）',
  soft_light: '柔光（轻微着色）',
  color: '颜色（保留明暗）',
};

export type Tint = { color: string; intensity: number; blendMode: keyof typeof modes };
export type TintData = { label: string; locked?: boolean; settings: Partial<Tint> };
export const tintDefaults: Tint = { color: '#ff6600', intensity: 0.35, blendMode: 'multiply' };
export const tintControls = {
  color: { kind: 'color', label: '着色颜色' },
  intensity: { kind: 'range', label: '强度', min: 0, max: 1, step: 0.05 },
  blendMode: { kind: 'select', label: '混合模式', options: modes },
} as const;
export const tintKeys = Object.keys(tintControls) as (keyof Tint)[];
