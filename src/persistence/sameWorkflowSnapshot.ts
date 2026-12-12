import type { Workflow } from './workflowStorage';

function canonicalJson(value: unknown) {
  return JSON.stringify(value, (_key, value: unknown) => {
    if (value && typeof value === 'object' && !Array.isArray(value)) {
      return Object.fromEntries(Object.entries(value).sort(([a], [b]) => a.localeCompare(b)));
    }
    return value;
  });
}

// Snapshots strip transient React Flow fields. Most values still share their
// references, including image histories and generation metadata on every drag.
function sameFields<T extends object>(a: T, b: T) {
  if (a === b) return true;
  for (const key in a) {
    if (a[key] !== b[key] && canonicalJson(a[key]) !== canonicalJson(b[key])) return false;
  }
  for (const key in b) {
    if (!(key in a) && canonicalJson(b[key]) !== undefined) return false;
  }
  return true;
}

export function sameWorkflowSnapshot(a: Workflow, b: Workflow) {
  if (a === b) return true;
  const aSources = a.techniqueSources ?? [];
  const bSources = b.techniqueSources ?? [];
  return a.nodes.length === b.nodes.length && a.edges.length === b.edges.length
    && aSources.length === bSources.length
    && a.colorMode === b.colorMode && sameFields(a.viewport, b.viewport)
    && a.nodes.every((node, i) => sameFields(node, b.nodes[i]))
    && a.edges.every((edge, i) => sameFields(edge, b.edges[i]))
    && aSources.every((source, i) => sameFields(source, bSources[i]));
}
