import assert from 'node:assert/strict';
import test from 'node:test';
import { characterLockGraph } from '../components/technique/characterLock.ts';
import { depthMapTemplate } from '../components/technique/depthMap.ts';
import { normalMapTemplate } from '../components/technique/normalMap.ts';
import { swapBackgroundTemplate } from '../components/technique/swapBackground.ts';
import { changeComposerChannel, composerModelId } from '../nodes/imageComposerSettings.ts';
import { nanoBanana3Model } from '../nodes/nanoBanana.ts';
import type { TechniqueData } from '../nodes/technique.ts';
import { startRun } from '../nodes/techniqueHistory.ts';
import { isCanvasImageNode, isCanvasTextNode } from '../nodes/types.ts';
import { migrateTechniqueDefaults } from './techniqueDefaults.ts';

const origin = 'http://localhost:5173';

function oldPresets(data: TechniqueData) {
  const map = data.techniqueId === 'normal-map' || data.techniqueId === 'depth-map';
  if (map || data.techniqueId === 'swap-background') {
    const text = data.graph.nodes.find(isCanvasTextNode)!.data.textComposer;
    text.selection.modelIds = ['gpt-6.1-terra'];
    text.reasoningEffort = map ? 'medium' : 'low';
  }
  for (const node of data.graph.nodes.filter(isCanvasImageNode)) {
    if (data.inputs.some(input => input.id === node.id)) continue;
    const image = node.data;
    if (map) {
      image.composer.modelSettings!['nano-banana-3'].resolution = '2K';
    } else {
      Object.assign(image, changeComposerChannel(image, 'openai'));
      delete image.channelModel;
      delete image.complexity;
      delete image.moderation;
    }
  }
}

test('四个旧内置技法升级后与新模板一致，保留运行记录，重新设回旧值仍能保存', () => {
  const recipes = [swapBackgroundTemplate(origin), normalMapTemplate(origin), depthMapTemplate(origin), characterLockGraph()];
  for (const { data } of recipes) {
    const legacy = structuredClone(data);
    delete legacy.generationDefaultsVersion;
    oldPresets(legacy);
    legacy.runs = [startRun(legacy, [], [])];
    const history = structuredClone(legacy.runs);
    migrateTechniqueDefaults(legacy);
    assert.deepEqual(legacy, { ...data, runs: history });
    oldPresets(legacy);
    const reloaded = structuredClone(legacy);
    migrateTechniqueDefaults(reloaded);
    assert.deepEqual(reloaded, legacy);
  }
});

test('旧技法保留已选的文本模型、思考强度、图像渠道和分辨率，自定义技法保持原样', () => {
  const { data } = swapBackgroundTemplate(origin);
  delete data.generationDefaultsVersion;
  oldPresets(data);
  const custom = { ...structuredClone(data), techniqueId: 'custom' };
  const saved = structuredClone(custom);
  migrateTechniqueDefaults(custom);
  assert.deepEqual(custom, saved);

  const text = data.graph.nodes.find(isCanvasTextNode)!.data.textComposer;
  text.selection.modelIds = ['gpt-6-luna'];
  text.reasoningEffort = 'max';
  const output = data.graph.nodes.filter(isCanvasImageNode).find(n => n.id === data.outputs[0].id)!;
  Object.assign(output.data, changeComposerChannel(output.data, 'gpt-image-2.6'));
  const original = structuredClone(data.graph);
  migrateTechniqueDefaults(data);
  assert.deepEqual(data.graph, original);

  const depth = depthMapTemplate(origin).data;
  delete depth.generationDefaultsVersion;
  oldPresets(depth);
  const image = depth.graph.nodes.filter(isCanvasImageNode).find(n => composerModelId(n.data) === 'nano-banana-3')!;
  const settings = image.data.composer.modelSettings!['nano-banana-3'];
  settings.resolution = '4K';
  settings.channel = nanoBanana3Model;
  const before = structuredClone(image);
  migrateTechniqueDefaults(depth);
  assert.deepEqual(image, before);
});
