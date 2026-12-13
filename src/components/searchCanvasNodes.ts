import { routerLabel } from '../nodes/router.ts';
import { isActionType, isCanvasAudio, isCanvasImageNode, isCanvasRouter, isCanvasVideo, type AppNode } from '../nodes/types.ts';
import { addNodeEntries } from './add-node-menu/addNodeEntries.ts';

const typeLabels = new Map<string, string>(addNodeEntries.map(entry => [entry.type, entry.label]));
typeLabels.set('canvas-group', '分组');
typeLabels.set('technique', '技法');

const categories = ['全部', '图片', '文本', '视频', '音频', '动作', '技法', '分组', '工具'] as const;
export type SearchCategory = typeof categories[number];

function categoryOf(node: AppNode): SearchCategory {
  if (isActionType(node.type)) return '动作';
  switch (node.type) {
    case 'sunburst': return '图片';
    case 'text': return '文本';
    case 'video': return '视频';
    case 'audio': return '音频';
    case 'technique': return '技法';
    case 'canvas-group': return '分组';
    default: return '工具';
  }
}

export function canvasSearchCategories(nodes: AppNode[]) {
  const available = new Set(nodes.filter(node => !node.hidden).map(categoryOf));
  return categories.filter(category => category === '全部' || available.has(category));
}

function nodeContent(node: AppNode) {
  if (node.type === 'text' && 'text' in node.data) return [node.data.textComposer?.prompt, node.data.text];
  if (isCanvasImageNode(node)) return [node.data.composer.prompt];
  if (isCanvasVideo(node)) return [node.data.videoComposer?.prompt];
  if (isCanvasAudio(node)) return [node.data.audioComposer?.prompt];
  return [];
}

export function searchCanvasNodes(nodes: AppNode[], query: string, category: SearchCategory = '全部') {
  const term = query.trim().toLowerCase();
  if (!term) return [];

  const matches = [];
  for (const node of nodes) {
    if (node.hidden || (category !== '全部' && categoryOf(node) !== category)) continue;
    const type = node.type === 'sunburst' ? 'image' : node.type ?? '';
    const kind = typeLabels.get(type) ?? type;
    const label = isCanvasRouter(node) ? routerLabel(node.data) : node.data.label;
    const title = typeof label === 'string' && label.trim() ? label : type === 'image' ? 'Image' : type === 'text' ? 'Text' : kind;
    const name = title.toLowerCase();
    const content = nodeContent(node).filter((text): text is string => Boolean(text?.trim()));
    const hit = content.find(text => text.toLowerCase().includes(term));
    const matchesType = kind.includes(term) || type.includes(term) || type.replace(/-/g, ' ').includes(term);
    if (!name.includes(term) && !matchesType && !hit) continue;

    // Show enough context to tell apart nodes with the same default title.
    const start = hit ? Math.max(0, hit.toLowerCase().indexOf(term) - 12) : 0;
    const preview = (start ? '…' : '') + (hit || content[0] || '').slice(start, start + 96).trim();
    const rank = name === term ? 0 : name.includes(term) ? 1 : matchesType ? 2 : 3;
    matches.push({ id: node.id, type, title, kind, preview, rank, image: isCanvasImageNode(node) ? node : undefined });
  }
  return matches.sort((a, b) => a.rank - b.rank);
}
