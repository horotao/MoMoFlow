import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import test from 'node:test';
import { buildNanoBananaRequest } from '../../../server/nanoBanana.ts';
import { canConnect } from '../../nodes/connectionRules.ts';
import { prepareModel } from '../../nodes/executionGraph.ts';
import { createImportedCanvasImage } from '../../nodes/importCanvasImage.ts';
import { exampleView, failRun, finishStep, startRun } from '../../nodes/techniqueHistory.ts';
import { inputPort } from '../../nodes/techniquePorts.ts';
import { bindings, prepareTechnique, unpackTechnique } from '../../nodes/techniqueRun.ts';
import { textGenerationInput } from '../../nodes/textGeneration.ts';
import { isCanvasTextNode } from '../../nodes/types.ts';
import { candidates, graphError } from './model.ts';
import { normalMapTemplate } from './normalMap.ts';
import { wire } from './techniqueLibrary.ts';

test('图片转法线图 packages an editable three-node example with one required image', () => {
  const node = normalMapTemplate('http://localhost:5173');
  const { data } = node;
  const { nodes, edges } = unpackTechnique(node.id, data, []);
  assert.equal(nodes.length, 3);
  assert.equal(edges.length, 3);
  edges.forEach((edge, i) => assert.ok(canConnect(edge, nodes, edges.slice(0, i))));
  const graph = candidates(data.graph.nodes, data.graph.edges);
  assert.equal(graphError(graph, data.inputs, data.outputs, data.graph.nodes), '');
  assert.throws(() => prepareTechnique(data, bindings(node, [], [])), /原图/);
  const view = exampleView(data);
  assert.deepEqual(view.inputs.map(item => item.kind), ['image']);
  assert.deepEqual(view.outputs.map(item => item.model), ['Nano Banana 3']);
  assert.equal(view.outputs[0].value, data.cover);
  for (const item of [...view.inputs, ...view.outputs]) {
    assert.ok(item.value && existsSync('public' + new URL(item.value).pathname));
  }
  const [step] = view.internal;
  assert.deepEqual(step.vision?.imageIds, [view.inputs[0].id]);
  assert.match(step.value ?? '', /lens rings/);
  assert.doesNotMatch(step.value ?? '', /\[SCENE\]/);
});

test('Each normal map run analyzes the current image and sends it with the new prompt to Nano Banana 3', () => {
  const node = normalMapTemplate('http://localhost:5173');
  for (const scene of ['sculpture', 'landscape']) {
    const url = 'https://example.com/' + scene + '.png';
    const source = createImportedCanvasImage({ id: scene, kind: 'image', name: scene, url }, { x: 0, y: 0 });
    const inputs = bindings(node, [source, node], [wire(source, node, inputPort(node.data.inputs[0]))]);
    const { graph, order } = prepareTechnique(node.data, inputs);
    const text = graph.nodes.find(isCanvasTextNode);
    assert.ok(text);
    assert.deepEqual(order, [text.id, node.data.outputs[0].id]);
    assert.equal(text.data.text, '');
    const run = startRun(node.data, inputs, order);
    assert.equal(run.view.internal[0].value, undefined);
    assert.equal(failRun(run).view.outputs[0].state, 'skipped');
    const analysis = textGenerationInput(text.id, graph.nodes, graph.edges);
    assert.equal(analysis.model, 'deepseek-v4.1-flash');
    assert.equal(analysis.reasoningEffort, 'high');
    assert.deepEqual(analysis.images, [url]);
    assert.match(analysis.prompt, /1-nx, 1\+ny, 1\+nz/);
    assert.doesNotMatch(analysis.prompt, /lens rings/);
    text.data.text = 'Predict the camera-space normals of this ' + scene;
    assert.equal(finishStep(run, text.data.text).view.internal[0].value, text.data.text);
    const [task] = prepareModel(graph, order[1]);
    const { images, body } = buildNanoBananaRequest(task.nanoBananaRequest);
    assert.deepEqual(images, [url]);
    assert.deepEqual(body, {
      model: 'nano-banana-3-ext',
      prompt: text.data.text,
      aspect_ratio: 'auto',
      resolution: '1K',
      thinking_level: 'high',
      background: 'auto',
      output_format: 'png',
    });
  }
});
