import assert from 'node:assert/strict';
import test from 'node:test';
import { sameWorkflowSnapshot } from './sameWorkflowSnapshot.ts';
import { defaultSunburstSettings } from '../nodes/sunburst.ts';
import { workflowSnapshot, type Workflow } from './workflowStorage.ts';
import type { SunburstNode } from '../nodes/types';

const text: SunburstNode = { id: 'text', type: 'sunburst', position: { x: 10, y: 20 }, data: { ...defaultSunburstSettings, imageInputs: 16, composer: { prompt: '中文提示词', quantity: 1, ratio: '1:1' } } };
const source: SunburstNode = { ...text, id: 'source', data: { ...text.data } };
const baseline: Workflow = { nodes: [source, text], edges: [{ id: 'edge', source: 'source', target: 'text', sourceHandle: 'result', targetHandle: 'image-0' }], viewport: { x: 0, y: 0, zoom: 1 }, colorMode: 'dark' };

test('selection, dragging, measured dimensions and resize flags do not dirty a restored canvas', () => {
  const transient: Workflow = {
    ...baseline,
    nodes: [source, { ...text, selected: true, dragging: true, resizing: false, measured: { width: 480, height: 405 } }],
    edges: baseline.edges.map(edge => ({ ...edge, selected: true })),
  };
  assert.ok(sameWorkflowSnapshot(workflowSnapshot(transient), workflowSnapshot(baseline)));
});

test('actual text, graph, geometry, parameters, asset and viewport edits still dirty the canvas', () => {
  const edits: Workflow[] = [
    { ...baseline, nodes: [source, { ...text, data: { ...text.data, composer: { ...text.data.composer!, prompt: 'changed' } } }] },
    { ...baseline, nodes: [source, { ...text, data: { ...text.data, locked: true } }] },
    { ...baseline, nodes: [source, { ...text, position: { x: 11, y: 20 } }] },
    { ...baseline, nodes: [source, { ...text, style: { width: 600 } }] },
    { ...baseline, edges: [] },
    { ...baseline, nodes: [] },
    { ...baseline, viewport: { x: 10, y: 0, zoom: 1 } },
    { ...baseline, viewport: { x: 0, y: 0, zoom: 0.75 } },
    { ...baseline, nodes: [source, { ...text, data: { ...text.data, results: [{ id: 'a', name: 'a.png', kind: 'image' as const, url: 'blob:a' }] } }] },
  ];
  for (const edit of edits) assert.ok(!sameWorkflowSnapshot(workflowSnapshot(edit), workflowSnapshot(baseline)));
  assert.ok(sameWorkflowSnapshot(workflowSnapshot(structuredClone(baseline)), workflowSnapshot(baseline)));
});

test('legacy light mode normalizes without dirtying restored content', () => {
  assert.ok(sameWorkflowSnapshot(workflowSnapshot({ ...baseline, colorMode: 'light' }), workflowSnapshot(baseline)));
});

test('optional fields can be added or removed and equivalent data can have different key order', () => {
  const original = workflowSnapshot(baseline);
  const withParent = { ...original, nodes: [{ ...original.nodes[0], parentId: 'group' }, original.nodes[1]] };
  assert.ok(!sameWorkflowSnapshot(original, withParent));
  assert.ok(!sameWorkflowSnapshot(withParent, original));
  const reordered = { ...source, data: { composer: source.data.composer, ...source.data }, hidden: undefined };
  const equivalent = workflowSnapshot({ ...baseline, nodes: [reordered, text] });
  assert.ok(sameWorkflowSnapshot(original, equivalent));
  assert.ok(sameWorkflowSnapshot(equivalent, original));
});
