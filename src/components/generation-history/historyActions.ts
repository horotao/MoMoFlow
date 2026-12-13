import type { Rect, XYPosition } from '@xyflow/react';
import { canvasImageSize, canvasTextSize } from '../../nodes/canvasImageGeometry.ts';
import { downloadAsset, downloadAssets, saveBlob } from '../../nodes/fileMedia.ts';
import { createImportedCanvasImage } from '../../nodes/importCanvasImage.ts';
import { completeTextResult } from '../../nodes/textGeneration.ts';
import type { FileAsset } from '../../nodes/types.ts';
import { createLibraryNode } from '../libraryCatalog.ts';
import type { HistoryItem } from './history.ts';

export async function downloadHistory(items: HistoryItem[]) {
  const assets: FileAsset[] = [];
  const extraFiles: { name: string; bytes: Uint8Array }[] = [];
  for (const item of items) {
    if (item.kind === 'image') {
      const asset = item.asset;
      const extension = asset.mimeType?.split('/')[1]?.split(/[;+]/)[0] || 'png';
      assets.push(/\.[a-z0-9]+$/i.test(asset.name) ? asset : { ...asset, name: (asset.name || '图片') + '.' + extension });
    } else {
      const name = item.title.slice(0, 64).replace(/[\\/:*?"<>|]/g, '_') + '.txt';
      extraFiles.push({ name, bytes: new TextEncoder().encode(item.result.text) });
    }
  }
  if (items.length > 1) return downloadAssets(assets, { name: '生成历史.zip', extraFiles });
  if (assets.length) return downloadAsset(assets[0]);
  if (extraFiles.length) saveBlob(new Blob([extraFiles[0].bytes.slice()], { type: 'text/plain;charset=utf-8' }), extraFiles[0].name);
}

// Compare the nearest gaps on each axis so a long row of nodes doesn't send the viewport to its far end.
function freePosition(box: Rect, occupied: Rect[], gap: number) {
  const byX = occupied.filter(r => r.y + r.height + gap > box.y && r.y < box.y + box.height + gap)
    .sort((a, b) => a.x - b.x);
  const byY = occupied.filter(r => r.x + r.width + gap > box.x && r.x < box.x + box.width + gap)
    .sort((a, b) => a.y - b.y);
  const right = byX.reduce((x, r) => r.x < x + box.width + gap ? Math.max(x, r.x + r.width + gap) : x, box.x);
  const left = byX.reduceRight((x, r) => r.x + r.width + gap > x ? Math.min(x, r.x - box.width - gap) : x, box.x);
  const down = byY.reduce((y, r) => r.y < y + box.height + gap ? Math.max(y, r.y + r.height + gap) : y, box.y);
  const up = byY.reduceRight((y, r) => r.y + r.height + gap > y ? Math.min(y, r.y - box.height - gap) : y, box.y);
  const distance = (point: XYPosition) => Math.hypot(point.x - box.x, point.y - box.y);
  return [{ x: right, y: box.y }, { x: left, y: box.y }, { x: box.x, y: down }, { x: box.x, y: up }]
    .sort((a, b) => distance(a) - distance(b))[0];
}

export function placeHistory(items: HistoryItem[], center: XYPosition, occupied: Rect[]) {
  if (!items.length) return { nodes: [], bounds: { ...center, width: 0, height: 0 } };
  const gap = 80;
  const sizes = items.map(item => item.kind === 'image' ? canvasImageSize('auto', item.asset) : canvasTextSize());
  const columns = Math.ceil(Math.sqrt(items.length));
  const widths = Array<number>(columns).fill(0);
  const heights = Array<number>(Math.ceil(items.length / columns)).fill(0);
  sizes.forEach(({ width, height }, i) => {
    const col = i % columns;
    const row = Math.floor(i / columns);
    widths[col] = Math.max(widths[col], width);
    heights[row] = Math.max(heights[row], height);
  });
  const span = (sizes: number[]) => sizes.reduce((total, size) => total + size + gap, 0);
  const width = span(widths) - gap;
  const height = span(heights) - gap;
  const { x, y } = freePosition({ x: center.x - width / 2, y: center.y - height / 2, width, height }, occupied, gap);
  const nodes = items.map((item, i) => {
    const position = { x: x + span(widths.slice(0, i % columns)), y: y + span(heights.slice(0, Math.floor(i / columns))) };
    const node = item.kind === 'image' ? createImportedCanvasImage(item.asset, position) : createLibraryNode('text', position);
    if (item.kind === 'text' && node.type === 'text') Object.assign(node.data, completeTextResult(node.data, item.result));
    node.data.label = item.title;
    return node;
  });
  return { nodes, bounds: { x, y, width, height } };
}
