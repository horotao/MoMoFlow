import { savedImagePrompt } from '../../nodes/generationRecord.ts';
import { imageCreatedAt, imageModel } from '../../nodes/imageMetadata.ts';
import { textHistory, textModels } from '../../nodes/textGeneration.ts';
import { isCanvasImageNode, isCanvasTextNode, type AppNode, type FileAsset, type TextGenerationResult } from '../../nodes/types.ts';

type Entry = { id: string; title: string; time?: number; model?: string; prompt?: string; projects?: string[] };
export type HistoryItem = Entry & (
  { kind: 'image'; asset: FileAsset } | { kind: 'text'; result: TextGenerationResult }
);
export type HistoryFilter = 'all' | HistoryItem['kind'];

function titleFor(label: string | undefined, fallback: string) {
  const name = label?.trim();
  return name && !/^(image|text|图片|文本)$/i.test(name) ? name : fallback.trim().replace(/\s+/g, ' ').slice(0, 100);
}

// Read every completed version. Copies of a result share its identity, even on different nodes.
export function generationHistory(nodes: readonly AppNode[]) {
  const entries = new Map<string, HistoryItem>();
  for (const node of nodes) {
    if (isCanvasImageNode(node)) {
      for (const asset of node.data.results ?? []) {
        if (asset.kind !== 'image' || !asset.url) continue;
        if (node.data.imageSource === 'imported' && !asset.generation && !asset.techniqueBatchId) continue;
        const id = 'image:' + asset.id;
        if (entries.has(id)) continue;
        const prompt = savedImagePrompt(asset);
        entries.set(id, {
          id, kind: 'image', asset, time: imageCreatedAt(asset), model: imageModel(asset), prompt,
          title: titleFor(node.data.label, prompt || asset.name || '图片'),
        });
      }
    } else if (isCanvasTextNode(node) && (node.data.textHistory?.length || node.data.textGeneration)) {
      for (const result of textHistory(node.data)) {
        if (!result.text.trim() || result.model === 'split-text' || result.model === 'concat-text') continue;
        if (result.id === 'legacy-text-result' && !result.createdAt && !result.responseId) continue;
        const version = result.id === 'legacy-text-result' ? { ...result, id: node.id } : result;
        const id = 'text:' + version.id;
        if (entries.has(id)) continue;
        entries.set(id, {
          id, kind: 'text', result: version, prompt: result.prompt,
          time: result.createdAt > 0 && Number.isFinite(new Date(result.createdAt).getTime()) ? result.createdAt : undefined,
          title: titleFor(node.data.label, result.prompt || result.text),
          model: textModels.find(model => model.id === result.model)?.name ?? result.model,
        });
      }
    }
  }
  return [...entries.values()];
}

export type ProjectHistory = { name: string; entries: HistoryItem[] };

// The live canvas comes first. Copies in other projects share a card, while
// independent runs with a reused legacy ID and a different time stay distinct.
export function mergeHistory(sources: ProjectHistory[]) {
  const results = new Map<string, HistoryItem & { projects: string[] }>();
  for (const { name, entries } of sources) {
    for (const item of entries) {
      const id = JSON.stringify([item.id, item.time]);
      const previous = results.get(id);
      if (!previous) results.set(id, { ...item, id, projects: [name] });
      else if (!previous.projects.includes(name)) previous.projects.push(name);
    }
  }
  return [...results.values()];
}

export function groupHistory(items: readonly HistoryItem[], newestFirst: boolean, now = new Date()) {
  const date = (time: number) => {
    const day = new Date(time);
    day.setHours(0, 0, 0, 0);
    return day.getTime();
  };
  const today = date(now.getTime());
  const yesterday = new Date(today);
  yesterday.setDate(yesterday.getDate() - 1);
  const label = (key: number) => {
    if (key === -1) return '时间未知';
    if (key === today) return '今天';
    if (key === yesterday.getTime()) return '昨天';
    const day = new Date(key);
    const year = day.getFullYear() === now.getFullYear() ? '' : day.getFullYear() + '年';
    return year + (day.getMonth() + 1) + '月' + day.getDate() + '日';
  };
  const groups = new Map<number, HistoryItem[]>();
  const sorted = [...items].sort((a, b) => {
    if (!a.time || !b.time) return Number(!a.time) - Number(!b.time);
    return newestFirst ? b.time - a.time : a.time - b.time;
  });
  for (const item of sorted) {
    const key = item.time ? date(item.time) : -1;
    const group = groups.get(key);
    if (group) group.push(item);
    else groups.set(key, [item]);
  }
  return [...groups].map(([key, entries]) => ({ key, label: label(key), entries }));
}

export function filterHistory(items: readonly HistoryItem[], filter: HistoryFilter, query: string) {
  const term = query.trim().toLowerCase();
  return items.filter(item => {
    if (filter !== 'all' && item.kind !== filter) return false;
    if (!term) return true;
    return [item.title, item.model, item.prompt, ...(item.projects ?? []), item.kind === 'image' ? item.asset.name : item.result.text]
      .some(text => text?.toLowerCase().includes(term));
  });
}
