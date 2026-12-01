import { assetResources } from './assetResources.ts';
import { batchSlots, type BatchKind, uploadKind } from './batch.ts';
import { isAudioFile, readBatchAudio } from './batchAudio.ts';
import { readCanvasImage } from './importCanvasImage.ts';
import { isMp4File, readCanvasVideo } from './importCanvasVideo.ts';
import type { BatchUpload } from './types.ts';

// CSV uses the first field of each record, including the first row.
export function firstColumn(csv: string) {
  const values: string[] = [];
  let value = '', column = 0, quoted = false;
  const input = csv.replace(/^\uFEFF/, '');
  for (let i = 0; i < input.length; i++) {
    const c = input[i];
    if (c === '"') {
      if (quoted && input[i + 1] === '"') {
        if (!column) value += '"';
        i++;
      } else quoted = !quoted;
    } else if (!quoted && c === ',') column++;
    else if (!quoted && (c === '\n' || c === '\r')) {
      if (c === '\r' && input[i + 1] === '\n') i++;
      if (value.trim()) values.push(value);
      value = ''; column = 0;
    } else if (!column) value += c;
  }
  if (quoted) throw new Error('CSV 引号未闭合。');
  if (value.trim()) values.push(value);
  return values;
}

export function discardBatchUploads(items: BatchUpload[]) {
  assetResources.discard(items.flatMap(item => 'asset' in item ? [item.asset.url] : []));
}

export async function readBatchFiles(files: File[], kind: BatchKind | undefined, count: number) {
  const items: BatchUpload[] = [];
  try {
    for (const file of files) {
      const csv = /\.csv$/i.test(file.name);
      const type = csv ? 'text' : isMp4File(file) ? 'video' : isAudioFile(file) ? 'audio' : 'result';
      if (kind && type !== kind) throw new Error('同一批次只能添加一种素材类型。');
      if (csv) {
        for (const text of firstColumn(await file.text())) items.push({ id: crypto.randomUUID(), text });
      } else {
        const asset = await (type === 'video' ? readCanvasVideo(file) : type === 'audio' ? readBatchAudio(file) : readCanvasImage(file));
        items.push({ id: asset.id, asset });
      }
      if (items.length) kind = uploadKind(items[0]);
      if (items.length + count > batchSlots.length) throw new Error('每个 Batch 最多容纳 100 项。');
    }
    if (!items.length) throw new Error('文件中没有可添加的内容。');
    return items;
  } catch (error) { discardBatchUploads(items); throw error; }
}
