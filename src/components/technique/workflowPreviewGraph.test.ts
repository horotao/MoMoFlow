import assert from 'node:assert/strict';
import test from 'node:test';
import { packageTechnique } from '../../nodes/technique.ts';
import { libraryNodeFactories as create } from '../libraryCatalog.ts';
import { candidates, initialListing } from './model.ts';
import { workflowPreviewGraph } from './workflowPreviewGraph.ts';

const position = { x: 0, y: 0 };
function image() {
  const node = create.image(position);
  node.data.results = [{ id: node.id, name: 'example', url: 'example.png', kind: 'image' }];
  return node;
}

test('Preview keeps each output name and model with its own port, including shared inputs', () => {
  const input = create.text(position);
  input.data.textComposer.prompt = 'example';
  const first = image();
  assert.ok(first.data.composer?.selection);
  first.data.composer.selection.modelIds = ['nano-banana-3'];
  const second = image();
  assert.ok(second.data.composer?.selection);
  second.data.composer.selection.modelIds = ['gpt-image-2-5'];
  const nodes = [input, first, second];
  const edges = [first, second].map(({ id }) => ({ id, source: input.id, target: id, targetHandle: 'prompt' }));
  const { inputs, outputs } = candidates(nodes, edges);
  outputs[0].name = '法线图';
  outputs[1].name = '原色图';
  const data = packageTechnique(initialListing, inputs, outputs.reverse(), nodes, edges);
  const preview = workflowPreviewGraph(data);
  assert.deepEqual(
    preview.nodes.flatMap(({ data }) => data.role === 'output' ? [[data.slot.name, data.model]] : []),
    [['原色图', 'GPT Image 2.5 Sunburst'], ['法线图', 'Nano Banana 3']]
  );
  assert.equal(preview.nodes.filter((n) => n.data.role === 'port').length, 3);
  const source = preview.edges.find((e) => e.source === 'node:' + input.id)?.target;
  assert.equal(preview.edges.filter((e) => e.source === source).length, 2);
  assert.equal(data.graph.edges.length, 2);
});

test('An inline input and a fixed reference meet at the output ring on the frame', () => {
  const fixed = image();
  fixed.data.imageSource = 'imported';
  const result = image();
  assert.ok(result.data.composer);
  result.data.composer.prompt = 'prompt';
  const nodes = [fixed, result];
  const edges = [{ id: 'ref', source: fixed.id, target: result.id, targetHandle: 'image-0' }];
  const { inputs, outputs } = candidates(nodes, edges);
  const input = inputs.find((slot) => slot.promptFor === result.id)!;
  const preview = workflowPreviewGraph(packageTechnique(initialListing, [input], outputs, nodes, edges));
  const frame = preview.nodes.find((n) => n.data.role === 'frame')!;
  const ports = preview.nodes.filter((n) => n.data.role === 'port');
  assert.deepEqual(ports.map((n) => n.position.x + n.width! / 2), [frame.position.x, frame.position.x + frame.width!]);
  assert.ok(ports.every((n) => n.position.y + n.height! / 2 === 0));
  assert.deepEqual(preview.edges.filter((e) => e.target === ports[1].id).map((e) => e.source).sort(),
    ['node:' + fixed.id, ports[0].id].sort());
  assert.ok(preview.nodes.some((n) => n.data.role === 'internal' && n.data.slot?.id === fixed.id));
});
