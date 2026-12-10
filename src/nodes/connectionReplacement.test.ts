import test from 'node:test';
import assert from 'node:assert/strict';
import { canConnect, withoutReplacedInput } from './connectionRules.ts';
import { defaultSunburstSettings } from './sunburst.ts';
import type { SunburstNode } from './types';

test('Image input replacement keeps other slots and rejects loops, duplicates and locked targets', () => {
  const nodes: SunburstNode[] = ['a', 'b', 'c', 'd'].map(id => ({ id, type: 'sunburst', position: { x: 0, y: 0 },
    data: { ...defaultSunburstSettings, imageInputs: 16, composer: { prompt: '', quantity: 1, ratio: '1:1' } } }));
  const link = (source: string, target: string, index: number) => ({ id: source + target, source, target, sourceHandle: 'result', targetHandle: 'image-' + index });
  const edges = [link('a', 'b', 0), link('d', 'b', 1)];
  const replacement = link('c', 'b', 0);
  assert.ok(canConnect(replacement, nodes, edges));
  assert.deepEqual(withoutReplacedInput(replacement, edges), [edges[1]]);
  for (const invalid of [link('a', 'b', 1), link('b', 'a', 0), link('a', 'a', 0), link('c', 'b', 16)]) {
    assert.equal(canConnect(invalid, nodes, edges), false);
  }
  nodes[1].data.locked = true;
  assert.equal(canConnect(replacement, nodes, edges), false);
});

test('Nano Banana 3 accepts 14 image wires, permits replacement and restores capacity on model switch', () => {
  const target: SunburstNode = { id: 'target', type: 'sunburst', position: { x: 0, y: 0 },
    data: { ...defaultSunburstSettings, imageInputs: 16, composer: { prompt: '', quantity: 1, ratio: '1:1',
      selection: { modelIds: ['nano-banana-3'], multiple: false, autoSelect: false } } } };
  const sources = Array.from({ length: 15 }, (_, i) => ({ ...target, id: String(i) }));
  const nodes = [target, ...sources];
  const wires = sources.map(({ id }) => ({ id, source: id, target: target.id, sourceHandle: 'result', targetHandle: 'image-' + id }));
  const full = wires.slice(0, 14);
  assert.ok(canConnect(wires[13], nodes, full.slice(0, 13)));
  assert.equal(canConnect(wires[14], nodes, full), false);
  assert.ok(canConnect({ ...wires[14], targetHandle: 'image-0' }, nodes, full));
  assert.ok(canConnect(wires[14], nodes, full.slice(1)));
  target.data.composer!.selection!.modelIds = ['gpt-image-2-6', 'nano-banana-3'];
  assert.equal(canConnect(wires[14], nodes, full), false);
  target.data.composer!.selection!.modelIds = ['gpt-image-2-6'];
  assert.ok(canConnect(wires[14], nodes, full));
});
