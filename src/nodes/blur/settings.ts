// Order here is the inspector order. Defaults, ranges and visibility drive both
// the panel and the count above the node.
const types = {
  gaussian: '高斯模糊（平滑）',
  box: '方框模糊（快速）',
  motion: '动感模糊（定向拖影）',
  radial: '径向模糊（缩放 / 旋转）',
  bilateral: '双边模糊（保留边缘）',
  bokeh: '散景模糊（镜头光斑）',
  tiltshift: '移轴模糊（保留清晰带）',
  targetcolor: '指定颜色（仅模糊匹配区域）',
};
type Condition = keyof typeof types | 'draw';
const slider = (label: string, initial: number, min: number, max: number, step: number, when?: Condition) =>
  ({ kind: 'range', label, initial, min, max, step, when } as const);
const select = <T extends Record<string, string>>(
  label: string,
  options: T,
  initial: keyof T & string,
  when?: Condition
) => ({ kind: 'select', label, options, initial, when } as const);
const toggle = (label: string, when: Condition) => ({ kind: 'switch' as const, label, initial: false, when });
export const controls = {
  mode: select('模式', { full: '整张图片', draw: '绘画（局部模糊）' }, 'draw'),
  blurType: select('模糊类型', types, 'gaussian'),
  radius: slider('模糊半径', 8, 0, 100, 1),
  angle: slider('运动角度 (°)', 0, 0, 360, 1, 'motion'),
  radialMode: select('径向模式', { zoom: '缩放', spin: '旋转' }, 'zoom', 'radial'),
  radialStrength: slider('径向强度', 0.15, 0.01, 1, 0.01, 'radial'),
  edgeThreshold: slider('边缘保留', 50, 5, 200, 5, 'bilateral'),
  bokehShape: select(
    '光圈形状',
    { circle: '圆形', hexagon: '六边形（6 叶片）', pentagon: '五边形（5 叶片）' },
    'circle',
    'bokeh'
  ),
  tiltCenter: slider('清晰带中心', 0.5, 0, 1, 0.05, 'tiltshift'),
  tiltWidth: slider('清晰带宽度', 0.3, 0.05, 1, 0.05, 'tiltshift'),
  tiltOrientation: select('清晰带方向', { horizontal: '水平', vertical: '垂直' }, 'horizontal', 'tiltshift'),
  targetColor: { kind: 'color', label: '目标颜色', initial: '#ff6600', when: 'targetcolor' } as const,
  targetTolerance: slider('颜色容差', 60, 1, 255, 1, 'targetcolor'),
  targetInvert: toggle('反转选择（模糊不匹配的区域）', 'targetcolor'),
  brushSize: slider('画笔大小 (px)', 80, 4, 800, 1, 'draw'),
  brushHardness: slider('画笔硬度', 0.5, 0, 1, 0.05, 'draw'),
  brushIntensity: slider('画笔强度', 1, 0.05, 1, 0.05, 'draw'),
  erase: toggle('擦除', 'draw'),
};
export type Key = keyof typeof controls;
export type Settings = {
  [K in Key]: (typeof controls)[K] extends { kind: 'color' } ? string : (typeof controls)[K]['initial'];
};
const keys = Object.keys(controls) as Key[];
export const defaults = Object.fromEntries(keys.map((k) => [k, controls[k].initial])) as Settings;
export const visibleKeys = (s: Settings) =>
  keys.filter((k) => {
    const { when } = controls[k];
    return !when || (when === 'draw' ? s.mode === 'draw' : when === s.blurType);
  });
export function snap(value: number, field: ReturnType<typeof slider>) {
  const { min, max, step } = field;
  return Math.min(max, Math.max(min, Number((min + Math.round((value - min) / step) * step).toFixed(4))));
}
export type Point = [number, number];
export type Stroke = { points: Point[]; radius: number; hardness: number; intensity: number; erase: boolean };
export type BlurData = {
  label: string;
  locked?: boolean;
  settings: Partial<Settings>;
  strokes: Stroke[];
  paintedAsset?: string;
};

export function canReset(data: BlurData) {
  return (
    data.strokes.length > 0 || keys.some((key) => (data.settings[key] ?? defaults[key]) !== defaults[key])
  );
}
export function resetAction(): Pick<BlurData, 'settings' | 'strokes' | 'paintedAsset'> {
  return { settings: {}, strokes: [], paintedAsset: undefined };
}
