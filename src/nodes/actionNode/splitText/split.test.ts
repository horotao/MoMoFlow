import assert from 'node:assert/strict';
import test from 'node:test';
import { createLibraryNode } from '../../../components/libraryCatalog.ts';
import { migrateLegacyImageGraph } from '../../../persistence/legacyImageMigration.ts';
import { workflowSnapshot } from '../../../persistence/workflowStorage.ts';
import { portChoices } from '../../connectionRecommendations.ts';
import { canConnect } from '../../connectionRules.ts';
import { duplicateNodes } from '../../duplicateNodes.ts';
import { routedEdges } from '../../router.ts';
import { selectTextResult, textGenerationInput, textOutputValue } from '../../textGeneration.ts';
import { isCanvasTextNode, type AppNode } from '../../types.ts';
import { generationNodes } from '../../selectionGeneration.ts';
import { planTextResults, textTargets, upgradeTightColumn } from '../shared/textResults.ts';
import { splitCharacterCount, splitControls, splitDefaults, splitSettings, splitText, visibleSplitKeys } from './settings.ts';

test('Split Text exposes only the active mode field and keeps the FLORA defaults and limits', () => {
  assert.deepEqual(splitDefaults, { splitMode: 'separator', separator: ',', linesPerPart: 10, charsPerPart: 1000,
    trimParts: true, skipEmpty: true, maxParts: 25 });
  const common = ['trimParts', 'skipEmpty', 'maxParts'];
  assert.deepEqual(visibleSplitKeys('separator'), ['splitMode', 'separator', ...common]);
  assert.deepEqual(visibleSplitKeys('lines'), ['splitMode', 'linesPerPart', ...common]);
  assert.deepEqual(visibleSplitKeys('charCount'), ['splitMode', 'charsPerPart', ...common]);
  for (const mode of ['paragraph', 'bullets'] as const) assert.deepEqual(visibleSplitKeys(mode), ['splitMode', ...common]);
  assert.equal(splitControls.charsPerPart.step, 100);
  assert.equal(splitControls.charsPerPart.inputStep, 1);
  assert.deepEqual(splitSettings({ linesPerPart: 9999, charsPerPart: 200000, maxParts: 900 }),
    { ...splitDefaults, linesPerPart: 1000, charsPerPart: 100000, maxParts: 200 });
  assert.deepEqual(splitText('abcd', { splitMode: 'charCount', charsPerPart: 0, maxParts: -1 }), ['a']);
});

test('literal separators, escaped newlines and whitespace cleanup precede truncation', () => {
  assert.deepEqual(splitText('甲，乙,丙.* 丁 .*.*  .*戊.*己', { separator: '.*', maxParts: 3 }), ['甲，乙,丙', '丁', '戊']);
  assert.deepEqual(splitText('A\nB\\nC\r\nD', { separator: '\\n' }), ['A', 'B\\nC', 'D']);
  assert.deepEqual(splitText('红| 绿 | |蓝||紫', { separator: '|', trimParts: false, skipEmpty: false }), ['红', ' 绿 ', ' ', '蓝', '', '紫']);
  assert.deepEqual(splitText(', A ,,', { skipEmpty: false }), ['', 'A', '', '']);
  assert.deepEqual(splitText('A,B,C,D', { maxParts: 2 }), ['A', 'B']);
  assert.deepEqual(splitText('A，B,C', { separator: '，' }), ['A', 'B,C']);
  assert.deepEqual(splitText('A,B', { separator: '' }), ['A,B']);
  assert.equal(splitText('a,'.repeat(300), { maxParts: 200 }).length, 200);
});

test('line endings match after decoding the separator, preserving literal backslashes', () => {
  for (const separator of ['\\n', '\\r', '\\r\\n', '\r', '\r\n'])
    assert.deepEqual(splitText('A\r\nB\rC\nD', { separator }), ['A', 'B', 'C', 'D']);
  assert.deepEqual(splitText('A\n--\nB', { separator: '\\r\\n--\\r' }), ['A', 'B']);
  assert.deepEqual(splitText('A\\rB\nC', { separator: '\\\\r' }), ['A', 'B\nC']);
});

test('paragraphs preserve single line breaks, lines count blank lines before trimming', () => {
  assert.deepEqual(splitText('甲\n乙\n\n丙\n   \n丁\n\n\n戊', { splitMode: 'paragraph' }), ['甲\n乙', '丙', '丁', '戊']);
  assert.deepEqual(splitText('甲\n乙\n\n丙\n丁\n戊\n己', { splitMode: 'lines', linesPerPart: 2, trimParts: false }),
    ['甲\n乙', '\n丙', '丁\n戊', '己']);
});

test('bullets strip supported line prefixes only, retaining introductions, indentation boundaries and continuations', () => {
  const splitMode = 'bullets';
  assert.deepEqual(splitText('前言\n说明\n- 苹果\n续行\n  * 香蕉\n+ 梨\n• 桃\n1. 橙\n2) 枣\n3、李\n一、茶\n① 水\n▪ 饼\n-无空格', { splitMode }),
    ['前言\n说明', '苹果\n续行', '香蕉\n+ 梨', '桃', '橙', '枣\n3、李\n一、茶\n① 水', '饼\n-无空格']);
  assert.deepEqual(splitText('◦ 小圆\n‣ 三角\n12. 多位\n(1) 括号\n1.无空格', { splitMode }), ['小圆', '三角', '多位\n(1) 括号\n1.无空格']);
  assert.deepEqual(splitText('第一行\n第二行\n\n第三行', { splitMode }), ['第一行\n第二行\n\n第三行']);
});

test('character chunks count whitespace before trimming and keep the final short chunk', () => {
  const settings = { splitMode: 'charCount', charsPerPart: 3 } as const;
  assert.deepEqual(splitText('甲乙A B CD。尾', settings), ['甲乙A', 'B', 'CD。', '尾']);
  assert.deepEqual(splitText('A😀BCDEFG', settings), ['A😀B', 'CDE', 'FG']);
});

test('character chunks keep emoji and combining sequences intact at every boundary', () => {
  const splitMode = 'charCount';
  assert.deepEqual(splitText('春🌸夏', { splitMode, charsPerPart: 2 }), ['春🌸', '夏']);
  const characters = ['👨‍👩‍👧‍👦', '👍🏽', '🇨🇳', '❤️', 'e\u0301', '尾'];
  assert.equal(splitCharacterCount('春🌸'), 2);
  assert.equal(splitCharacterCount(''), 0);
  assert.equal(splitCharacterCount(characters.join('')), characters.length);
  assert.deepEqual(splitText(characters.join(''), { splitMode, charsPerPart: 1 }), characters);
  assert.deepEqual(splitText(' 🌸👩🏽‍💻夏', { splitMode, charsPerPart: 1, maxParts: 2 }), ['🌸', '👩🏽‍💻']);
});

const box = { x: 0, y: 0, width: 384, height: 351 };
test('text and routed text connect, image and batch do not, and result wires survive graph recovery', () => {
  const action = createLibraryNode('split-text', box);
  const text = createLibraryNode('text', box), image = createLibraryNode('image', box);
  const router = createLibraryNode('router', box), batch = createLibraryNode('batch', box);
  const nodes = [action, text, image, router, batch];
  const input = { id: 'input', source: text.id, sourceHandle: 'text', target: action.id, targetHandle: 'text' };
  assert.ok(canConnect(input, nodes, []));
  assert.ok(!canConnect({ ...input, source: image.id, sourceHandle: 'result' }, nodes, []));
  assert.ok(!canConnect({ ...input, source: batch.id, sourceHandle: 'batch' }, nodes, []));
  assert.deepEqual(portChoices({ direction: 'target', handleId: 'text' }, action).map(c => c.itemId), ['text', 'router']);
  const relay = { ...input, id: 'relay', target: router.id, targetHandle: 'in' };
  const incoming = { ...input, source: router.id, sourceHandle: 'out' };
  assert.ok(canConnect(incoming, nodes, [relay]));
  assert.equal(routedEdges([relay, incoming])[1].source, text.id);
  const plan = planTextResults(action.id, 'Split Text', ['A', 'B'], [], () => undefined, box, () => false)!;
  const graph = workflowSnapshot({ nodes: plan.apply(nodes), edges: [input, ...plan.wires], colorMode: 'dark', viewport: { x: 0, y: 0, zoom: 1 } });
  for (const extra of [[], [{ id: 'old', type: 'text', position: box, data: { text: '' } } as AppNode]]) {
    const restored = migrateLegacyImageGraph([...graph.nodes, ...extra], graph.edges);
    assert.deepEqual(JSON.parse(JSON.stringify(restored.edges)), [input, ...plan.wires]);
    assert.ok(restored.nodes.some(node => node.id === action.id));
  }
});

test('reruns preserve independent editable results, history and downstream wires across missing slots and shorter output', () => {
  const first = planTextResults('s', 'Split Text', ['A', 'B', 'C'], [], () => undefined, box, rect => rect.y < 400)!;
  const nodes = first.apply([]).filter(isCanvasTextNode);
  assert.equal(new Set(nodes.map(n => n.position.y)).size, 3);
  assert.ok(nodes.every(n => n.position.y >= 400));
  const [a, , c] = nodes;
  a.data.label = '保留名称';
  a.data.textComposer.prompt = '保留提示词';
  const get = (id: string) => nodes.find(n => n.id === id);
  const edges = [first.wires[0], first.wires[2]];
  const second = planTextResults('s', 'Split Text', ['新', ''], edges, get, box, () => false)!;
  const next = second.apply(nodes).filter(isCanvasTextNode);
  assert.deepEqual(second.wires, []);
  assert.deepEqual(next.map(n => textOutputValue(n.data)), ['新', 'B', 'C']);
  assert.equal(next[0].data.label, '保留名称');
  assert.equal(next[0].data.textHistory?.length, 2);
  const older = selectTextResult(next[0].data, next[0].data.textHistory![0]);
  assert.equal(older.text, 'A');
  assert.equal(older.textComposer.prompt, '保留提示词');
  const consumer = createLibraryNode('text', box);
  assert.equal(textGenerationInput(consumer.id, [...next, consumer], [{ id: 'feed', source: a.id, sourceHandle: 'text', target: consumer.id, targetHandle: 'text' }]).prompt, '新');
  c.data.locked = true;
  assert.equal(planTextResults('s', 'Split Text', ['x', 'y', 'z'], edges, get, box, () => false), undefined);
});

test('empty preview slots preserve indices without creating blank cards or gaps', () => {
  const parts = splitText(',A,  ,,C,', { skipEmpty: false });
  assert.deepEqual(parts, ['', 'A', '', '', 'C', '']);
  const plan = planTextResults('s', 'Split Text', parts, [], () => undefined, box, () => false)!;
  assert.deepEqual(plan.wires.map(w => w.data?.partIndex), [1, 4]);
  assert.deepEqual(plan.apply([]).filter(isCanvasTextNode).map(n => [n.data.text, n.position.y]),
    [['A', -240.5], ['C', 207.5]]);
  const compact = planTextResults('s', 'Split Text', splitText('A,,C', {}), [], () => undefined, box, () => false)!;
  assert.deepEqual(compact.wires.map(w => w.data?.partIndex), [0, 1]);
});

test('filling then clearing a slot preserves its result, history, wire and downstream value', () => {
  const first = planTextResults('s', 'Split Text', ['A', '', 'C'], [], () => undefined, box, () => false)!;
  const pair = first.apply([]);
  assert.deepEqual(first.wires.map(w => w.data?.partIndex), [0, 2]);
  const fill = planTextResults('s', 'Split Text', ['A', 'B', 'C'], first.wires, id => pair.find(n => n.id === id), box, () => false)!;
  assert.deepEqual(fill.wires.map(w => w.data?.partIndex), [1]);
  const three = fill.apply(pair).filter(isCanvasTextNode).sort((a, b) => a.position.y - b.position.y);
  assert.deepEqual(three.map(n => n.data.text), ['A', 'B', 'C']);
  const middle = three[1];
  const consumer = createLibraryNode('text', box);
  const edges = [...first.wires, ...fill.wires, { id: 'feed', source: middle.id, sourceHandle: 'text', target: consumer.id, targetHandle: 'text' }];
  const get = (id: string) => three.find(n => n.id === id);
  const clear = planTextResults('s', 'Split Text', ['X', '', 'Z'], edges, get, box, () => false)!;
  const next = clear.apply(three).filter(isCanvasTextNode);
  assert.deepEqual(clear.wires, []);
  assert.deepEqual(next.map(n => n.data.text), ['X', 'B', 'Z']);
  assert.equal(next[1], middle);
  assert.equal(textGenerationInput(consumer.id, [...next, consumer], edges).prompt, 'B');
});

test('all-empty runs leave the graph untouched, including existing results', () => {
  const first = planTextResults('s', 'Split Text', ['A'], [], () => undefined, box, () => false)!;
  for (const nodes of [[], first.apply([])]) {
    const empty = planTextResults('s', 'Split Text', ['', '', ''], nodes.length ? first.wires : [],
      id => nodes.find(n => n.id === id), box, () => false)!;
    assert.deepEqual(empty.wires, []);
    assert.deepEqual(empty.apply(nodes), nodes);
  }
});

test('a copied result is independent unless its Split Text action is copied with it', () => {
  const action = createLibraryNode('split-text', box);
  const plan = planTextResults(action.id, 'Split Text', ['正文'], [], () => undefined, box, () => false)!;
  const nodes = plan.apply([action]);
  const target = plan.wires[0].target;
  assert.deepEqual(duplicateNodes(nodes, plan.wires, [target]).edges, []);
  const copy = duplicateNodes(nodes, plan.wires, [action.id, target]);
  assert.equal(copy.edges[0].source, copy.ids.get(action.id));
  assert.equal(copy.edges[0].target, copy.ids.get(target));
  assert.equal(copy.edges[0].data?.partIndex, 0);
});

test('split outputs form a centred column, expose only text output and never run a model', () => {
  const first = planTextResults('s', '故事', ['一', '二'], [], () => undefined, box, () => false)!;
  const results = first.apply([]).filter(isCanvasTextNode);
  assert.deepEqual(results.map(node => node.data.label), ['Text: 故事', 'Text 1: 故事']);
  assert.deepEqual(results.map(node => node.position), [{ x: 832, y: -240.5 }, { x: 832, y: 207.5 }]);
  const normal = createLibraryNode('text', box);
  const nodes = [...results, normal];
  assert.deepEqual(generationNodes(nodes), [normal]);
  const wire = { source: results[0].id, sourceHandle: 'text', target: normal.id, targetHandle: 'text' };
  assert.ok(canConnect(wire, nodes, []));
  assert.ok(!canConnect({ ...wire, source: normal.id, target: results[0].id }, nodes, []));
  assert.deepEqual(portChoices({ direction: 'target', handleId: 'text' }, results[0]), []);
});

test('rerunning an empty slot keeps its edited value and recentres the expanded column', () => {
  const first = planTextResults('s', '故事', ['一', '二'], [], () => undefined, box, () => false)!;
  const nodes = first.apply([]).filter(isCanvasTextNode);
  const get = (id: string) => nodes.find(node => node.id === id);
  const next = planTextResults('s', '故事', ['', '更新', '三'], first.wires, get, box, () => false)!;
  const updated = next.apply(nodes).filter(isCanvasTextNode);
  assert.equal(updated[0].data.textHistory, nodes[0].data.textHistory);
  assert.deepEqual(updated.map(node => node.position.y), [-464.5, -16.5, 431.5]);
  assert.deepEqual(updated.map(node => node.data.text), ['一', '更新', '三']);
  assert.equal(updated[2].position.y, updated[1].position.y + 448);
  assert.equal(next.wires[0].data?.partIndex, 2);
});

test('restore plain legacy split results without hiding existing composer work', () => {
  const first = planTextResults('s', '故事', ['一', '二', '三'], [], () => undefined, box, () => false)!;
  const nodes = first.apply([]).filter(isCanvasTextNode);
  for (const node of nodes) delete node.data.textSource;
  nodes[1].data.textComposer.prompt = '保留';
  const wire = { id: 'input', source: nodes[0].id, sourceHandle: 'text', target: nodes[2].id, targetHandle: 'text' };
  const restored = migrateLegacyImageGraph(nodes, [wire]).nodes.filter(isCanvasTextNode);
  assert.deepEqual(restored.map(node => node.data.textSource), ['split', undefined, undefined]);
});

test('single, odd and even columns centre their full height including the 64px gaps', () => {
  for (const count of [1, 2, 3, 12]) {
    const plan = planTextResults('s', '故事', Array(count).fill('段'), [], () => undefined, box, () => false)!;
    const nodes = plan.apply([]);
    assert.equal((nodes[0].position.y + nodes[count - 1].position.y + 384) / 2, box.height / 2);
    for (let i = 1; i < count; i++) assert.equal(nodes[i].position.y - nodes[i - 1].position.y - 384, 64);
  }
});

test('only untouched tight legacy columns are spaced on opening, without rewriting their text', () => {
  const first = planTextResults('s', '故事', ['一', '二'], [], () => undefined, box, () => false)!;
  const nodes = first.apply([]);
  const get = (id: string) => nodes.find(node => node.id === id);
  const targets = textTargets('s', first.wires);
  for (const node of nodes.filter(isCanvasTextNode)) delete node.data.splitAutoOffsetY;
  nodes[0].position.y = -176.5;
  nodes[1].position.y = 207.5;
  const upgrade = upgradeTightColumn(targets, get, box, () => false)!;
  const next = upgrade(nodes);
  assert.deepEqual(next.map(n => n.position.y), [-240.5, 207.5]);
  assert.equal(next.filter(isCanvasTextNode)[0].data.textHistory, nodes.filter(isCanvasTextNode)[0].data.textHistory);
  assert.equal(upgradeTightColumn(targets, id => next.find(n => n.id === id), box, () => false), undefined);
  nodes[1].position.x += 50;
  assert.equal(upgradeTightColumn(targets, get, box, () => false), undefined);
});

test('adding to a manually arranged column preserves positions and clears the last card and title', () => {
  const first = planTextResults('s', '故事', ['一', '二'], [], () => undefined, box, () => false)!;
  const nodes = first.apply([]);
  nodes[1].position.y += 100;
  const get = (id: string) => nodes.find(node => node.id === id);
  const bottom = nodes[1].position.y + 384;
  const plan = planTextResults('s', '故事', ['甲', '乙', '丙'], first.wires, get, box, rect => rect.y < bottom)!;
  const next = plan.apply(nodes);
  assert.deepEqual(next.slice(0, 2).map(n => n.position), nodes.map(n => n.position));
  assert.equal(next[2].position.y, bottom + 64);
});

test('missing first or middle outputs refill in order, centred with retained slots and stable wires', () => {
  for (const legacy of [false, true]) {
    for (const removed of [0, 1]) {
      const first = planTextResults('s', '故事', ['A', 'B', 'C'], [], () => undefined, box, () => false)!;
      const nodes = first.apply([]).filter(isCanvasTextNode).filter((_, i) => i !== removed);
      if (legacy) for (const node of nodes) delete node.data.splitAutoOffsetY;
      const wires = first.wires.filter((_, i) => i !== removed);
      const parts = removed === 0 ? ['甲', '乙'] : ['甲', '乙', '丙', '丁'];
      const next = planTextResults('s', '故事', parts, wires, id => nodes.find(n => n.id === id), box,
        (rect, moving) => nodes.some(n => !moving.has(n.id) && rect.y < n.position.y + 384 && rect.y + rect.height > n.position.y))!;
      assert.deepEqual(next.wires.map(w => w.data?.partIndex), removed === 0 ? [0] : [1, 3]);
      const ordered = next.apply(nodes).filter(isCanvasTextNode).sort((a, b) => a.position.y - b.position.y);
      assert.deepEqual(ordered.map(n => n.data.text), removed === 0 ? ['甲', '乙', 'C'] : parts);
      assert.deepEqual(ordered.map(n => n.position.y), removed === 0
        ? [-464.5, -16.5, 431.5] : [-688.5, -240.5, 207.5, 655.5]);
      const slots = textTargets('s', [...wires, ...next.wires]);
      ordered.forEach((node, i) => assert.equal(slots.get(i), node.id));
    }
  }
});

test('sparse retained slots compact without renumbering and expand again after obstacle avoidance', () => {
  const first = planTextResults('s', '故事', ['A', 'B', 'C', 'D'], [], () => undefined, box, () => false)!;
  const nodes = first.apply([]).filter((_, i) => i !== 1);
  const wires = first.wires.filter((_, i) => i !== 1);
  const next = planTextResults('s', '故事', ['甲'], wires, id => nodes.find(n => n.id === id), box, rect => rect.y < 0)!;
  const compact = next.apply(nodes);
  assert.deepEqual(compact.map(n => n.position.y), [431.5, 879.5, 1327.5]);
  const expanded = planTextResults('s', '故事', ['一', '二', '三'], wires, id => compact.find(n => n.id === id), box, () => false)!;
  const ordered = expanded.apply(compact).filter(isCanvasTextNode).sort((a, b) => a.position.y - b.position.y);
  assert.deepEqual(ordered.map(n => n.data.text), ['一', '二', '三', 'D']);
  assert.deepEqual(ordered.map(n => n.position.y), [-688.5, -240.5, 207.5, 655.5]);
});
