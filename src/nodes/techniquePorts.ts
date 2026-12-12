import { isTechnique } from './technique.ts';
import type { Edge } from '@xyflow/react';
import type { Slot } from '../components/technique/model.ts';
import type { AppNode } from './types.ts';

export const inputPort = (s: Slot) => 'tech-in-' + s.kind + '-' + s.id;
export const outputPort = (s: Slot) => 'tech-out-' + s.id;
export const resultAnchor = (s: Slot) =>
  s.kind === 'image' ? 'blur-origin' : s.kind === 'text' ? 'split-origin' : 'tech-origin';
export function techniqueInputKind(handle?: string | null) {
  const kind = /^tech-in-(text|image|audio|video)-.+/.exec(handle ?? '')?.[1];
  return kind === 'image' ? 'result' : kind === 'text' || kind === 'audio' || kind === 'video' ? kind : undefined;
}
export function techniqueWire(edge: Pick<Edge, 'sourceHandle' | 'targetHandle'>) {
  const kind = techniqueInputKind(edge.targetHandle);
  return kind
    ? edge.sourceHandle === kind || edge.sourceHandle === 'out'
    : !!edge.sourceHandle?.startsWith('tech-out-') &&
        ['blur-origin', 'split-origin', 'tech-origin'].includes(edge.targetHandle ?? '');
}
export function validTechniqueWire(edge: Edge, source?: AppNode, target?: AppNode) {
  if (!source || !target || !techniqueWire(edge)) return false;
  if (isTechnique(target)) return target.data.inputs.some((s) => inputPort(s) === edge.targetHandle);
  return (
    isTechnique(source) &&
    source.data.outputs.some((s) => outputPort(s) === edge.sourceHandle && resultAnchor(s) === edge.targetHandle)
  );
}
