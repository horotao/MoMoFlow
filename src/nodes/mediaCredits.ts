// APIMart Gold, https://apimart.ai/zh/pricing (2026-12-08).
const creditFormat = new Intl.NumberFormat('zh-CN', { maximumFractionDigits: 6 });
export function creditLabel(credits: number) {
  return `${creditFormat.format(credits)} 积分`;
}

export function settledTaskCredits(value: unknown) {
  if (!value || typeof value !== 'object') return {};
  const task = value as Record<string, unknown>;
  if (task.billing_status !== undefined && task.billing_status !== 'settled') return {};
  const credits = typeof task.credits_cost === 'number' ? task.credits_cost
    : typeof task.cost === 'number' ? task.cost * 10 : undefined;
  return credits !== undefined && Number.isFinite(credits) && credits >= 0 ? { taskCredits: credits } : {};
}
