import assert from 'node:assert/strict';
import test from 'node:test';
import { libraryNodeFactories as create } from '../libraryCatalog.ts';
import { packageTechnique } from '../../nodes/technique.ts';
import { techniqueSummary } from './techniqueSummary.ts';
import {
  availableInputs,
  reachableOutputs,
  graphError,
  candidates,
  canOmit,
  initialListing,
  ready,
  validSlots,
} from './model.ts';

const pos = { x: 0, y: 0 };
const edge = (source: string, target: string) => ({ id: source + target, source, target });
function prompt(text: string) {
  const n = create.text(pos);
  n.data.textComposer!.prompt = text;
  return n;
}
test('Builder uses the selected result, skips empty nodes and follows routed connections', () => {
  const a = prompt('cup'),
    b = create.image(pos);
  b.data.results = ['first', 'last'].map((id) => ({
    id,
    kind: 'image' as const,
    name: id,
    width: 10,
    height: 10,
    url: id + '.png',
  }));
  b.data.activeResultId = 'first';
  const graph = candidates(
    [a, b, prompt('')],
    [
      { ...edge(a.id, 'r'), targetHandle: 'in' },
      { ...edge('r', b.id), sourceHandle: 'out' },
    ]
  );
  assert.deepEqual(
    graph.inputs.map((i) => i.presets),
    [['cup']]
  );
  assert.deepEqual(
    graph.outputs.map((i) => i.presets),
    [['first.png']]
  );
  assert.equal(graph.edges[0].source, a.id);
  assert.equal(canOmit(a.id, graph.inputs, graph.edges), false);
});
test('Optional inputs must leave another source for every affected consumer', () => {
  const a = prompt('a'),
    b = prompt('b'),
    edges = [edge(a.id, 'x'), edge(b.id, 'x')];
  const { inputs } = candidates([a, b], edges);
  assert.ok(canOmit(a.id, inputs, edges));
  assert.equal(canOmit(a.id, inputs, [...edges, edge(a.id, 'y')]), false);
  inputs[0].optional = true;
  assert.equal(canOmit(b.id, inputs, edges), false);
});
test('Empty steps and blank labels cannot advance. Local save only requires a name', () => {
  const a = prompt('example');
  const { inputs, outputs } = candidates([a], [edge(a.id, 'empty')]);
  assert.ok(validSlots(inputs));
  assert.equal(validSlots(outputs), false);
  assert.equal(validSlots([{ ...inputs[0], name: '  ' }]), false);
  const listing = { ...initialListing, name: 'Cup', description: 'Example' };
  assert.equal(ready({ ...listing, name: '  ' }), false);
  assert.ok(ready({ ...listing, description: '' }));
});
test('An embedded prompt is selectable before generation and exposes its own result afterwards', () => {
  const n = create.image(pos);
  n.data.composer!.prompt = 'ceramic cup';
  const empty = candidates([n], []);
  assert.equal(empty.inputs[0].promptFor, n.id);
  assert.deepEqual(empty.outputs, []);
  n.data.results = [{ id: 'a', kind: 'image', name: 'cup', url: 'cup.png' }];
  const graph = candidates([n], []);
  assert.equal(graph.inputs.length, 1);
  assert.deepEqual(
    reachableOutputs(graph, graph.inputs).map((i) => i.id),
    [n.id]
  );
  assert.equal(graphError(graph, graph.inputs, graph.outputs, [n]), '');
  const source = prompt('override');
  const wired = candidates([source, n], [{ ...edge(source.id, n.id), targetHandle: 'prompt' }]);
  assert.deepEqual(
    wired.inputs.map((i) => i.id),
    [source.id]
  );
});
test('With prompt-only text nodes, only connected terminal results are offered, and every selected input needs a path to an output', () => {
  const [a, b, m, x, y] = ['a', 'b', 'middle', 'x', 'y'].map(prompt);
  const nodes = [a, b, m, x, y],
    edges = [edge(a.id, m.id), edge(m.id, x.id), edge(b.id, y.id)];
  const graph = candidates(nodes, edges);
  const outputs = reachableOutputs(graph, [graph.inputs[0]]);
  assert.deepEqual(
    outputs.map((i) => i.id),
    [x.id]
  );
  assert.match(graphError(graph, graph.inputs, outputs, nodes), /未连接/);
  assert.equal(graphError(graph, graph.inputs, graph.outputs, nodes), '');
  const cyclic = candidates(nodes, [...edges, edge(m.id, m.id)]);
  assert.match(graphError(cyclic, cyclic.inputs, cyclic.outputs, nodes), /循环/);
  assert.equal(graphError(cyclic, [cyclic.inputs[1]], [cyclic.outputs[1]], nodes), '');
});

test('Disconnected text is excluded. A wired generator can expose either its prompt or its result', () => {
  const a = create.image(pos),
    b = create.image(pos),
    standalone = prompt('isolated');
  a.data.composer!.prompt = 'cup';
  a.data.results = [{ id: 'a', kind: 'image', name: 'cup', url: 'cup.png' }];
  const graph = candidates([a, b, standalone], [edge(a.id, b.id)]);
  const [text, image] = graph.inputs;
  assert.equal(graph.inputs.length, 2);
  assert.equal(text.promptFor, a.id);
  assert.equal(image.id, a.id);
  assert.deepEqual(availableInputs(graph, [text]), [text]);
  assert.deepEqual(availableInputs(graph, [image]), [image]);
  assert.deepEqual(reachableOutputs(graph, [text]), []);
});

test('A finished intermediate text can supply an input or a downstream output', () => {
  const original = prompt('original');
  const middle = prompt('shorten this');
  middle.data.text = 'short result';
  const [reference, direct, final] = ['reference', 'direct', 'final'].map(name => {
    const n = create.image(pos);
    n.data.results = [{ id: name, kind: 'image', name, url: name + '.png' }];
    return n;
  });
  const graph = candidates([original, reference, middle, direct, final], [
    edge(original.id, middle.id), edge(original.id, direct.id), edge(reference.id, direct.id),
    edge(middle.id, final.id), edge(reference.id, final.id),
  ]);
  const [text, image, shortened] = graph.inputs;
  assert.deepEqual(graph.inputs.map(i => i.id), [original.id, reference.id, middle.id]);
  assert.deepEqual(shortened.presets, ['short result']);
  const results = (inputs: typeof graph.inputs) => reachableOutputs(graph, inputs).map(o => o.id);
  assert.deepEqual(results([]), []);
  assert.deepEqual(results([text]), [middle.id, direct.id, final.id]);
  assert.deepEqual(results([image]), [direct.id, final.id]);
  assert.deepEqual(results([shortened]), [final.id]);
  assert.deepEqual(results([text, shortened]), [direct.id, final.id]);
});

test('techniqueSummary extracts packaged generator models, node count and port overview', () => {
  const textInput = prompt('snow cabin');
  const imageOutput = create.image(pos);
  imageOutput.data.results = [{ id: 'out', kind: 'image', name: 'out', url: 'out.png' }];
  const edges = [{ id: 'e1', source: textInput.id, sourceHandle: 'text', target: imageOutput.id, targetHandle: 'prompt' }];
  const graph = candidates([textInput, imageOutput], edges);
  const data = packageTechnique({ ...initialListing, name: '雪景生成' }, graph.inputs, graph.outputs, [textInput, imageOutput], edges);
  const summary = techniqueSummary(data);
  assert.equal(summary.nodeCount, 2);
  assert.equal(summary.portsLabel, '1 入 · 1 出');
  assert.equal(summary.portsDetail, '输入：文本 · 输出：图片');
  assert.equal(summary.models.length, 1);
  assert.ok(summary.models[0].length > 0);
});
