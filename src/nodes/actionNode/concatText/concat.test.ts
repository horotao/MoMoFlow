import assert from 'node:assert/strict';
import test from 'node:test';
import { createLibraryNode } from '../../../components/libraryCatalog.ts';
import { migrateLegacyImageGraph } from '../../../persistence/legacyImageMigration.ts';
import { workflowSnapshot } from '../../../persistence/workflowStorage.ts';
import { canConnect, withoutReplacedInput } from '../../connectionRules.ts';
import { duplicateNodes } from '../../duplicateNodes.ts';
import { routedEdges } from '../../router.ts';
import { selectionConnectionChoices } from '../../selectionConnections.ts';
import { generationNodes } from '../../selectionGeneration.ts';
import { textOutputValue } from '../../textGeneration.ts';
import { isCanvasTextNode, type AppNode } from '../../types.ts';
import { localTextResult, planTextResults } from '../shared/textResults.ts';
import { concatDefaults, concatKeys, concatText, inputPart, orderedInputs, reorderInputs } from './settings.ts';

const box = { x: 0, y: 0, width: 384, height: 400 };
const a = { id: 'a', label: '甲', text: ' A  A ' };
const b = { id: 'b', label: '乙', text: '**B**\n第二行' };

test('seven controls produce identical plain preview and output, with boundaries before separators', () => {
  assert.equal(concatKeys.length, 7);
  assert.deepEqual(concatDefaults, { separator: '\\n', prefix: '', suffix: '', wrapEachPart: false,
    trimParts: false, skipEmpty: true, addHeaders: false });
  const joined = concatText([a, b], {});
  assert.deepEqual(joined.chunks, [a.text, '\n' + b.text]);
  assert.equal(joined.text, a.text + '\n' + b.text);
  assert.equal(concatText([a, b], { separator: '' }).text, a.text + b.text);
  const options = { prefix: '[', suffix: ']\\t', separator: ' / ', addHeaders: true, trimParts: true };
  assert.equal(concatText([a, b], options).text, '[甲\nA  A / 乙\n**B**\n第二行]\t');
  assert.equal(concatText([a, b], { ...options, wrapEachPart: true }).text, '[甲\nA  A]\t / [乙\n**B**\n第二行]\t');
  assert.equal(concatText([], options).text, '');
  assert.equal(concatText([a], { prefix: '\\\\n', suffix: '\\n' }).text, '\\n' + a.text + '\n');
});

test('blank composers and cleared results supply no wire input even with Skip Empty Parts off', () => {
  for (const text of ['', '  \n ']) {
    const node = createLibraryNode('text', box);
    node.data.textComposer.prompt = text;
    assert.deepEqual(inputPart('empty', node.data), []);
    node.data.textHistory = [localTextResult('previous output', 'concat')];
    node.data.text = text;
    const parts = inputPart('empty', node.data);
    assert.deepEqual(parts, []);
    for (const skipEmpty of [true, false])
      assert.equal(concatText([a, ...parts, b], { separator: '/', skipEmpty }).text, a.text + '/' + b.text);
    node.data.text = ' restored ';
    assert.equal(inputPart('empty', node.data)[0].text, ' restored ');
  }
});

test('Skip Empty Parts filters explicit empty parts at the action boundary', () => {
  const inputs = [a, { ...a, id: 'empty', text: '' }, b];
  assert.equal(concatText(inputs, { separator: '/' }).text, a.text + '/' + b.text);
  assert.equal(concatText(inputs, { separator: '/', skipEmpty: false }).text, a.text + '//' + b.text);
});

test('direct, multi-selection and routed inputs share a port while other targets retain replacement rules', () => {
  const action = createLibraryNode('concat-text', box), router = createLibraryNode('router', box);
  const sources = [createLibraryNode('text', box), createLibraryNode('text', box)];
  const nodes = [action, router, ...sources];
  const choice = selectionConnectionChoices(nodes, sources.map(n => n.id)).find(c => c.itemId === action.type)!;
  assert.deepEqual(choice.links.map(link => link.targetHandle), ['text', 'text']);
  const [one, two] = choice.links.map((link, i) => ({ ...link, target: action.id, id: String(i) }));
  assert.ok(canConnect(two, nodes, [one]));
  assert.ok(!canConnect(one, nodes, [one]));
  assert.deepEqual(withoutReplacedInput(two, [one], action.type), [one]);
  assert.deepEqual(withoutReplacedInput(two, [one], 'split-text'), []);
  const relay = { ...two, target: router.id, targetHandle: 'in' };
  const via = { ...two, id: 'via', source: router.id, sourceHandle: 'out' };
  assert.ok(canConnect(via, nodes, [one, relay]));
  assert.equal(orderedInputs(routedEdges([one, relay, via]), action.id)[1].source, two.source);
});

test('sort preserves hidden slots, appends new inputs and survives copy, save and legacy migration', () => {
  const action = createLibraryNode('concat-text', box);
  const sources = Array.from({ length: 4 }, () => createLibraryNode('text', box));
  const nodes = [action, ...sources];
  const wires = sources.map((n, i) => ({ id: String(i), source: n.id, sourceHandle: 'text', target: action.id, targetHandle: 'text' }));
  const sorted = reorderInputs(wires.slice(0, 3), ['0', '2'], '2', '0');
  const edges = [...sorted, wires[3]];
  const expected = ['2', '1', '0', '3'];
  assert.deepEqual(orderedInputs(edges, action.id).map(e => e.id), expected);
  const graph = workflowSnapshot({ nodes, edges, colorMode: 'dark', viewport: { x: 0, y: 0, zoom: 1 } });
  const legacy = { id: 'old', type: 'text', position: box, data: { text: '' } } as AppNode;
  for (const extra of [[], [legacy]]) {
    const restored = migrateLegacyImageGraph([...graph.nodes, ...extra], graph.edges);
    assert.deepEqual(orderedInputs(restored.edges, action.id).map(e => e.id), expected);
  }
  const copy = duplicateNodes(nodes, edges, nodes.map(n => n.id));
  assert.deepEqual(orderedInputs(copy.edges, copy.ids.get(action.id)!).map(e => e.source),
    expected.map(i => copy.ids.get(sources[Number(i)].id)));
});

test('run writes one editable local result, respects locks, prevents cycles and appends history', () => {
  const action = createLibraryNode('concat-text', box);
  const first = planTextResults(action.id, action.data.label, ['A'], [], () => undefined, box, () => false, 'concat')!;
  const nodes = first.apply([action]);
  const result = nodes.filter(isCanvasTextNode)[0];
  assert.equal(result.data.textSource, 'concat');
  assert.deepEqual(generationNodes(nodes), []);
  assert.equal(migrateLegacyImageGraph(nodes, first.wires).edges.length, 1);
  assert.ok(!canConnect({ source: result.id, sourceHandle: 'text', target: action.id, targetHandle: 'text' }, nodes, first.wires));
  const rerun = () => planTextResults(action.id, action.data.label, ['B'], first.wires,
    id => nodes.find(n => n.id === id), box, () => false, 'concat');
  result.data.locked = true;
  assert.equal(rerun(), undefined);
  result.data.locked = false;
  const next = rerun()!;
  assert.equal(next.wires.length, 0);
  const updated = next.apply(nodes).filter(isCanvasTextNode)[0];
  assert.equal(textOutputValue(updated.data), 'B');
  assert.deepEqual(updated.data.textHistory?.map(r => [r.model, r.text]), [['concat-text', 'A'], ['concat-text', 'B']]);
});
