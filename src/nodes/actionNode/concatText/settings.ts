import type { Edge } from '@xyflow/react';
import { textOutputValue } from '../../textGeneration.ts';
import type { CanvasText } from '../../types.ts';
import { decodeTextEscapes } from '../shared/textEscapes.ts';

export const concatControls = {
  separator: { kind: 'text', label: '分隔符' },
  prefix: { kind: 'text', label: '前缀' },
  suffix: { kind: 'text', label: '后缀' },
  wrapEachPart: { kind: 'switch', label: '为每段添加前后缀' },
  trimParts: { kind: 'switch', label: '去除首尾空白' },
  skipEmpty: { kind: 'switch', label: '跳过空片段' },
  addHeaders: { kind: 'switch', label: '添加节点标题' },
} as const;

export const concatDefaults = {
  separator: '\\n', prefix: '', suffix: '', wrapEachPart: false, trimParts: false, skipEmpty: true, addHeaders: false,
};
type Settings = typeof concatDefaults;
export type ConcatData = { label: string; locked?: boolean; settings: Partial<Settings> };
export const concatKeys = Object.keys(concatControls) as (keyof Settings)[];

export function concatSettings(raw: Partial<Settings>): Settings {
  return {
    separator: typeof raw.separator === 'string' ? raw.separator : concatDefaults.separator,
    prefix: typeof raw.prefix === 'string' ? raw.prefix : '',
    suffix: typeof raw.suffix === 'string' ? raw.suffix : '',
    wrapEachPart: raw.wrapEachPart === true, trimParts: raw.trimParts === true,
    skipEmpty: raw.skipEmpty !== false, addHeaders: raw.addHeaders === true,
  };
}

export type TextPart = { id: string; label: string; text: string };

// Blank sources keep their wire and rank, but supply no part to the action.
export function inputPart(id: string, data: CanvasText['data']): TextPart[] {
  const text = textOutputValue(data);
  return text.trim() ? [{ id, label: data.label || 'Text', text }] : [];
}

// Each chunk starts at a visual boundary. Joining the chunks gives the exact output.
export function concatText(inputs: TextPart[], raw: Partial<Settings>) {
  const settings = concatSettings(raw);
  const [separator, prefix, suffix] = [settings.separator, settings.prefix, settings.suffix].map(decodeTextEscapes);
  const parts = inputs.filter(part => !settings.skipEmpty || part.text.trim());
  const chunks = parts.map(({ label, text }, index) =>
    (index ? separator : '') + (settings.wrapEachPart || !index ? prefix : '')
    + (settings.addHeaders ? label + '\n' : '') + (settings.trimParts ? text.trim() : text)
    + (settings.wrapEachPart || index === parts.length - 1 ? suffix : ''));
  return { parts, chunks, text: chunks.join('') };
}

// React Flow ignores array-only reorders in controlled graphs. Store ranks on
// the physical wires so undo, copy and restore work without remapping IDs.
export function orderedInputs(edges: Edge[], target: string) {
  const rank = (edge: Edge) => typeof edge.data?.concatIndex === 'number' ? edge.data.concatIndex : Infinity;
  return edges.filter(edge => edge.target === target && edge.targetHandle === 'text')
    .sort((a, b) => rank(a) - rank(b));
}

export function reorderInputs(edges: Edge[], ids: string[], from: string, to: string) {
  const target = edges.find(edge => edge.id === from)?.target;
  if (!target) return edges;
  const slots = orderedInputs(edges, target);
  const visible = new Set(ids);
  const ordered = slots.filter(edge => visible.has(edge.id));
  const start = ordered.findIndex(edge => edge.id === from), end = ordered.findIndex(edge => edge.id === to);
  if (start < 0 || end < 0 || start === end) return edges;
  ordered.splice(end, 0, ordered.splice(start, 1)[0]);
  let index = 0;
  const ranks = new Map(slots.map((edge, i) => [visible.has(edge.id) ? ordered[index++].id : edge.id, i]));
  return edges.map(edge => {
    const concatIndex = ranks.get(edge.id);
    return concatIndex === undefined || edge.data?.concatIndex === concatIndex
      ? edge : { ...edge, data: { ...edge.data, concatIndex } };
  });
}
