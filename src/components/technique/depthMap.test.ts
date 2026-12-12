import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { prepareModel } from '../../nodes/executionGraph.ts';
import { exampleView, failRun, startRun } from '../../nodes/techniqueHistory.ts';
import { bindings, prepareTechnique } from '../../nodes/techniqueRun.ts';
import { textGenerationInput } from '../../nodes/textGeneration.ts';
import { isCanvasTextNode } from '../../nodes/types.ts';
import { depthMapTemplate } from './depthMap.ts';
import { candidates, graphError } from './model.ts';
import { normalMapTemplate } from './normalMap.ts';
import { mergeTechniques } from './techniqueLibrary.ts';

const origin = 'http://localhost:5173';

test('深度图与法线图共用原图，分别保留预览、提示词和技法库条目', () => {
  const depth = depthMapTemplate(origin);
  const normal = normalMapTemplate(origin);
  assert.deepEqual(mergeTechniques([normal], [depth]).map(item => item.id), ['normal-map', 'depth-map']);
  const { inputs, outputs, graph } = depth.data;
  assert.equal(graphError(candidates(graph.nodes, graph.edges), inputs, outputs, graph.nodes), '');
  const view = exampleView(depth.data);
  assert.deepEqual(view.inputs.map(item => item.value), [normal.data.inputs[0].presets[0]]);
  assert.deepEqual(view.outputs.map(item => item.value), [origin + '/techniques/depth-map/depth.png']);
  assert.equal(depth.data.cover, view.outputs[0].value);
  for (const item of [...view.inputs, ...view.outputs]) {
    const png = readFileSync('public' + new URL(item.value!).pathname);
    assert.equal(png.readUInt32BE(16), 960);
    assert.equal(png.readUInt32BE(20), 640);
  }
  const [analysis] = view.internal;
  assert.deepEqual(analysis.vision?.imageIds, [inputs[0].id]);
  assert.match(analysis.value ?? '', /convex lens/);
  assert.doesNotMatch(analysis.value ?? '', /\[SCENE\]|surface normal/i);
});

test('深度图换图后重新分析，向 Nano Banana 3 传递同一张原图和本次深度提示词', () => {
  const node = depthMapTemplate(origin);
  const inputs = bindings(node, [], []);
  assert.throws(() => prepareTechnique(node.data, inputs), /原图/);
  for (const scene of ['a forest', 'a glass facade']) {
    const url = 'blob:' + crypto.randomUUID();
    inputs[0].value = { id: url, name: scene, url, kind: 'image' };
    const { graph, order } = prepareTechnique(node.data, inputs);
    const text = graph.nodes.find(isCanvasTextNode);
    assert.ok(text);
    assert.deepEqual(order, [text.id, node.data.outputs[0].id]);
    assert.equal(text.data.text, '');
    const run = startRun(node.data, inputs, order);
    assert.equal(failRun(run).view.outputs[0].state, 'skipped');
    const request = textGenerationInput(text.id, graph.nodes, graph.edges);
    assert.equal(request.model, 'deepseek-v4.1-flash');
    assert.equal(request.reasoningEffort, 'high');
    assert.deepEqual(request.images, [url]);
    assert.doesNotMatch(request.prompt, /convex lens/);
    const template = request.prompt.split('\n\n').pop()!;
    assert.match(template, /MONOCULAR_METRIC_DEPTH.*\[SCENE\].*0 m black.*5\.28 m cyan.*infinity white/);
    text.data.text = template.replace('[SCENE]', 'Estimate depth across ' + scene + '.');
    const [task] = prepareModel(graph, order[1]);
    assert.deepEqual(task.nanoBananaRequest, {
      model: 'nano-banana-3-ext', images: [url], prompt: text.data.text, aspectRatio: 'auto',
      imageSize: '1K', outputFormat: 'png', thinkingLevel: 'high', background: 'auto',
    });
  }
});
