import test from 'node:test';
import assert from 'node:assert/strict';
import type { Edge } from '@xyflow/react';
import { sameEdgeConnections } from './sameEdgeConnections.ts';
import { routedEdges } from './router.ts';

const edges: Edge[] = [
  { id: 'a', source: 'image', sourceHandle: 'result', target: 'router', targetHandle: 'in' },
  { id: 'b', source: 'router', sourceHandle: 'out', target: 'consumer', targetHandle: 'image-0' },
];

test('selecting wires preserves reference geometry, including routed inputs', () => {
  const selected = edges.map(edge => ({ ...edge, selected: true, style: { opacity: 1 } }));
  assert.equal(sameEdgeConnections(edges, selected), true);
  assert.deepEqual(routedEdges(edges).map(edge => [edge.id, edge.source, edge.targetHandle]),
    routedEdges(selected).map(edge => [edge.id, edge.source, edge.targetHandle]));
});

test('adding, removing, reordering and reconnecting any handle refreshes references', () => {
  assert.equal(sameEdgeConnections(edges, [...edges, { ...edges[1], id: 'c' }]), false);
  assert.equal(sameEdgeConnections(edges, edges.slice(1)), false);
  assert.equal(sameEdgeConnections(edges, [...edges].reverse()), false);
  for (const field of ['id', 'source', 'sourceHandle', 'target', 'targetHandle']) {
    assert.equal(sameEdgeConnections(edges, [{ ...edges[0], [field]: 'changed' }, edges[1]]), false, field);
  }
  const reconnected = [{ ...edges[0], source: 'replacement' }, edges[1]];
  assert.equal(routedEdges(reconnected)[1].source, 'replacement');
  assert.equal(sameEdgeConnections(edges, reconnected), false);
  assert.equal(sameEdgeConnections(edges, edges.map(edge => ({ ...edge }))), true);
});
