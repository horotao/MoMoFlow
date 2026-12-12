import { mapRunMedia, type TechniqueRun } from './techniqueHistory.ts';
import type { Edge, Node } from '@xyflow/react';
import type { AppNode, FileAsset } from './types.ts';
import type { Slot, Listing } from '../components/technique/model.ts';

export type TechniqueData = Listing & {
  techniqueId?: string;
  generationDefaultsVersion?: 1;
  runCount?: number;
  runs?: TechniqueRun[];
  label: string;
  locked?: boolean;
  inputs: Slot[];
  outputs: Slot[];
  graph: { nodes: AppNode[]; edges: Edge[] };
};
export type CanvasTechnique = Node<TechniqueData, 'technique'>;

export type TechniqueSourceGraph = {
  id: string;
  techniqueId: string;
  name: string;
  nodeIds: string[];
  listing: Listing;
  inputs: Slot[];
  outputs: Slot[];
};

// Keep an independent copy of just the selected results and their dependencies.
// Real edges (including routers) are needed when unpacking the node later.
export function packageTechnique(
  listing: Listing,
  inputs: Slot[],
  outputs: Slot[],
  nodes: AppNode[],
  edges: Edge[],
  techniqueId?: string
): TechniqueData {
  const included = new Set(outputs.map((o) => o.id));
  for (const id of included) for (const edge of edges) if (edge.target === id) included.add(edge.source);
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const blocks = nodes
    .filter((n) => included.has(n.id))
    .map((n) => {
      const position = { ...n.position };
      const seen = new Set<string>();
      let parent = n.parentId;
      while (parent && !seen.has(parent)) {
        seen.add(parent);
        const group = byId.get(parent);
        if (!group) break;
        position.x += group.position.x;
        position.y += group.position.y;
        parent = group.parentId;
      }
      return {
        ...n,
        position,
        parentId: undefined,
        extent: undefined,
        selected: false,
        dragging: false,
        measured: undefined,
      };
    });
  const name = listing.name.trim();
  return structuredClone({
    ...listing,
    ...(techniqueId ? { techniqueId } : {}),
    generationDefaultsVersion: 1,
    name,
    label: name,
    inputs,
    outputs,
    graph: { nodes: blocks, edges: edges.filter((e) => included.has(e.target) && included.has(e.source)) },
  });
}

function mapSlotsMedia(slots: Slot[], map: (asset: FileAsset) => FileAsset) {
  return slots.map((slot) => {
    const kind = slot.kind;
    if (kind === 'text') return slot;
    return {
      ...slot,
      presets: slot.presets.map((url, i) => map({ id: slot.id + '-' + i, kind, name: slot.name, url }).url),
    };
  });
}

// Slot presets are plain text or media URLs. Only media belongs in the asset store.
export function mapTechniqueMedia(data: TechniqueData, map: (asset: FileAsset) => FileAsset) {
  const cover = data.cover ? map({ id: 'cover', kind: 'image', name: 'cover', url: data.cover }).url : '';
  return {
    ...data,
    cover,
    ...(data.runs && { runs: data.runs.map(run => mapRunMedia(run, map)) }),
    inputs: mapSlotsMedia(data.inputs, map),
    outputs: mapSlotsMedia(data.outputs, map),
  };
}

export function mapTechniqueSourceMedia(
  source: TechniqueSourceGraph,
  map: (asset: FileAsset) => FileAsset
): TechniqueSourceGraph {
  const cover = source.listing.cover
    ? map({ id: 'cover', kind: 'image', name: 'cover', url: source.listing.cover }).url
    : '';
  return {
    ...source,
    listing: { ...source.listing, cover },
    inputs: mapSlotsMedia(source.inputs, map),
    outputs: mapSlotsMedia(source.outputs, map),
  };
}

export function isTechnique(node: AppNode): node is CanvasTechnique {
  return node.type === 'technique' && 'graph' in node.data;
}
