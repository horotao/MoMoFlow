import { isTechnique } from '../../nodes/technique';
import { useReactFlow } from '@xyflow/react';
import { flushSync } from 'react-dom';
import { useModelTaskStore } from '../useModelTasks';
import { measureAsset } from '../../nodes/fileMedia';
import type { AppNode, FileAsset } from '../../nodes/types';
import { material, placeInput, type Value } from '../../nodes/techniqueRun';
import { inputPort } from '../../nodes/techniquePorts';
import type { Slot } from './model';

export async function presetValue(slot: Slot, value: string): Promise<Value> {
  if (slot.kind === 'text') return value;
  const asset: FileAsset = { id: crypto.randomUUID(), kind: slot.kind, name: slot.name, url: value };
  return measureAsset(asset);
}

export function useAddTechniqueInput(id: string) {
  const flow = useReactFlow<AppNode>();
  const { feedback } = useModelTaskStore();
  const focus = (target: string) => {
    flow.setNodes((all) => all.map((n) => ({ ...n, selected: n.id === target })));
    void flow.fitView({ nodes: [{ id: target }, { id }], padding: 0.55, duration: 240, maxZoom: flow.getZoom() });
  };
  function add(slot: Slot, value?: Value) {
    const current = flow.getNode(id);
    if (
      !current ||
      !isTechnique(current) ||
      current.data.locked ||
      feedback.getTasks().some((task) => task.nodeId === id && task.state === 'running') ||
      flow.getEdges().some((e) => e.target === id && e.targetHandle === inputPort(slot))
    )
      return;
    const source = placeInput(
      material(slot, value),
      flow.getNodesBounds([id]),
      flow.getNodes().map((n) => flow.getNodesBounds([n.id]))
    );
    flushSync(() => {
      flow.setNodes((old) => [...old.map((n) => (n.selected ? { ...n, selected: false } : n)), source]);
      flow.setEdges((old) => [
        ...old,
        {
          id: crypto.randomUUID(),
          source: source.id,
          target: id,
          sourceHandle: slot.kind === 'image' ? 'result' : slot.kind,
          targetHandle: inputPort(slot),
        },
      ]);
    });
    requestAnimationFrame(() => focus(source.id));
  }

  return add;
}
