export type Point = { x: number; y: number };
const modes = {
  normal: '正常',
  multiply: '正片叠底',
  screen: '滤色',
  overlay: '叠加',
  'soft-light': '柔光',
};

export type Overlay = {
  center: Point;
  size: Point;
  rotation: number;
  opacity: number;
  blend: keyof typeof modes;
};
export type OverlayData = { label: string; locked?: boolean; settings: Partial<Overlay> };
export const overlayDefaults: Overlay = {
  center: { x: 0.85, y: 0.85 }, size: { x: 0.25, y: 0.25 }, rotation: 0, opacity: 1, blend: 'normal',
};
export const overlayControls = {
  center: { kind: 'point', label: '中心位置', min: 0, max: 1, step: 0.01 },
  size: { kind: 'point', label: '尺寸', min: 0.01, max: 1, step: 0.01 },
  rotation: { kind: 'range', label: '旋转（°）', min: -180, max: 180, step: 1 },
  opacity: { kind: 'range', label: '不透明度', min: 0, max: 1, step: 0.05 },
  blend: { kind: 'select', label: '混合模式', options: modes },
} as const;
export const overlayKeys = Object.keys(overlayControls) as (keyof Overlay)[];
export const clamp = (value: number, min = 0, max = 1) => Math.max(min, Math.min(max, value));

export function overlaySettings(raw: Partial<Overlay>): Overlay {
  const number = (v: number | undefined, fallback: number, min = 0, max = 1) =>
    typeof v === 'number' && Number.isFinite(v) ? clamp(v, min, max) : fallback;
  const point = (key: 'center' | 'size') => ({
    x: number(raw[key]?.x, overlayDefaults[key].x, overlayControls[key].min),
    y: number(raw[key]?.y, overlayDefaults[key].y, overlayControls[key].min),
  });
  return {
    center: point('center'), size: point('size'),
    rotation: number(raw.rotation, 0, -180, 180), opacity: number(raw.opacity, 1),
    blend: raw.blend && Object.prototype.hasOwnProperty.call(modes, raw.blend) ? raw.blend : 'normal',
  };
}
