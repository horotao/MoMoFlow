import assert from 'node:assert/strict';
import test, { type TestContext } from 'node:test';
import { composerChannel, composerModelId, composerSettings } from '../../nodes/imageComposerSettings.ts';
import type { TechniqueData } from '../../nodes/technique.ts';
import { failRun, startRun } from '../../nodes/techniqueHistory.ts';
import { isCanvasImageNode, isCanvasTextNode } from '../../nodes/types.ts';
import { characterLockGraph } from './characterLock.ts';
import { depthMapTemplate } from './depthMap.ts';
import { normalMapTemplate } from './normalMap.ts';
import { changeOutputSetting, outputSettings, textStepSettings, type OutputRow } from './outputSettings.ts';
import { swapBackgroundTemplate } from './swapBackground.ts';
import { insertTechnique, techniqueTemplate } from './techniqueLibrary.ts';
import { rememberTechniqueSettings, seedTechniqueSettings } from './techniquePreferences.ts';

const origin = 'http://localhost:5173';
const position = { x: 0, y: 0 };
function storage(t: TestContext) {
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  const values = new Map<string, string>();
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => values.set(key, value),
  } });
  t.after(() => {
    if (previous) Object.defineProperty(globalThis, 'localStorage', previous);
    else Reflect.deleteProperty(globalThis, 'localStorage');
  });
  return values;
}

const text = (data: TechniqueData) => textStepSettings(data)[0].rows;
const output = (data: TechniqueData) => outputSettings(data).groups[0].rows;
const values = (rows: OutputRow[]) => rows.map(row => row.value);
function change(data: TechniqueData, rows: OutputRow[], label: string, value: string) {
  const row = rows.find(item => item.label === label);
  assert.ok(row);
  data.graph = changeOutputSetting(data, row, value);
}

test('首次成功后记住同一技法的设置，之后选择即生效，已有节点、模板和其他技法保持独立', t => {
  const saved = storage(t);
  const template = depthMapTemplate(origin);
  const original = structuredClone(template);
  const { id, data } = insertTechnique(template, position);
  change(data, text(data), '模型', 'gpt-6-luna');
  change(data, text(data), '推理强度', 'xhigh');
  change(data, output(data), '模型', 'gpt-image-2-6-flare');
  change(data, output(data), '渠道商', 'OpenAI 官方');
  change(data, output(data), '宽高比', '16:9');
  change(data, output(data), '分辨率', '2K');
  data.runCount = 3;
  data.label = '私有名称';
  data.graph.nodes.find(isCanvasTextNode)!.data.textComposer.prompt = '私有提示词';
  data.runs = [failRun(startRun(data, [], []))];
  rememberTechniqueSettings(id, data, 'selection');
  assert.equal(saved.size, 0);
  const before = insertTechnique(template, position);
  rememberTechniqueSettings(id, data, 'generated');
  assert.equal(saved.size, 1);
  assert.doesNotMatch([...saved.values()][0], /私有|http:|blob:|prompt|runs|results|presets/);
  const next = insertTechnique(depthMapTemplate(origin), position, 1);
  assert.deepEqual(values(text(next.data)), ['gpt-6-luna', 'xhigh']);
  assert.deepEqual(values(output(next.data)), ['gpt-image-2-6-flare', 'OpenAI 官方', '16:9', '2K']);
  assert.equal(next.data.runCount, 3);
  assert.equal(next.data.runs, undefined);
  change(next.data, text(next.data), '推理强度', 'low');
  rememberTechniqueSettings(next.id, next.data, 'selection');
  assert.equal(text(insertTechnique(template, position).data)[1].value, 'low');
  assert.equal(text(data)[1].value, 'xhigh');
  assert.deepEqual(before.data, original.data);
  assert.deepEqual(template, original);
  const other = insertTechnique(normalMapTemplate(origin), position);
  assert.deepEqual(values(text(other.data)), ['deepseek-v4.1-flash', 'high']);
  assert.equal(output(other.data)[3].value, '1K');
  assert.equal(other.data.runCount, undefined);
});

test('切换渠道和分辨率后仍保留手选的自动宽高比，参考图推算的比例不写入偏好', t => {
  storage(t);
  const recipe = swapBackgroundTemplate(origin);
  const { id, data } = insertTechnique(recipe, position);
  change(data, output(data), '渠道商', 'OpenAI 官方');
  change(data, output(data), '分辨率', '2K');
  change(data, output(data), '宽高比', 'auto');
  rememberTechniqueSettings(id, data, 'generated');
  assert.deepEqual(values(output(insertTechnique(recipe, position).data)), values(output(data)));
  const image = data.graph.nodes.filter(isCanvasImageNode).find(n => n.id === data.outputs[0].id)!;
  image.data.composer.followReferenceRatio = true;
  image.data.composer.ratio = '3:4';
  rememberTechniqueSettings(id, data, 'selection');
  assert.equal(output(insertTechnique(recipe, position).data)[2].value, 'auto');
});

test('角色锁定记住两张正面图的统一设置及每个角度的单独选择', t => {
  storage(t);
  const { data, id } = characterLockGraph();
  change(data, outputSettings(data).shared, '模型', 'gpt-image-2-6-flare');
  change(data, outputSettings(data).shared, '渠道商', 'OpenAI 官方');
  change(data, outputSettings(data).groups[2].rows, '模型', 'nano-banana-3');
  change(data, outputSettings(data).groups[4].rows, '渠道商', 'APIMart 标准');
  rememberTechniqueSettings(id, data, 'generated');
  const next = insertTechnique(techniqueTemplate(characterLockGraph().data, id), position);
  const settings = (recipe: TechniqueData) => recipe.graph.nodes.filter(isCanvasImageNode)
    .filter(n => n.id !== recipe.inputs[0].id)
    .map(n => [composerModelId(n.data), composerSettings(n.data).channel ?? composerChannel(n.data), n.data.composer.ratio]);
  assert.deepEqual(settings(next.data), settings(data));
  assert.deepEqual(outputSettings(next.data).groups.map(g => values(g.rows)), outputSettings(data).groups.map(g => values(g.rows)));
});

test('已有运行记录只初始化一次，忽略失败记录和构建器已关闭的参数', t => {
  storage(t);
  const recipe = swapBackgroundTemplate(origin);
  recipe.data.techniqueId = 'custom';
  const older = insertTechnique(recipe, position);
  const newer = insertTechnique(recipe, position);
  const failed = insertTechnique(recipe, position);
  const run = startRun(recipe.data, [], []);
  older.data.runs = [{ ...run, status: 'done', startedAt: 1 }];
  newer.data.runs = [{ ...run, status: 'done', startedAt: 2 }];
  failed.data.runs = [failRun({ ...run, startedAt: 3 })];
  change(newer.data, text(newer.data), '模型', 'gpt-6.1-terra');
  change(newer.data, output(newer.data), '渠道商', 'APIMart 标准');
  change(newer.data, output(newer.data), '质量', 'max');
  seedTechniqueSettings([newer, older, failed]);
  seedTechniqueSettings([older]);
  recipe.data.outputs[0].enabled = ['质量'];
  const next = insertTechnique(recipe, position);
  assert.equal(text(next.data)[0].value, 'gpt-6.1-terra');
  assert.equal(output(next.data)[0].value, 'max');
  const image = next.data.graph.nodes.filter(isCanvasImageNode).find(n => n.id === next.data.outputs[0].id)!;
  assert.equal(composerChannel(image.data), 'gpt-image-2.6-ext');
});

test('无效选项、损坏或不可用的存储不阻塞新建或生成', t => {
  const saved = storage(t);
  const recipe = normalMapTemplate(origin);
  rememberTechniqueSettings(recipe.id, recipe.data, 'generated');
  const [key] = saved.keys();
  saved.set(key, JSON.stringify({ runCount: 50, steps: { 'internal/0': { 模型: 'unknown', 推理强度: 'bad' },
    'image/0': { 分辨率: '99K', 渠道商: 'unknown' } } }));
  const next = insertTechnique(recipe, position);
  assert.equal(next.data.runCount, 1);
  assert.deepEqual(next.data.graph, recipe.data.graph);
  saved.set(key, '{');
  assert.deepEqual(insertTechnique(recipe, position).data, recipe.data);
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, get() { throw Error('blocked'); } });
  rememberTechniqueSettings(recipe.id, recipe.data, 'generated');
  assert.deepEqual(insertTechnique(recipe, position).data, recipe.data);
});
