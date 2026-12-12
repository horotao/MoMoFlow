import assert from 'node:assert/strict';
import test from 'node:test';
import { packageTechnique } from '../../nodes/technique.ts';
import { libraryNodeFactories as create } from '../libraryCatalog.ts';
import { candidates, initialListing } from './model.ts';
import { workflowPreviewGraph } from './workflowPreviewGraph.ts';
import { characterLockGraph } from './characterLock.ts';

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

test('Mixed aspect ratios resize the content, frame and stacks without stretching text or moving the ports off the frame', () => {
  const picture = (id: string, imageRatio: string) => ({ id, name: id, kind: 'image' as const, imageRatio });
  const { nodes } = workflowPreviewGraph({
    label: 'mixed',
    inputs: [picture('tall', '3:4'), picture('wide', '4:3')],
    internal: [picture('middle', '2:1'), { id: 'text', name: 'text', kind: 'text' }, picture('full', '2:3')],
    outputs: [picture('result', 'auto'), picture('square', '1:1')],
    edges: [
      { id: 'a', source: 'tall', target: 'middle' },
      { id: 'b', source: 'wide', target: 'middle' },
      { id: 'ref', source: 'tall', target: 'text' },
      { id: 'c', source: 'text', target: 'full' },
      { id: 'd', source: 'middle', target: 'full' },
      { id: 'e', source: 'full', target: 'result' },
      { id: 'f', source: 'full', target: 'square' },
    ],
  });
  const tile = (id: string) => nodes.find(n => n.id === 'node:' + id)!;
  const dimensions = (id: string) => [tile(id).width, tile(id).height];
  assert.deepEqual(dimensions('tall'), [424, 552]);
  assert.deepEqual(dimensions('wide'), [552, 424]);
  assert.deepEqual(dimensions('middle'), [768, 384]);
  assert.deepEqual(dimensions('full'), [384, 576]);
  assert.deepEqual(dimensions('text'), [384, 384]);
  assert.deepEqual(dimensions('result'), [424, 616]);
  assert.deepEqual(dimensions('square'), [424, 424]);
  const right = (id: string) => tile(id).position.x + tile(id).width!;
  assert.equal(right('tall'), right('wide'));
  for (const [top, bottom] of [['tall', 'wide'], ['result', 'square'], ['middle', 'text']]) {
    assert.ok(tile(top).position.y + tile(top).height! <= tile(bottom).position.y - 64);
  }
  const frame = nodes.find(n => n.id === 'frame')!;
  assert.ok(right('middle') < tile('full').position.x);
  assert.equal(right('full') + 64, frame.width);
  assert.equal(tile('text').position.y + tile('text').height! + 64, frame.height! / 2);
  assert.equal(nodes.find(n => n.id === 'port:result')!.position.x + 11, frame.width);
});

test('Old previews can recover dimensions from loaded URLs without changing the saved view', () => {
  const image = { id: 'old', kind: 'image' as const, name: 'old', value: 'blob:old' };
  const view = { label: '', inputs: [], internal: [], outputs: [image], edges: [] };
  const preview = workflowPreviewGraph(view, new Map([['blob:old', '1920:1080']]));
  const tile = preview.nodes.find(n => n.data.role === 'output')!;
  assert.equal(tile.width, 723);
  assert.equal(tile.height, 424);
  assert.equal('imageRatio' in image, false);
});

test('Character Lock reserves portrait space for full body steps before any images are generated', () => {
  const { data, images } = characterLockGraph();
  const { nodes } = workflowPreviewGraph(data);
  const middle = nodes.find(n => n.id === 'node:' + images.body.id)!;
  assert.deepEqual([middle.width, middle.height], [384, 512]);
  assert.deepEqual(nodes.filter(n => n.data.role === 'output').map(n => n.height), [424, 424, 424, 552, 552, 552]);
});
