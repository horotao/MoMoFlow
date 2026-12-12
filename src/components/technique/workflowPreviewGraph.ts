import type { Edge, Node } from '@xyflow/react';
import { canvasImageBaseSize } from '../../nodes/canvasImageGeometry.ts';
import type { TechniqueData } from '../../nodes/technique.ts';
import { exampleView, type WorkflowView, type ViewItem } from '../../nodes/techniqueHistory.ts';

type TileData =
  | { role: 'frame'; name: string }
  | { role: 'port' }
  | { role: 'internal'; name: string; slot: ViewItem; references?: ViewItem[] }
  | { role: 'input' | 'output'; slot: ViewItem; model?: string };
export type PreviewTile = Node<TileData, 'tile'>;

const contentSize = canvasImageBaseSize;
const cardSize = contentSize + 40;
const framePadding = 64;
const sideGap = 300;
const columnStep = 768;
const rowStep = 488;
const portSize = 22;
const rowCenter = (index: number, count: number) => (index - (count - 1) / 2) * rowStep;

export function workflowPreviewGraph(data: TechniqueData | WorkflowView) {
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

  const rows = Math.max(1, ...Array.from(columns.values(), (column) => column.length));
  const width = columns.size ? contentSize + 2 * framePadding + (columns.size - 1) * columnStep : 256;
  const height = Math.max(
    (columns.size ? contentSize : 0) + 2 * framePadding + (rows - 1) * rowStep,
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
  const orderedColumns = [...columns.entries()].sort(([a], [b]) => a - b);
  orderedColumns.forEach(([, column], col) => {
    column.forEach((id, row) => {
      endpoints.set(id, 'node:' + id);
      const slot = items.get(id)!;
      const name = slot.name;
      const x = framePadding + col * columnStep;
      const references = slot.vision?.imageIds.flatMap(source => {
        const item = items.get(source);
        return item?.kind === 'image' && item.value ? [item] : [];
      });
      tile('node:' + id, { role: 'internal', slot, name, references }, x, rowCenter(row, column.length), contentSize);
    });
  });

  // A slot has one ring on the frame, even when several branches share it.
  function addSide(items: ViewItem[], role: 'input' | 'output') {
    const left = role === 'input';
    items.forEach((slot, index) => {
      const model = slot.model;
      const card = 'node:' + slot.id;
      const port = 'port:' + slot.id;
      const x = left ? -sideGap - cardSize : width + sideGap;
      tile(card, { role, slot, model }, x, rowCenter(index, items.length), cardSize);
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
