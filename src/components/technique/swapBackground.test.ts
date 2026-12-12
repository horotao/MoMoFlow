import assert from 'node:assert/strict';
import test from 'node:test';
import { existsSync } from 'node:fs';
import { canConnect } from '../../nodes/connectionRules.ts';
import { prepareModel } from '../../nodes/executionGraph.ts';
import { exampleView, failRun, finishStep, startRun } from '../../nodes/techniqueHistory.ts';
import { workflowPreviewGraph } from './workflowPreviewGraph.ts';
import { bindings, prepareTechnique, unpackTechnique } from '../../nodes/techniqueRun.ts';
import { isCanvasTextNode } from '../../nodes/types.ts';
import { textGenerationInput } from '../../nodes/textGeneration.ts';
import { candidates, graphError } from './model.ts';
import { swapBackgroundTemplate } from './swapBackground.ts';

test('更换背景 provides a complete example and can be detached into four editable nodes', () => {
  const { id, data } = swapBackgroundTemplate('http://localhost:5173');
  const { nodes, edges } = data.graph;
  assert.equal(graphError(candidates(nodes, edges), data.inputs, data.outputs, nodes), '');
  const view = exampleView(data);
  assert.deepEqual(view.inputs.map(item => item.name), ['主体图', '背景图']);
  assert.equal(view.outputs.length, 1);
  assert.equal(view.outputs[0].value, data.cover);
  assert.equal(data.inputs[1].presets.length, 3);
  assert.equal(data.outputs[0].presets.length, 3);
  for (const url of [...data.inputs[1].presets, ...data.outputs[0].presets]) {
    assert.ok(existsSync('public' + new URL(url).pathname));
  }
  for (const item of [...view.inputs, ...view.outputs]) {
    assert.ok(item.value && existsSync('public' + new URL(item.value).pathname));
  }
  assert.equal(view.internal.length, 1);
  assert.equal(view.internal[0].model, 'DeepSeek V4.1 Flash');
  assert.deepEqual(view.internal[0].vision?.imageIds, data.inputs.map(item => item.id));
  assert.match(view.internal[0].vision?.instruction ?? '', /图二/);
  assert.match(view.internal[0].value ?? '', /perfume bottle/);
  const unpacked = unpackTechnique(id, data, []);
  assert.equal(unpacked.nodes.length, 4);
  assert.equal(unpacked.edges.length, 5);
  unpacked.edges.forEach((edge, i) => assert.ok(canConnect(edge, unpacked.nodes, unpacked.edges.slice(0, i))));
});

test('更换背景按顺序将两张参考图传给 DeepSeek 和 APIMart EXT 的 GPT Image 2.6', () => {
  const node = swapBackgroundTemplate('http://localhost:5173');
  const inputs = bindings(node, [], []);
  const urls = ['blob:subject', 'blob:scene'];
  for (const [i, input] of inputs.entries()) {
    assert.throws(() => prepareTechnique(node.data, inputs), new RegExp(input.slot.name));
    input.value = { id: String(i), name: input.slot.name, kind: 'image', url: urls[i] };
  }
  const { graph, order } = prepareTechnique(node.data, inputs);
  assert.equal(order.length, 2);
  const run = startRun(node.data, inputs, order);
  assert.equal(run.view.outputs[0].value, undefined);
  assert.equal(run.view.internal[0].value, undefined);
  assert.equal(run.view.internal[0].state, 'running');
  assert.equal(failRun(run).view.outputs[0].state, 'skipped');
  const tile = workflowPreviewGraph(run.view).nodes.find(n => n.data.role === 'internal')?.data;
  assert.ok(tile?.role === 'internal');
  assert.deepEqual(tile.references?.map(item => item.value), urls);
  const request = textGenerationInput(order[0], graph.nodes, graph.edges);
  assert.deepEqual(request.images, urls);
  assert.equal(request.model, 'deepseek-v4.1-flash');
  assert.equal(request.reasoningEffort, 'high');
  const text = graph.nodes.find(n => n.id === order[0]);
  assert.ok(text && isCanvasTextNode(text));
  assert.equal(text.data.text, '');
  assert.equal(request.prompt, run.view.internal[0].vision?.instruction);
  text.data.text = 'New instruction from the current pair';
  const next = finishStep(run, text.data.text);
  assert.equal(next.view.internal[0].value, text.data.text);
  assert.equal(next.view.outputs[0].state, 'running');
  const tasks = prepareModel(graph, order[1]);
  assert.equal(tasks.length, 1);
  const edit = tasks[0].imageRequest;
  assert.ok(edit);
  assert.equal(edit.provider, 'apimart');
  assert.equal(edit.channelModel, 'gpt-image-2.6-ext');
  assert.equal(edit.variant, 'Sunburst');
  assert.equal(edit.size, '4:3');
  assert.equal(edit.prompt, text.data.text);
  assert.deepEqual(edit.images, urls);
});

test('Preview uses actual input dimensions, then the requested ratio until the result arrives', () => {
  const node = swapBackgroundTemplate('http://localhost:5173');
  const example = exampleView(node.data);
  assert.deepEqual(example.inputs.map(item => item.imageRatio), ['900:1200', '1536:1152']);
  assert.equal(example.outputs[0].imageRatio, '1536:1152');
  const inputs = bindings(node, [], []);
  for (const input of inputs) {
    input.value = { id: input.slot.id, name: input.slot.name, kind: 'image', url: 'blob:input', width: 600, height: 900 };
  }
  const { order } = prepareTechnique(node.data, inputs);
  const run = startRun(node.data, inputs, order);
  assert.equal(run.view.inputs[0].imageRatio, '600:900');
  assert.equal(run.view.outputs[0].imageRatio, '4:3');
  const next = finishStep(run, 'new prompt');
  const done = finishStep(next, { id: 'out', name: 'out', kind: 'image', url: 'blob:out', width: 900, height: 1600 });
  assert.equal(done.view.outputs[0].imageRatio, '900:1600');
  assert.equal(next.view.outputs[0].imageRatio, '4:3');
});
