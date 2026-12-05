export type GenerationKind = 'text' | 'image' | 'video' | 'audio';
export type GenerationFailure = { title: string; reason: string; advice?: string };

const names = { text: '文本', image: '图片', video: '视频', audio: '音频' };

export function describeFailure(kind: GenerationKind, message: string, timeout = false): GenerationFailure {
  const reason = message.trim() || '服务未返回具体原因。';
  const fallback = names[kind] + '生成失败';
  if (/份成功，\d+ 份失败/.test(reason)) {
    const [summary, ...details] = reason.split('\n');
    return { title: summary, reason: details.join('\n') || fallback };
  }
  // Keep provider instructions and request IDs, including warnings about uncertain submissions.
  const parts = reason.match(/^([\s\S]+?[。！？\n])\s*((?:请|如提交)[^\n]+)$/);
  const detail = (title: string, advice?: string): GenerationFailure => ({
    title, reason: parts ? parts[1].trim() : reason, advice: parts?.[2] ?? advice,
  });
  if (/content[_ -]?(policy|filter|blocked)|safety[_ -]?(filter|violation)|moderation_blocked|内容政策|内容审核|内容被拦截|敏感内容/i.test(reason)) {
    return detail('内容被拦截', '请调整提示词，或更换参考素材后重试。');
  }
  if (/^请求超时[，。]?请稍后重试。?$/.test(reason)) {
    return { title: '请求超时', reason: '模型未在规定时间内返回结果。', advice: '请先确认任务状态，再稍后重试。' };
  }
  if (timeout || /超时|timed?\s*out/i.test(reason)) {
    return detail('请求超时', '请先确认任务状态，避免重复提交。');
  }
  if (/invalid.api.key|unauthorized|鉴权失败|密钥无效|未配置.*key/i.test(reason)) {
    return detail('身份验证失败', '请检查对应服务商的 API 设置。');
  }
  if (/insufficient.quota|insufficient.balance|余额不足|积分不足/i.test(reason)) {
    return detail('可用额度不足', '请检查服务商账户的剩余额度。');
  }
  if (/rate.limit|too many requests|请求过多|限流|\b429\b/i.test(reason)) {
    return detail('请求过于频繁', '请稍后重试，或切换模型。');
  }
  return detail(fallback);
}
