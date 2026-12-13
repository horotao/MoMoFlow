import test from 'node:test';
import assert from 'node:assert/strict';
import { createLibraryNode } from '../libraryCatalog.ts';
import { createImportedCanvasImage } from '../../nodes/importCanvasImage.ts';
import type { FileAsset, TextGenerationResult } from '../../nodes/types.ts';
import { filterHistory, generationHistory, groupHistory, mergeHistory } from './history.ts';
import { placeHistory } from './historyActions.ts';

const origin = { x: 0, y: 0 };
const now = new Date(2026, 0, 1, 8, 0);
const today = now.getTime();
const yesterday = new Date(2025, 11, 31, 23, 59).getTime();
const image = (id: string, createdAt?: number): FileAsset => ({
  id, kind: 'image', name: id + '.png', url: 'blob:' + id, createdAt, width: 600, height: 400,
  generation: { version: 1, inputSignature: JSON.stringify(['model-input-v1', 'seedream-5-5', { prompt: '山谷 ' + id }]), outputSignature: id },
});
const text = (id: string, createdAt: number): TextGenerationResult => ({
  id, createdAt, model: 'gpt-6.2-sol', responseId: id, prompt: '旅行文案', text: '越过山谷 ' + id,
});

function sample() {
  const photo = createLibraryNode('image', origin);
  photo.data.results = [image('A', yesterday), image('B', today)];
  photo.data.activeResultId = 'B';
  photo.data.composer!.prompt = '新编辑，尚未运行';
  const writing = createLibraryNode('text', origin);
  writing.data.textHistory = [text('C', today - 100), text('D', today + 100)];
  return [photo, writing];
}

test('history uses all completed versions, skips manual inputs, local text actions and duplicate outputs', () => {
  const uploaded = createImportedCanvasImage({ ...image('original', today), generation: undefined }, origin);
  const input = createLibraryNode('text', origin);
  input.data.text = '输入的内容';
  const split = createLibraryNode('text', origin);
  split.data.textHistory = [{ ...text('split', today), model: 'split-text' }, { ...text('empty', today), text: ' ' }];
  const items = generationHistory([...sample(), ...sample(), uploaded, split, input, createLibraryNode('image', origin)]);
  assert.deepEqual(items.map(entry => entry.id), ['image:A', 'image:B', 'text:C', 'text:D']);
  assert.deepEqual(items.map(entry => entry.title), ['山谷 A', '山谷 B', '旅行文案', '旅行文案']);
  assert.equal(filterHistory(items, 'all', '尚未运行').length, 0);
  assert.equal(filterHistory(items, 'image', '  SEEdrEAM  ').length, 2);
  assert.deepEqual(filterHistory(items, 'text', '山谷 c').map(item => item.id), ['text:C']);
});

test('grouping uses local calendar days across New Year, orders records inside each day, and keeps unknown dates last', () => {
  const unknown = createLibraryNode('image', origin);
  unknown.data.results = [image('old'), image('Sunburst-' + new Date(2024, 7, 5, 3).getTime())];
  const items = generationHistory([...sample(), unknown]);
  const newest = groupHistory(items, true, now);
  assert.deepEqual(newest.map(group => group.label), ['今天', '昨天', '2024年8月5日', '时间未知']);
  assert.deepEqual(newest[0].entries.map(entry => entry.id), ['text:D', 'image:B', 'text:C']);
  const oldest = groupHistory(items, false, now);
  assert.deepEqual(oldest.map(group => group.label), ['2024年8月5日', '昨天', '今天', '时间未知']);
  assert.deepEqual(oldest[2].entries.map(entry => entry.id), ['text:C', 'image:B', 'text:D']);
});

test('includes older generated text and technique images without admitting unrelated uploads', () => {
  const legacy = createLibraryNode('text', origin);
  legacy.data.text = '曾经生成的内容';
  legacy.data.textGeneration = { model: 'gpt-6.2-sol', responseId: 'legacy', createdAt: yesterday };
  const generated = createImportedCanvasImage({ ...image('batch', today), generation: undefined, techniqueBatchId: 'x' }, origin);
  assert.deepEqual(generationHistory([legacy, generated]).map(entry => entry.id), ['text:legacy', 'image:batch']);
});

test('projects interleave by generation time and copies share one searchable record', () => {
  const current = generationHistory(sample());
  const photo = createLibraryNode('image', origin);
  photo.data.results = [{ ...image('B', today), url: 'blob:saved-copy' }, image('E', today + 50), image('F')];
  const other = generationHistory([photo]);
  const merged = mergeHistory([
    { name: '当前画布', entries: current },
    { name: '山谷海报', entries: other },
  ]);
  const order = (newest: boolean) => groupHistory(merged, newest, now).map(day => day.entries.map(entry =>
    entry.kind === 'image' ? entry.asset.id : entry.result.id));
  assert.deepEqual(order(true), [['D', 'E', 'B', 'C'], ['A'], ['F']]);
  assert.deepEqual(order(false), [['A'], ['C', 'B', 'E', 'D'], ['F']]);
  const found = filterHistory(merged, 'image', '海报');
  assert.equal(found.length, 3);
  assert.deepEqual(found[0].projects, ['当前画布', '山谷海报']);
  assert.equal(found[0].kind === 'image' && found[0].asset.url, 'blob:B');
  assert.equal(current[1].projects, undefined);
});

test('adding a legacy text to another project keeps its identity without merging separate runs', () => {
  const source = createLibraryNode('text', origin);
  source.data.text = '旧项目里的生成结果';
  source.data.textGeneration = { model: 'gpt-6.2-sol', responseId: '', createdAt: yesterday };
  const original = generationHistory([source]);
  const copy = generationHistory(placeHistory(original, origin, []).nodes);
  source.data.textGeneration.createdAt = today;
  const merged = mergeHistory([
    { name: '原项目', entries: original },
    { name: '新项目', entries: copy },
    { name: '另一次生成', entries: generationHistory([source]) },
  ]);
  assert.equal(merged.length, 2);
  assert.deepEqual(merged.map(item => item.projects), [['原项目', '新项目'], ['另一次生成']]);
});

test('adding history reuses the exact selected output, avoids existing nodes and adds no duplicate history', () => {
  const nodes = sample();
  const items = generationHistory(nodes);
  const occupied = [{ x: -8000, y: -250, width: 16000, height: 500 }];
  const { nodes: added, bounds } = placeHistory([items[0], items[2]], origin, occupied);
  assert.equal(added.length, 2);
  assert(added.every(node => node.selected && !nodes.some(source => source.id === node.id)));
  assert.equal(bounds.x + bounds.width / 2, 0);
  assert(bounds.y >= 250 || bounds.y + bounds.height <= -250);
  assert.equal(added[0].type === 'sunburst' && added[0].data.results?.[0].url, 'blob:A');
  assert.equal(added[1].type === 'text' && added[1].data.text, '越过山谷 C');
  assert.equal(generationHistory([...nodes, ...added]).length, items.length);
});
