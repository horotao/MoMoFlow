import assert from 'node:assert/strict';
import test from 'node:test';
import { prepareModel } from '../../nodes/executionGraph.ts';
import { composerChannel, composerExecutionNode, composerModelId } from '../../nodes/imageComposerSettings.ts';
import { nanoBanana3Model } from '../../nodes/nanoBanana.ts';
import { exampleView, startRun } from '../../nodes/techniqueHistory.ts';
import { bindings, prepareTechnique } from '../../nodes/techniqueRun.ts';
import { deepSeekFlashModel, textGenerationInput, textModels } from '../../nodes/textGeneration.ts';
import { isCanvasImageNode, isCanvasTextNode, isCanvasVideo } from '../../nodes/types.ts';
import { libraryNodeFactories as create } from '../libraryCatalog.ts';
import { imagePromptModels, inpaintModels } from '../image-prompt-node/imagePromptModels.ts';
import { characterLockGraph } from './characterLock.ts';
import { depthMapTemplate } from './depthMap.ts';
import { candidates } from './model.ts';
import { normalMapTemplate } from './normalMap.ts';
import { restoreOutputModelFields } from './outputModels.ts';
import { changeOutputSetting, outputSettings, textStepSettings, type OutputRow } from './outputSettings.ts';
import { swapBackgroundTemplate } from './swapBackground.ts';
import { insertTechnique, techniqueTemplate, wire } from './techniqueLibrary.ts';
import { techniqueSummary } from './techniqueSummary.ts';

const swap = () => swapBackgroundTemplate('http://localhost:5173');
function field(rows: OutputRow[], name: string) {
  const row = rows.find(item => item.label === name);
  assert.ok(row, name);
  return row;
}

test('builder exposes independent routing switches, upgrades old packages only once and respects opt-outs', () => {
  const { data } = swap();
  const slot = data.outputs[0];
  const { outputs } = candidates(data.graph.nodes, data.graph.edges);
  const output = outputs.find(o => o.id === slot.id)!;
  assert.deepEqual(output.settings.slice(0, 2), ['模型', '渠道商']);
  assert.deepEqual(output.enabled, []);
  slot.settings.splice(0, 2);
  slot.enabled.splice(0, 2);
  const custom = structuredClone(data);
  custom.techniqueId = 'my-own';
  restoreOutputModelFields(custom);
  assert.deepEqual(custom.outputs[0].enabled, ['宽高比', '分辨率', '质量']);
  assert.deepEqual(custom.outputs[0].settings, output.settings);
  restoreOutputModelFields(data);
  assert.deepEqual(slot.enabled, ['模型', '渠道商', '宽高比', '分辨率', '质量']);
  slot.enabled = ['宽高比', '渠道商'];
  restoreOutputModelFields(data);
  assert.deepEqual(outputSettings(data).groups[0].rows.map(row => row.label), ['渠道商', '宽高比']);
  slot.enabled = ['模型'];
  assert.deepEqual(outputSettings(data).groups[0].rows.map(row => row.label), ['模型']);
});

test('switches change the actual image request and preserve both references and the upstream text model', () => {
  const recipe = swap();
  const { data } = recipe;
  const text = data.graph.nodes.find(isCanvasTextNode);
  const rows = () => outputSettings(data).groups[0].rows;
  const change = (name: string, value: string) => {
    data.graph = changeOutputSetting(data, field(rows(), name), value);
  };
  const inputs = bindings(recipe, [], []);
  inputs.forEach((item, i) => { item.value = { kind: 'image', id: String(i), name: 'test', url: 'blob:' + i }; });
  change('模型', 'gpt-image-2-5-flare');
  const old = field(rows(), '渠道商');
  assert.deepEqual(old.choices, ['APIMart 标准', 'APIMart EXT']);
  change('渠道商', 'APIMart 标准');
  const { graph, order } = prepareTechnique(data, inputs);
  graph.nodes.find(isCanvasTextNode)!.data.text = 'fresh';
  const request = prepareModel(graph, order[1])[0].imageRequest;
  assert.equal(request?.provider, 'apimart');
  assert.equal(request?.channelModel, 'gpt-image-2.5');
  assert.equal(request?.variant, 'Flare');
  assert.deepEqual(request?.images, ['blob:0', 'blob:1']);
  change('模型', 'nano-banana-3');
  change('渠道商', 'APIMart 标准');
  const image = data.graph.nodes.find(n => n.id === data.outputs[0].id)!;
  assert.ok(isCanvasImageNode(image));
  const nano = composerExecutionNode(image);
  assert.equal(nano.type, 'nano-banana');
  assert.equal(nano.data.model, nanoBanana3Model);
  assert.ok(!rows().some(r => r.label === '质量'));
  assert.ok(field(rows(), '分辨率').choices.includes('8K'));
  change('模型', 'seedream-5-5');
  assert.ok(!rows().some(r => r.label === '渠道商'));
  assert.deepEqual(field(rows(), '分辨率').choices, ['1.5K', '2K']);
  change('模型', 'gpt-image-2-6');
  change('渠道商', 'OpenAI 官方');
  assert.equal(field(rows(), '渠道商').value, 'OpenAI 官方');
  assert.equal(field(rows(), '质量').value, 'medium');
  assert.equal(data.graph.nodes.find(isCanvasTextNode), text);
  assert.equal(data.runs, undefined);
});

test('内置技法的文本模型独立切换，保留参考图、图片设置和以往运行记录', () => {
  for (const template of [swapBackgroundTemplate, normalMapTemplate, depthMapTemplate]) {
    const recipe = template('http://localhost:5173');
    const { data } = recipe;
    const inputs = bindings(recipe, [], []);
    const urls = inputs.map(({ slot }) => 'blob:' + slot.id);
    inputs.forEach((input, i) => {
      input.value = { kind: 'image', id: input.slot.id, name: input.slot.name, url: urls[i] };
    });
    const before = data.graph;
    const text = before.nodes.find(isCanvasTextNode)!;
    const row = field(textStepSettings(data)[0].rows, '模型');
    assert.deepEqual(row.ids, [text.id]);
    assert.equal(row.value, deepSeekFlashModel);
    assert.equal(row.modelMenu?.models, textModels);
    const { order } = prepareTechnique(data, inputs);
    const previous = startRun(data, inputs, order);
    for (const model of textModels) {
      data.graph = changeOutputSetting(data, row, model.id);
      const { graph } = prepareTechnique(data, inputs);
      const request = textGenerationInput(text.id, graph.nodes, graph.edges);
      assert.equal(request.model, model.id);
      assert.equal(request.prompt, text.data.textComposer.prompt);
      assert.deepEqual(request.images, urls);
      assert.equal(startRun(data, inputs, order).view.internal[0].model, model.name);
      assert.ok(techniqueSummary(data).models.includes(model.name));
      assert.equal(field(textStepSettings(JSON.parse(JSON.stringify(data)))[0].rows, '模型').value, model.id);
      before.nodes.forEach((node, i) => {
        if (node.id !== text.id) assert.equal(data.graph.nodes[i], node);
      });
    }
    assert.equal(previous.view.internal[0].model, 'DeepSeek V4.1 Flash');
    assert.deepEqual(text.data.textComposer.selection.modelIds, [deepSeekFlashModel]);
  }
});

test('文本思考强度跟随模型，保留原档位直到用户明确调整，发送当前可用的值', () => {
  const recipe = swap();
  const { data } = recipe;
  const inputs = bindings(recipe, [], []);
  for (const input of inputs) {
    input.value = { kind: 'image', id: input.slot.id, name: input.slot.name, url: 'blob:' + input.slot.id };
  }
  const row = (label: string) => field(textStepSettings(data)[0].rows, label);
  const change = (label: string, value: string) => {
    data.graph = changeOutputSetting(data, row(label), value);
  };
  function checkEffort(expected: string) {
    assert.equal(row('推理强度').value, expected);
    const { graph, order } = prepareTechnique(data, inputs);
    assert.equal(textGenerationInput(order[0], graph.nodes, graph.edges).reasoningEffort, expected);
  }
  checkEffort('high');
  change('模型', 'gpt-6.1-terra');
  checkEffort('high');
  assert.deepEqual(row('推理强度').labels, ['低', '中', '高', '超高', '最高']);
  change('推理强度', 'xhigh');
  change('模型', deepSeekFlashModel);
  assert.deepEqual(row('推理强度').labels, ['低', '高', '最高']);
  checkEffort('max');
  change('推理强度', 'medium');
  checkEffort('max');
  change('模型', 'gpt-6.2-sol');
  checkEffort('xhigh');
  change('推理强度', 'medium');
  change('模型', deepSeekFlashModel);
  checkEffort('high');
  change('推理强度', 'low');
  change('模型', 'gpt-6-luna');
  checkEffort('low');
});

test('自定义技法按步骤选文本模型，排除固定提示词、输入和由构建器控制的文本输出', () => {
  assert.deepEqual(textStepSettings(characterLockGraph().data), []);
  const { data } = swap();
  const [source, first, second, output] = ['原文', '提取', '润色', '翻译'].map(label => {
    const node = create.text({ x: 0, y: 0 });
    node.data.label = label;
    node.data.text = label;
    return node;
  });
  const nodes = [source, first, second, output];
  const edges = nodes.slice(1).map((node, i) => wire(nodes[i], node, 'text', 'text'));
  const { content } = candidates(nodes, edges);
  data.graph = { nodes, edges };
  data.inputs = [content.get(source.id)!];
  data.outputs = [content.get(output.id)!];
  assert.deepEqual(data.outputs[0].enabled, ['模型', '推理强度']);
  data.outputs[0].enabled = [];
  restoreOutputModelFields(data);
  assert.deepEqual(outputSettings(data).groups, []);
  const steps = textStepSettings(data);
  assert.deepEqual(steps.map(step => step.id), [first.id, second.id]);
  const model = field(steps[1].rows, '模型');
  data.graph = changeOutputSetting(data, model, deepSeekFlashModel);
  data.graph = changeOutputSetting(data, field(steps[1].rows, '推理强度'), 'max');
  assert.equal(field(textStepSettings(data)[1].rows, '推理强度').value, 'max');
  assert.equal(data.graph.nodes[1], first);
  assert.equal(data.graph.nodes[3], output);
  assert.equal(exampleView(data).internal[1].model, 'DeepSeek V4.1 Flash');
  data.inputs = [content.get(second.id)!];
  assert.deepEqual(textStepSettings(data), []);
  assert.deepEqual(changeOutputSetting(data, model, 'gpt-6-luna'), data.graph);
  data.outputs[0].enabled = ['模型'];
  assert.deepEqual(outputSettings(data).groups[0].rows[0].ids, [output.id]);
});

test('旧画布和旧技法库的文本输出补齐模型与思考强度，保留已选参数和之后的开关', () => {
  const { data } = swap();
  data.techniqueId = 'old-custom';
  const text = data.graph.nodes.find(isCanvasTextNode)!;
  text.data.textComposer.selection.modelIds = ['gpt-6.1-terra'];
  text.data.textComposer.reasoningEffort = 'low';
  const slot = candidates(data.graph.nodes, data.graph.edges).content.get(text.id)!;
  data.outputs = [slot, ...data.outputs];
  delete slot.textSettingsVersion;
  slot.settings = ['推理强度', '联网搜索'];
  slot.enabled = ['联网搜索'];
  const before = structuredClone(data);
  const template = techniqueTemplate(data, 'old-custom');
  template.data.outputs[0].settings.unshift('模型');
  template.data.outputs[0].enabled = [];
  restoreOutputModelFields(data);
  restoreOutputModelFields(template.data);
  assert.deepEqual(data.graph, before.graph);
  assert.deepEqual(data.outputs[1], before.outputs[1]);
  assert.deepEqual(slot.enabled, ['模型', '推理强度', '联网搜索']);
  assert.deepEqual(slot.settings, slot.enabled);
  assert.deepEqual(textStepSettings(data), []);
  const copy = insertTechnique(template, { x: 0, y: 0 });
  const rows = outputSettings(copy.data).groups[0].rows;
  assert.deepEqual(rows.map(row => row.label), ['模型', '推理强度']);
  assert.equal(rows[0].value, 'gpt-6.1-terra');
  assert.equal(rows[1].value, 'low');
  copy.data.graph = changeOutputSetting(copy.data, rows[0], deepSeekFlashModel);
  copy.data.graph = changeOutputSetting(copy.data, rows[1], 'max');
  const inputs = bindings(copy, [], []);
  for (const input of inputs) {
    const { id, name } = input.slot;
    input.value = { kind: 'image', id, name, url: 'blob:' + id };
  }
  const { graph } = prepareTechnique(copy.data, inputs);
  const request = textGenerationInput(text.id, graph.nodes, graph.edges);
  assert.equal(request.model, deepSeekFlashModel);
  assert.equal(request.reasoningEffort, 'max');
  assert.deepEqual(template.data.graph, before.graph);
  copy.data.outputs[0].enabled = ['推理强度'];
  const saved = JSON.parse(JSON.stringify(copy.data));
  restoreOutputModelFields(saved);
  assert.deepEqual(saved.outputs[0].enabled, ['推理强度']);
  assert.equal(outputSettings(saved).groups[0].rows[0].value, 'max');
});

test('model pickers share the image catalog and restrict bulk menus to compatible entries', () => {
  const { data } = characterLockGraph();
  const masked = data.graph.nodes.find(n => n.id === data.outputs[1].id);
  assert.ok(masked && isCanvasImageNode(masked));
  const image = { id: 'source', name: 'source', kind: 'image' as const, url: 'blob:source' };
  masked.data.inpaint = { image, mask: { ...image, id: 'mask' } };
  const { groups, shared } = outputSettings(data);
  assert.equal(field(groups[0].rows, '模型').modelMenu?.models, imagePromptModels);
  assert.equal(field(groups[1].rows, '模型').modelMenu?.models, inpaintModels);
  assert.deepEqual(field(shared, '模型').modelMenu?.models, inpaintModels);
});

test('Character Lock changes all eight image steps together, but only one angle for individual edits', () => {
  const { data } = characterLockGraph();
  const input = data.inputs[0].id;
  const images = () => data.graph.nodes.filter(isCanvasImageNode).filter(n => n.id !== input);
  const shared = (name: string) => field(outputSettings(data).shared, name);
  assert.equal(images().length, 8);
  assert.equal(shared('渠道商').value, 'APIMart EXT');
  assert.ok(images().every(n => composerModelId(n.data) === 'gpt-image-2-6' && composerChannel(n.data) === 'gpt-image-2.6-ext'));
  assert.deepEqual(images().map(n => n.data.size), ['1:1', '1:1', '1:1', '1:1', '3:4', '3:4', '3:4', '3:4']);
  assert.equal(shared('模型').ids.length, 6);
  data.graph = changeOutputSetting(data, shared('渠道商'), 'OpenAI 官方');
  assert.ok(images().every(n => composerChannel(n.data) === 'openai'));
  data.graph = changeOutputSetting(data, shared('模型'), 'gpt-image-2-6-flare');
  data.graph = changeOutputSetting(data, shared('渠道商'), 'APIMart EXT');
  assert.ok(images().every(n => composerModelId(n.data) === 'gpt-image-2-6-flare' && composerChannel(n.data) === 'gpt-image-2.6-ext'));
  const one = field(outputSettings(data).groups[2].rows, '渠道商');
  data.graph = changeOutputSetting(data, one, 'OpenAI 官方');
  assert.deepEqual(images().filter(n => composerChannel(n.data) === 'openai').map(n => n.id), one.ids);
  assert.equal(shared('渠道商').value, undefined);
  assert.equal(outputSettings(JSON.parse(JSON.stringify(data))).groups[2].rows[1].value, 'OpenAI 官方');
  const selected = field(outputSettings(data).groups[2].rows, '模型');
  data.graph = changeOutputSetting(data, selected, 'nano-banana-3');
  assert.equal(shared('模型').value, undefined);
  assert.deepEqual(shared('渠道商').choices, ['APIMart 标准', 'APIMart EXT']);
  data.graph = changeOutputSetting(data, shared('渠道商'), 'APIMart 标准');
  assert.equal(shared('渠道商').value, 'APIMart 标准');
});

test('text and video model choices adapt their own controls without offering unsupported routes', () => {
  const { data } = swap();
  const text = create.text({ x: 0, y: 0 });
  const video = create.video({ x: 0, y: 0 });
  data.graph.nodes = [text, video];
  data.outputs = [
    { ...data.outputs[0], kind: 'text', id: text.id, enabled: ['模型', '渠道商', '推理强度', '联网搜索'] },
    { ...data.outputs[0], kind: 'video', id: video.id, enabled: ['模型', '渠道商', '时长'] },
  ];
  const { groups, shared } = outputSettings(data);
  assert.deepEqual(shared, []);
  data.graph = changeOutputSetting(data, field(groups[0].rows, '模型'), 'deepseek-v4.1-flash');
  data.graph = changeOutputSetting(data, field(groups[1].rows, '模型'), 'kling');
  const after = outputSettings(data).groups;
  assert.deepEqual(after[0].rows.map(r => r.label), ['模型', '推理强度']);
  assert.deepEqual(field(after[0].rows, '推理强度').choices, ['low', 'high', 'max']);
  assert.equal(data.graph.nodes.find(isCanvasVideo)?.data.videoComposer?.model, 'kling');
  assert.equal(field(after[1].rows, '时长').choices.slice(-1)[0], '20');
});
