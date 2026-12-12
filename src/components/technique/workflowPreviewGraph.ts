import type { Edge, Node } from '@xyflow/react';
import { canvasImageBaseSize, canvasImageSize } from '../../nodes/canvasImageGeometry.ts';
import type { TechniqueData } from '../../nodes/technique.ts';
import { exampleView, type WorkflowView, type ViewItem } from '../../nodes/techniqueHistory.ts';

type TileData =
  | { role: 'frame'; name: string }
  | { role: 'port' }
  | { role: 'internal'; name: string; slot: ViewItem; references?: ViewItem[] }
  | { role: 'input' | 'output'; slot: ViewItem; model?: string };
export type PreviewTile = Node<TileData, 'tile'>;

const cardInset = 20;
const framePadding = 64;
const sideGap = 300;
const columnGap = 384;
const portSize = 22;

export function workflowPreviewGraph(data: TechniqueData | WorkflowView, loadedRatios?: ReadonlyMap<string, string>) {
  const { internal, edges, inputs, outputs, label } = 'graph' in data ? exampleView(data) : data;
  const items = new Map([...inputs, ...internal, ...outputs].map(item => [item.id, item]));
  const parents = new Map<string, string[]>();
  for (const { source, target } of edges) {
    const list = parents.get(target) ?? [];
    list.push(source);
    parents.set(target, list);
  }

  // Only lay out ancestors of the packaged outputs, after resolving routers.
  const depths = new Map<string, number>();
  function visit(id: string): number {
    const known = depths.get(id);
    if (known !== undefined) return known;
    depths.set(id, 0);
    const depth = Math.max(0, ...(parents.get(id) ?? []).map((parent) => visit(parent) + 1));
    depths.set(id, depth);
    return depth;
  }
  outputs.forEach((slot) => visit(slot.id));
  const slots = new Set([...inputs, ...outputs].map((slot) => slot.id));
  const columns = new Map<number, string[]>();
  for (const { id } of internal) {
    const depth = depths.get(id);
    if (depth === undefined || slots.has(id)) continue;
    const column = columns.get(depth) ?? [];
    column.push(id);
    columns.set(depth, column);
  }

  function ratioOf(slot: ViewItem) {
    if (slot.kind !== 'image') return;
    return (slot.value && loadedRatios?.get(slot.value)) || slot.imageRatio;
  }

  // Measure each stack before positioning it. The outer border is outside the image ratio.
  function stack(slots: ViewItem[], inset: number) {
    let bottom = 0;
    const rows = slots.map((slot, index) => {
      let ratio = ratioOf(slot);
      if (ratio === 'auto') {
        const reference = parents.get(slot.id)?.map(id => items.get(id)).find(item => item?.kind === 'image');
        if (reference) ratio = ratioOf(reference);
      }
      const size = ratio ? canvasImageSize(ratio) : { width: canvasImageBaseSize, height: canvasImageBaseSize };
      const width = size.width + 2 * inset;
      const height = size.height + 2 * inset;
      if (index) bottom += inset ? 64 : 104;
      bottom += height;
      return { slot, width, height, center: bottom - height / 2 };
    });
    return { rows, width: Math.max(0, ...rows.map(row => row.width)), height: bottom };
  }
  const layout = [...columns.entries()].sort(([a], [b]) => a - b)
    .map(([, ids]) => stack(ids.map(id => items.get(id)!), 0));
  const width = layout.length
    ? 2 * framePadding + layout.reduce((sum, column) => sum + column.width, 0) + (layout.length - 1) * columnGap
    : 256;
  const height = Math.max(
    Math.max(0, ...layout.map(column => column.height)) + 2 * framePadding,
    Math.max(inputs.length, outputs.length) * 64
  );
  const nodes: PreviewTile[] = [];
  const wires: Edge[] = [];
  function tile(id: string, data: TileData, x: number, y: number, w: number, h = w) {
    const zIndex = data.role === 'internal' && data.slot.vision ? 2 : 0;
    nodes.push({ id, data, type: 'tile', position: { x, y: y - h / 2 }, width: w, height: h, zIndex });
  }
  const endpoints = new Map<string, string>();
  tile('frame', { role: 'frame', name: label }, 0, 0, width, height);
  let columnX = framePadding;
  for (const column of layout) {
    for (const row of column.rows) {
      const { slot } = row;
      const { id, name } = slot;
      endpoints.set(id, 'node:' + id);
      const x = columnX + (column.width - row.width) / 2;
      const references = slot.vision?.imageIds.flatMap(source => {
        const item = items.get(source);
        return item?.kind === 'image' && item.value ? [item] : [];
      });
      tile('node:' + id, { role: 'internal', slot, name, references }, x,
        row.center - column.height / 2, row.width, row.height);
    }
    columnX += column.width + columnGap;
  }

  // A slot has one ring on the frame, even when several branches share it.
  function addSide(items: ViewItem[], role: 'input' | 'output') {
    const left = role === 'input';
    const column = stack(items, cardInset);
    column.rows.forEach(({ slot, width: w, height: h, center }, index) => {
      const model = slot.model;
      const card = 'node:' + slot.id;
      const port = 'port:' + slot.id;
      const x = left ? -sideGap - w : width + sideGap;
      tile(card, { role, slot, model }, x, center - column.height / 2, w, h);
      const y = height * ((index + 1) / (items.length + 1) - 0.5);
      tile(port, { role: 'port' }, (left ? 0 : width) - portSize / 2, y, portSize);
      endpoints.set(slot.id, port);
      wires.push({ id: port, source: left ? card : port, target: left ? port : card });
    });
  }
  addSide(inputs, 'input');
  addSide(outputs, 'output');
  for (const edge of edges) {
    const source = endpoints.get(edge.source);
    const target = endpoints.get(edge.target);
    if (!source || !target) continue;
    // A direct connection crosses the frame without feeding the tiles underneath.
    const direct = slots.has(edge.source) && slots.has(edge.target);
    wires.push({ id: 'edge:' + edge.id, source, target, zIndex: direct ? 1 : 0 });
  }
  return { nodes, edges: wires };
}
