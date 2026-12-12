import assert from 'node:assert/strict';
import test from 'node:test';
import { isCanvasImageNode } from '../../nodes/types.ts';
import { prepareTechnique } from '../../nodes/techniqueRun.ts';
import { libraryNodeFactories as create } from '../libraryCatalog.ts';
import { characterLockGraph, steps } from './characterLock.ts';
import { changeOutputSetting, outputSettings, type OutputRow } from './outputSettings.ts';

function example() {
  const media = Object.fromEntries(['character', ...steps.map(([key]) => key)].map((id) => [
    id, { id, name: id, kind: 'image' as const, url: 'blob:' + id },
  ]));
  const { data } = characterLockGraph(media);
  for (const slot of data.outputs) slot.enabled = [...slot.settings];
  // Exercise OpenAI-specific background controls and pixel sizes.
  data.graph = changeOutputSetting(data, field(outputSettings(data).shared, '渠道商'), 'OpenAI 官方');
  return data;
}

function field(rows: OutputRow[], label: string) {
  const row = rows.find((item) => item.label === label);
  assert.ok(row, label);
  return row;
}

test('Six Character Lock outputs share controls without flattening portrait and full-body ratios', () => {
  const data = example();
  const { shared, groups } = outputSettings(data);
  assert.equal(groups.length, 6);
  assert.deepEqual(shared.map(row => row.label), ['模型', '渠道商', '宽高比', '分辨率', '质量', '背景', '输出格式']);
  assert.equal(field(shared, '宽高比').value, undefined);
  assert.equal(field(shared, '质量').value, 'medium');
  const original = data.graph;
  data.graph = changeOutputSetting(data, field(shared, '质量'), 'high');
  data.graph = changeOutputSetting(data, field(shared, '分辨率'), '2K');
  const plan = prepareTechnique(data, [{ slot: data.inputs[0], value: {
    kind: 'image', name: 'test', id: 'test', url: 'blob:test',
  }, wire: undefined }]);
  assert.equal(plan.order.length, 8);
  const ids = new Set(data.outputs.map((s) => s.id));
  const outputs = plan.graph.nodes.filter(isCanvasImageNode).filter((n) => ids.has(n.id));
  assert.equal(outputs.length, 6);
  for (const [i, { data: image }] of outputs.entries()) {
    assert.equal(image.quality, 'high');
    assert.equal(image.resolution, '2K');
    assert.equal(image.composer.ratio, i < 3 ? '1:1' : '3:4');
    assert.equal(image.size, i < 3 ? '2048x2048' : '1536x2048');
  }
  original.nodes.forEach((n, i) => {
    if (!ids.has(n.id)) assert.equal(data.graph.nodes[i], n);
    else if (isCanvasImageNode(n)) assert.equal(n.data.quality, 'medium');
  });
});

test('Individual edits survive reload and unrelated shared edits until explicitly unified', () => {
  const data = example();
  const { groups, shared } = outputSettings(data);
  data.graph = changeOutputSetting(data, field(groups[1].rows, '质量'), 'low');
  data.graph = changeOutputSetting(data, field(shared, '背景'), 'opaque');
  const restored = outputSettings(JSON.parse(JSON.stringify(data)));
  assert.equal(field(restored.shared, '质量').value, undefined);
  assert.deepEqual(restored.groups.map((g) => field(g.rows, '质量').value),
    ['medium', 'low', 'medium', 'medium', 'medium', 'medium']);
  data.graph = changeOutputSetting(data, field(restored.shared, '质量'), 'high');
  assert.equal(field(outputSettings(data).shared, '质量').value, 'high');
});

test('Only exposed parameters take part and shared menus use compatible choices', () => {
  const data = example();
  data.outputs[0].enabled = ['背景', '输出格式'];
  data.outputs[5].enabled = [];
  const first = outputSettings(data).groups[0];
  data.graph = changeOutputSetting(data, field(first.rows, '输出格式'), 'jpeg');
  data.graph = changeOutputSetting(data, field(first.rows, '背景'), 'transparent');
  const { groups, shared } = outputSettings(data);
  assert.equal(groups.length, 5);
  assert.deepEqual(field(shared, '输出格式').choices, ['png']);
  assert.equal(field(groups[0].rows, '输出格式').value, 'png');
  assert.deepEqual(field(groups[1].rows, '输出格式').choices, ['png', 'jpeg']);
  const quality = field(shared, '质量');
  assert.equal(quality.ids.length, 4);
  const graph = changeOutputSetting(data, quality, 'high');
  for (const node of graph.nodes.filter(isCanvasImageNode)) {
    if (data.outputs.some((slot) => slot.id === node.id))
      assert.equal(node.data.quality, quality.ids.includes(node.id) ? 'high' : 'medium');
  }
});

test('Seedance outputs omit controls fixed by the selected generation mode', () => {
  const data = example();
  const video = create.video({ x: 0, y: 0 });
  data.graph.nodes = [video];
  data.outputs = [{ ...data.outputs[0], id: video.id, kind: 'video', enabled: ['模型', '宽高比', '时长'] }];
  for (const mode of ['reference', 'first', 'first-last', 'edit', 'extend'] as const) {
    video.data.videoComposer!.modelOptions = { seedance: { mode, imageMode: mode.startsWith('first') ? 'first-last' : 'auto' } };
    const labels = outputSettings(data).groups[0].rows.map(row => row.label);
    assert.deepEqual(labels, mode === 'edit' ? ['模型'] : mode === 'reference' ? ['模型', '宽高比', '时长'] : ['模型', '时长']);
  }
});

test('Different media do not share ratios and single outputs retain their controls', () => {
  const data = example();
  data.outputs = data.outputs.slice(0, 1);
  assert.equal(outputSettings(data).shared.length, 0);
  const video = create.video({ x: 0, y: 0 });
  data.graph.nodes.push(video);
  data.outputs.push({ ...data.outputs[0], id: video.id, kind: 'video', enabled: ['宽高比', '时长'] });
  const { shared, groups } = outputSettings(data);
  assert.equal(shared.length, 0);
  assert.equal(groups.length, 2);
  assert.equal(groups[1].rows.length, 2);
  for (const slot of data.outputs) slot.enabled = [];
  assert.deepEqual(outputSettings(data), { groups: [], shared: [] });
});
