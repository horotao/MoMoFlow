import type { FileAsset } from './types';

export const videoReferenceAudioByteLimit = 15 * 1024 * 1024;
export function videoReferenceAudioFormat(asset: FileAsset, magi = false) {
  if (asset.mimeType === 'audio/mpeg' || asset.mimeType === 'audio/mp3') return 'mp3';
  if (['audio/wav', 'audio/wave', 'audio/x-wav', 'audio/vnd.wave'].includes(asset.mimeType ?? '')) return 'wav';
  if (magi && (asset.mimeType === 'audio/mp4' || asset.mimeType === 'audio/x-m4a' || asset.mimeType === 'audio/m4a')) return 'm4a';
  if (!asset.mimeType || asset.mimeType === 'application/octet-stream') {
    if (/\.mp3$/i.test(asset.name)) return 'mp3';
    if (/\.wav$/i.test(asset.name)) return 'wav';
    if (magi && /\.m4a$/i.test(asset.name)) return 'm4a';
  }
  throw new Error(`「${asset.name}」格式不兼容。当前模型的参考音频支持 ${magi ? 'MP3、WAV 或 M4A' : 'MP3 或 WAV'}。`);
}
export function validateVideoReferenceAudio(assets: FileAsset[], maxSeconds = 30) {
  let total = 0;
  for (const asset of assets) {
    if (!asset.size || asset.size > videoReferenceAudioByteLimit) throw new Error(`「${asset.name}」须为非空音频，每段最多 15 MB。`);
    const duration = asset.duration;
    if (!duration || !Number.isFinite(duration) || duration < 2 || duration > maxSeconds) {
      throw new Error(`「${asset.name}」须为 2–${maxSeconds} 秒的参考音频，请使用符合时长的片段。`);
    }
    total += duration;
  }
  if (total > maxSeconds) throw new Error(`参考音频总时长最多 ${maxSeconds} 秒。`);
}
