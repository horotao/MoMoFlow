import assert from 'node:assert/strict';
import test from 'node:test';
import { prepareModel } from '../../nodes/executionGraph.ts';
import { composerChannel, composerExecutionNode, composerModelId } from '../../nodes/imageComposerSettings.ts';
import { nanoBanana3Model } from '../../nodes/nanoBanana.ts';
import { bindings, prepareTechnique } from '../../nodes/techniqueRun.ts';
import { isCanvasImageNode, isCanvasTextNode, isCanvasVideo } from '../../nodes/types.ts';
import { libraryNodeFactories as create } from '../libraryCatalog.ts';
import { imagePromptModels, inpaintModels } from '../image-prompt-node/imagePromptModels.ts';
import { characterLockGraph } from './characterLock.ts';
import { candidates } from './model.ts';
import { restoreOutputModelFields } from './outputModels.ts';
import { changeOutputSetting, outputSettings, type OutputRow } from './outputSettings.ts';
import { swapBackgroundTemplate } from './swapBackground.ts';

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
  assert.equal(shared('模型').ids.length, 6);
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
