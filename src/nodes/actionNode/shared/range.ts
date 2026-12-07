export type ActionRange = { label: string; min: number; max: number; step: number; inputStep?: number };

export function snap(value: number, field: ActionRange) {
  const { min, max, step } = field;
  return Math.min(max, Math.max(min, Number((min + Math.round((value - min) / step) * step).toFixed(4))));
}
