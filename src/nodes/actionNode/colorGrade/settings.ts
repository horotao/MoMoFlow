const range = (label: string, initial: number, min: number, max: number, step: number) => ({
  kind: 'range' as const,
  label,
  initial,
  min,
  max,
  step,
});

export const gradeControls = {
  warmth: range('色温', 0, -0.5, 0.5, 0.05),
  contrast: range('对比度', 1, 0.5, 2, 0.1),
  saturation: range('饱和度', 1, 0, 2, 0.1),
  brightness: range('亮度', 1, 0.5, 1.5, 0.05),
  highlights: range('高光', 0, -1, 1, 0.05),
  shadows: range('阴影', 0, -1, 1, 0.05),
  tint: range('色调（绿－洋红）', 0, -1, 1, 0.05),
  hueShift: range('色相偏移 (°)', 0, -180, 180, 1),
  showScope: { kind: 'switch' as const, label: '在预览中显示色彩示波器', initial: true },
};
export type GradeKey = keyof typeof gradeControls;
export type Grade = { [K in GradeKey]: (typeof gradeControls)[K]['initial'] };
export const gradeKeys = Object.keys(gradeControls) as GradeKey[];
export const gradeDefaults = Object.fromEntries(gradeKeys.map((k) => [k, gradeControls[k].initial])) as Grade;
export type ScopeMode = 'histogram' | 'waveform' | 'vectorscope' | 'all';
export type Scope = { mode: ScopeMode; size: number; opacity: number; x: number; y: number };
export const defaultScope: Scope = { mode: 'histogram', size: 100, opacity: 80, x: 1, y: 1 };
export type GradeData = { label: string; locked?: boolean; settings: Partial<Grade>; scope?: Scope };
