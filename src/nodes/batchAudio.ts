import { assetResources } from './assetResources.ts';
import type { FileAsset } from './types.ts';

const audioMime: Record<string, string> = { mp3: 'audio/mpeg', m4a: 'audio/mp4', wav: 'audio/wav' };
export const isAudioFile = (file: File) => /\.(mp3|m4a|wav)$/i.test(file.name)
  && (!file.type || file.type === 'application/octet-stream' || file.type.startsWith('audio/'));

export async function readBatchAudio(file: File): Promise<FileAsset> {
  if (!file.size || !isAudioFile(file)) throw new Error('请选择有效的 MP3、M4A 或 WAV 音频。');
  const mimeType = audioMime[file.name.split('.').pop()!.toLowerCase()];
  const url = assetResources.create(file.type === mimeType ? file : new Blob([file], { type: mimeType }));
  const audio = document.createElement('audio');
  audio.preload = 'metadata';
  let timeout: ReturnType<typeof setTimeout> | undefined;
  try {
    await new Promise<void>((resolve, reject) => {
      const fail = () => reject(new Error(`无法读取「${file.name}」，请检查音频文件或编码。`));
      timeout = setTimeout(fail, 15000);
      audio.onloadedmetadata = () => Number.isFinite(audio.duration) && audio.duration > 0 ? resolve() : fail();
      audio.onerror = fail;
      audio.src = url;
    });
    return { id: crypto.randomUUID(), kind: 'audio', name: file.name, mimeType, size: file.size,
      duration: audio.duration, url, createdAt: Date.now() };
  } catch (error) {
    assetResources.discard([url]);
    throw error;
  } finally {
    clearTimeout(timeout);
    audio.onloadedmetadata = audio.onerror = null;
    audio.removeAttribute('src');
    audio.load();
  }
}
