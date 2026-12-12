import type { Edge } from '@xyflow/react';
import { canOmit, reachableOutputs, type candidates, type Listing, type Slot } from '../components/technique/model.ts';
import { isTechnique, type TechniqueData, type TechniqueSourceGraph } from './technique.ts';
import { validTechniqueWire } from './techniquePorts.ts';
import type { AppNode } from './types.ts';

export function createTechniqueSourceGraph(
  id: string,
  techniqueId: string,
  data: TechniqueData
): TechniqueSourceGraph {
  const name = data.name.trim() || data.label.trim();
  const listing: Listing = {
    name,
    description: data.description,
    cover: data.cover,
    fill: data.fill,
    coverOutput: data.coverOutput,
  };
  return structuredClone({
    id,
    techniqueId,
    name,
    nodeIds: data.graph.nodes.map((node) => node.id),
    listing,
    inputs: data.inputs,
    outputs: data.outputs,
  });
}

export function pruneTechniqueSources(
  sources: TechniqueSourceGraph[] | undefined,
  nodes: AppNode[]
): TechniqueSourceGraph[] {
  if (!sources?.length) return [];
  const present = new Set(nodes.map((node) => node.id));
  const kept: TechniqueSourceGraph[] = [];
  for (const source of sources) {
    const nodeIds = source.nodeIds.filter((id) => present.has(id));
    if (nodeIds.length) kept.push(nodeIds.length === source.nodeIds.length ? source : { ...source, nodeIds });
  }
  return kept;
}

// A packaged technique owns its slots, including those shipped without example
// media. Keep them selectable even when the live builder would require a result.
export function packagedCandidates(source: TechniqueSourceGraph, graph: ReturnType<typeof candidates>) {
  const includeSaved = (live: Slot[], saved: Slot[]) => [
    ...saved,
    ...live.filter((slot) => !saved.some((item) => item.id === slot.id)),
  ];
  return {
    ...graph,
    inputs: includeSaved(graph.inputs, source.inputs),
    outputs: includeSaved(graph.outputs, source.outputs),
  };
}

export function hydrateTechniqueDraft(
  source: TechniqueSourceGraph,
  graph: ReturnType<typeof candidates>
): { listing: Listing; inputs: Slot[]; outputs: Slot[] } {
  const inputsById = new Map(graph.inputs.map((slot) => [slot.id, slot]));
  const seenOwners = new Set<string>();
  const hydratedInputs: Slot[] = [];
  for (const saved of source.inputs) {
    const live = inputsById.get(saved.id);
    if (!live || live.kind !== saved.kind) continue;
    const owner = live.promptFor ?? live.id;
    if (seenOwners.has(owner)) continue;
    seenOwners.add(owner);
    hydratedInputs.push({
      ...live,
      name: saved.name.trim() ? saved.name : live.name,
      description: saved.description,
      placeholder: saved.placeholder,
      optional: false,
      presets: [live.presets[0], ...saved.presets.slice(1)],
    });
  }
  for (const [index, item] of hydratedInputs.entries()) {
    const saved = source.inputs.find((slot) => slot.id === item.id);
    if (saved?.optional && !item.promptFor && canOmit(item.id, hydratedInputs, graph.edges)) {
      hydratedInputs[index] = { ...item, optional: true };
    }
  }
  const eligibleOutputs = reachableOutputs(graph, hydratedInputs);
  const outputsById = new Map(eligibleOutputs.map((slot) => [slot.id, slot]));
  const hydratedOutputs: Slot[] = [];
  for (const saved of source.outputs) {
    const live = outputsById.get(saved.id);
    if (!live || live.kind !== saved.kind) continue;
    hydratedOutputs.push({
      ...live,
      name: saved.name.trim() ? saved.name : live.name,
      description: saved.description,
      enabled: saved.enabled.filter((key) => live.settings.includes(key)),
    });
  }
  const listing: Listing = {
    ...source.listing,
    name: source.listing.name || source.name,
    coverOutput: hydratedOutputs.some((output) => output.id === source.listing.coverOutput)
      ? source.listing.coverOutput
      : '',
  };
  return { listing, inputs: hydratedInputs, outputs: hydratedOutputs };
}

export function applyTechniqueUpdate(
  nodes: AppNode[],
  edges: Edge[],
  techniqueId: string,
  nextData: TechniqueData
): { nodes: AppNode[]; edges: Edge[]; updatedIds: string[] } {
  const updatedIds: string[] = [];
  const nextNodes = nodes.map((node) => {
    if (!isTechnique(node) || (node.data.techniqueId ?? node.id) !== techniqueId) return node;
    updatedIds.push(node.id);
    const cloned = structuredClone(nextData);
    return {
      ...node,
      data: {
        ...cloned,
        techniqueId,
        runs: node.data.runs,
        locked: node.data.locked,
      },
    };
  });
  if (!updatedIds.length) return { nodes, edges, updatedIds };
  const updatedSet = new Set(updatedIds);
  const byId = new Map(nextNodes.map((node) => [node.id, node]));
  const nextEdges = edges.filter((edge) => {
    if (!updatedSet.has(edge.source) && !updatedSet.has(edge.target)) return true;
    return validTechniqueWire(edge, byId.get(edge.source), byId.get(edge.target));
  });
  return { nodes: nextNodes, edges: nextEdges, updatedIds };
}
