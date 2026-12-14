export type ActionRange = { label: string; min: number; max: number; step: number; inputStep?: number; rounding?: 'nearest' | 'floor' };

export function snap(value: number, field: ActionRange) {
  const { min, max, step } = field;
  const round = field.rounding === 'floor' ? Math.floor : Math.round;
  return Math.min(max, Math.max(min, Number((min + round((value - min) / step) * step).toFixed(4))));
}
