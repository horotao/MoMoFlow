import type { Edge, Rect } from '@xyflow/react';
import { createLibraryNode } from '../../../components/libraryCatalog.ts';
import { canvasImageBaseSize } from '../../canvasImageGeometry.ts';
import { completeTextResult } from '../../textGeneration.ts';
import { isCanvasTextNode, isNodeLocked, type AppNode, type TextGenerationResult } from '../../types.ts';
import { resultColumnGap, resultRowGap as gap } from './geometry.ts';
import { isTextResultWire, textResultHandles } from './result.ts';
import { splitControls } from '../splitText/settings.ts';

// Keep the slot on the wire. Removing a middle wire must not renumber later outputs.
export function textTargets(id: string, edges: Edge[]) {
  const targets = new Map<number, string>();
  for (const edge of edges) {
    const index = edge.data?.partIndex;
    if (edge.source === id && isTextResultWire(edge) && typeof index === 'number' && !targets.has(index))
      targets.set(index, edge.target);
  }
  return targets;
}

export function localTextResult(text: string, source: 'split' | 'concat'): TextGenerationResult {
  return { id: crypto.randomUUID(), text, prompt: '', model: source + '-text', responseId: '', createdAt: Date.now() };
}

const side = canvasImageBaseSize;
const stride = side + gap;
type Occupied = (rect: Rect, moving: ReadonlySet<string>) => boolean;

function columnTop(bounds: Rect, count: number) {
  return bounds.y + (bounds.height - (count * stride - gap)) / 2;
}

// Only reflow a column that still matches the automatic placement. A moved,
// grouped, resized or locked result keeps its position, even on subsequent runs.
function automaticColumn(targets: Map<number, string>, getNode: (id: string) => AppNode | undefined, bounds: Rect) {
  const near = (a: number, b: number) => Math.abs(a - b) < 1;
  const offsets = new Map<number, number>();
  let tracked = true;
  for (const [index, id] of targets) {
    const node = getNode(id);
    if (!node || !isCanvasTextNode(node) || node.data.textSource !== 'split' || node.parentId
      || isNodeLocked(node) || node.deletable === false || (node.width ?? side) !== side || (node.height ?? side) !== side
      || !near(node.position.x, bounds.x + bounds.width + resultColumnGap + side / 2)) return;
    const offset = node.data.splitAutoOffsetY;
    if (offset === undefined) tracked = false;
    else if (!near(node.position.y, bounds.y + offset)) return;
    offsets.set(index, node.position.y);
  }
  if (tracked && targets.size) return 'spaced';

  // Older saves have no placement metadata. Infer the original column even
  // when the first, middle or last output has since been removed.
  const first = offsets.entries().next().value;
  if (!first) return;
  const [index, y] = first;
  const center = bounds.y + bounds.height / 2;
  const top = y - index * stride;
  const count = Math.round((2 * (center - top) + gap) / stride);
  if (count <= splitControls.maxParts.max && near(top, columnTop(bounds, count))
    && [...offsets].every(([i, pos]) => i < count && near(pos, top + i * stride))) return 'spaced';

  // Before the gap was introduced, appended items kept the first batch's top.
  const oldTop = y - index * side;
  const originalCount = Math.round((center + 32 - oldTop) * 2 / side);
  if (originalCount >= 1 && originalCount <= Math.max(...offsets.keys()) + 1
    && near(oldTop, center + 32 - originalCount * side / 2)
    && [...offsets].every(([i, pos]) => near(pos, oldTop + i * side))) return 'legacy';
}

// Wire indices follow the preview. Only existing cards and non-empty new
// parts take up space, so a missing slot never shifts another part's binding.
function outputRows(targets: Map<number, string>, parts: string[]) {
  const slots = new Set(targets.keys());
  for (const [index, text] of parts.entries()) if (text) slots.add(index);
  return [...slots].sort((a, b) => a - b);
}

function columnLayout(bounds: Rect, rows: number[], targets: Map<number, string>, occupied: Occupied) {
  const x = bounds.x + bounds.width + resultColumnGap;
  const moving = new Set(targets.values());
  let top = columnTop(bounds, rows.length);
  while (occupied({ x, y: top - gap, width: side, height: rows.length * stride + gap }, moving)) top += stride;
  const positions = new Map<string, number>();
  for (const [row, index] of rows.entries()) {
    const id = targets.get(index);
    if (id) positions.set(id, top + row * stride);
  }
  return { top, positions };
}

function moveResult(node: AppNode, positions: Map<string, number>, bounds: Rect): AppNode {
  const y = positions.get(node.id);
  if (y === undefined || !isCanvasTextNode(node)) return node;
  const splitAutoOffsetY = y - bounds.y;
  if (y === node.position.y && node.data.splitAutoOffsetY === splitAutoOffsetY) return node;
  return { ...node, position: { ...node.position, y }, data: { ...node.data, splitAutoOffsetY } };
}

export function upgradeTightColumn(targets: Map<number, string>, getNode: (id: string) => AppNode | undefined,
  bounds: Rect, occupied: Occupied) {
  if (targets.size < 2 || automaticColumn(targets, getNode, bounds) !== 'legacy') return;
  const { positions } = columnLayout(bounds, outputRows(targets, []), targets, occupied);
  return (nodes: AppNode[]) => nodes.map(node => moveResult(node, positions, bounds));
}

export function planTextResults(id: string, label: string, parts: string[], edges: Edge[],
  getNode: (id: string) => AppNode | undefined, bounds: Rect, occupied: Occupied, source: 'split' | 'concat' = 'split') {
  const targets = textTargets(id, edges);
  const added: AppNode[] = [];
  const wires: Edge[] = [];
  if (!parts.some(Boolean)) return { wires, apply: (nodes: AppNode[]) => nodes };
  const results = new Map<string, TextGenerationResult>();
  const rows = outputRows(targets, parts);
  const automatic = automaticColumn(targets, getNode, bounds);
  const layout = !targets.size || automatic
    ? columnLayout(bounds, rows, targets, occupied)
    : undefined;
  const x = bounds.x + bounds.width + resultColumnGap;
  const positions = layout?.positions ?? new Map<string, number>();
  const noMovingNodes = new Set<string>();
  let nextY = layout?.top ?? columnTop(bounds, rows.filter(index => index < parts.length).length);
  for (const [row, partIndex] of rows.entries()) {
    const text = parts[partIndex];
    let target = getNode(targets.get(partIndex) ?? '');
    if (!layout && target && !target.parentId && target.position.x === x + side / 2) {
      // Append below the actual card when a manual edit prevents recentring.
      nextY = Math.max(nextY, target.position.y + (target.height ?? side) + gap);
    }
    if (!text) continue;
    if (target && (isNodeLocked(target) || target.deletable === false)) return;
    if (!target || !isCanvasTextNode(target)) {
      let y = layout ? layout.top + row * stride : nextY;
      while (!layout && occupied({ x, y: y - gap, width: side, height: side + 2 * gap }, noMovingNodes)) y += stride;
      nextY = y + stride;
      target = createLibraryNode('text', { x, y });
      target.selected = false;
      target.data.textSource = source;
      if (layout && source === 'split') target.data.splitAutoOffsetY = y - bounds.y;
      target.data.label = (partIndex ? 'Text ' + partIndex : 'Text') + ': ' + label;
      added.push(target);
      wires.push({ id: crypto.randomUUID(), source: id, target: target.id, ...textResultHandles,
        reconnectable: false, data: { partIndex } });
    }
    results.set(target.id, localTextResult(text, source));
  }
  return {
    wires,
    apply: (nodes: AppNode[]): AppNode[] => [...nodes, ...added].map(current => {
      const node = moveResult(current, positions, bounds);
      const result = results.get(node.id);
      return result && isCanvasTextNode(node)
        ? { ...node, data: { ...node.data, ...completeTextResult(node.data, result) } } : node;
    }),
  };
}
