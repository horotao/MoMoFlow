const effects = {
  chromatic: '色差偏移',
  glitch: '故障艺术',
  edges: '边缘检测',
  crt: '老式电视（CRT）',
  ripple: '水波纹',
  kaleidoscope: '万花筒',
  bloom: '辉光',
  pixelate: '像素化',
};
export type Effect = keyof typeof effects;
const slider = (label: string, initial: number, min: number, max: number, step: number) =>
  ({ kind: 'range', label, initial, min, max, step } as const);

export const shaderControls = {
  effect: { kind: 'select', label: '效果', options: effects, initial: 'chromatic' },
  intensity: slider('强度', 1, 0, 1, 0.05),
  shift: slider('偏移 (px)', 6, 0, 40, 0.5),
  glitchAmount: slider('故障程度', 0.5, 0, 1, 0.05),
  edgeThickness: slider('粗细', 1, 0.5, 3, 0.1),
  scanlineStrength: slider('扫描线', 1, 0, 1, 0.05),
  rippleFreq: slider('频率', 12, 1, 60, 1),
  rippleAmp: slider('振幅', 0.02, 0, 0.1, 0.005),
  segments: slider('分区数量', 6, 2, 24, 1),
  bloomThreshold: slider('亮度阈值', 0.7, 0, 1, 0.05),
  bloomStrength: slider('辉光强度', 0.6, 0, 2, 0.05),
  blockSize: slider('像素块大小 (px)', 12, 1, 128, 1),
} as const;
type Key = keyof typeof shaderControls;
type Knob = Exclude<Key, 'effect' | 'intensity'>;
export type ShaderSettings = { effect: Effect } & Record<Knob | 'intensity', number>;
export type ShaderData = { label: string; locked?: boolean; settings: Partial<ShaderSettings> };

// Inspector order also defines the two shader uniform slots.
export const knobs: Record<Effect, readonly Knob[]> = {
  chromatic: ['shift'],
  glitch: ['glitchAmount'],
  edges: ['edgeThickness'],
  crt: ['scanlineStrength'],
  ripple: ['rippleFreq', 'rippleAmp'],
  kaleidoscope: ['segments'],
  bloom: ['bloomThreshold', 'bloomStrength'],
  pixelate: ['blockSize'],
};
export const shaderKeys = Object.keys(shaderControls) as Key[];
export function visibleShaderKeys(effect: Effect): Key[] {
  return ['effect', 'intensity', ...knobs[effect]];
}

export function shaderSettings(saved: Partial<ShaderSettings> = {}): ShaderSettings {
  const values = {} as ShaderSettings;
  for (const key of shaderKeys) {
    if (key === 'effect') {
      values.effect =
        saved.effect && Object.prototype.hasOwnProperty.call(effects, saved.effect)
          ? saved.effect
          : shaderControls.effect.initial;
      continue;
    }
    const { initial, min, max } = shaderControls[key];
    const n = saved[key] ?? initial;
    values[key] = Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : initial;
  }
  return values;
}
