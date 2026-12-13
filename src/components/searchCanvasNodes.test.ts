import assert from 'node:assert/strict';
import test from 'node:test';
import { selectedImageResult } from '../nodes/annotationGraph.ts';
import { createImportedCanvasImage } from '../nodes/importCanvasImage.ts';
import { libraryNodeFactories as create } from './libraryCatalog.ts';
import { canvasSearchCategories, searchCanvasNodes } from './searchCanvasNodes.ts';
import type { AppNode } from '../nodes/types.ts';

const position = { x: 0, y: 0 };

test('category search filters by actual node type and stays empty without a query', () => {
  const image = create.image(position);
  image.data.label = '海边';
  const text = create.text(position);
  text.data.text = '参考海边的图片';
  const nodes = [text, image, { ...create.video(position), hidden: true }];
  assert.deepEqual(canvasSearchCategories(nodes), ['全部', '图片', '文本']);
  assert.deepEqual(searchCanvasNodes(nodes, ' 海边 ').map(r => r.id), [image.id, text.id]);
  assert.deepEqual(searchCanvasNodes(nodes, '海边', '文本').map(r => r.id), [text.id]);
  assert.deepEqual(searchCanvasNodes(nodes, '图片', '图片').map(r => r.id), [image.id]);
  assert.deepEqual(searchCanvasNodes(nodes, '参考', '图片'), []);
  assert.deepEqual(searchCanvasNodes(nodes, '  ', '文本'), []);
  assert.deepEqual(searchCanvasNodes(nodes, '', '图片'), []);
  assert.deepEqual(searchCanvasNodes(nodes, '', '全部'), []);
});

test('categories group image and text actions separately from media, groups and workflow tools', () => {
  const nodes: AppNode[] = [
    create.batch(position), create['overlay-image'](position), create.router(position), create['split-text'](position),
    create.export(position), { id: 'group', type: 'canvas-group', position, data: { label: '海岸' } },
    create.audio(position), create.video(position),
  ];
  assert.deepEqual(canvasSearchCategories(nodes), ['全部', '视频', '音频', '动作', '分组', '工具']);
  for (const node of nodes) node.data.label = '海岸';
  assert.deepEqual(searchCanvasNodes(nodes, '海岸', '动作').map(r => r.kind), ['覆盖图片', '分离文本']);
  assert.deepEqual(searchCanvasNodes(nodes, '海岸', '工具').map(r => r.kind), ['批量', '路由', '导出']);
  assert.equal(searchCanvasNodes(nodes, '海岸', '分组')[0].title, '海岸');
  assert.deepEqual(searchCanvasNodes(nodes, '图片', '图片'), []);
});

test('mixed results keep their node type for icons even with identical titles', () => {
  const nodes = [create.image(position), create['overlay-image'](position), create.text(position),
    create.video(position), create.audio(position), create.batch(position), create.router(position)];
  for (const node of nodes) node.data.label = '图片参考';
  assert.deepEqual(searchCanvasNodes(nodes, '图片参考').map(result => result.type),
    ['image', 'overlay-image', 'text', 'video', 'audio', 'batch', 'router']);
});

test('image matches use the current result and imported image, never a text mention of an image', () => {
  const first = { id: 'first', kind: 'image' as const, url: 'blob:first', name: '海边.png' };
  const second = { ...first, id: 'second', url: 'blob:second' };
  const image = create.image(position);
  image.data.results = [first, second];
  image.data.activeResultId = first.id;
  const imported = createImportedCanvasImage(second, position);
  const empty = create.image(position);
  const text = create.text(position);
  text.data.text = '参考图片';
  const nodes = [image, imported, empty, text];
  const thumbnails = () => searchCanvasNodes(nodes, '图片').map(match =>
    match.image && selectedImageResult(match.image)?.url);
  assert.deepEqual(thumbnails(), [first.url, second.url, undefined, undefined]);
  image.data.activeResultId = second.id;
  assert.equal(thumbnails()[0], second.url);
  assert.equal(searchCanvasNodes(nodes, '海边')[0].image, imported);
  assert.equal(searchCanvasNodes(nodes, '图片')[2].image, empty);
});

test('canvas search finds default and renamed images by title and localized type, with titles first', () => {
  const image = create.image(position);
  const cover = create.image(position);
  cover.data.label = 'Cover';
  const text = create.text(position);
  text.data.textComposer.prompt = 'Check the cover image';
  const nodes = [text, cover, image];
  assert.deepEqual(searchCanvasNodes(nodes, '  imAGE ').map(r => r.title), ['Image', 'Cover', 'Text']);
  assert.deepEqual(searchCanvasNodes(nodes, '图片').map(r => r.id), [cover.id, image.id]);
  assert.deepEqual(searchCanvasNodes(nodes, 'cover').map(r => r.id), [cover.id, text.id]);
  assert.deepEqual(searchCanvasNodes(nodes, '   '), []);
});

test('canvas search returns matching current content once per node, including locked group members', () => {
  const text = create.text(position);
  text.data.textComposer.prompt = '生成场景';
  text.data.text = '清晨的山谷'.repeat(40) + '湖边的灯塔';
  text.parentId = 'group';
  text.data.locked = true;
  const nodes: AppNode[] = [
    { id: 'group', type: 'canvas-group', position, data: { label: '海岸' } },
    text, { ...text, id: 'hidden', hidden: true },
  ];
  const results = searchCanvasNodes(nodes, '灯塔');
  assert.deepEqual(results.map(r => r.id), [text.id]);
  assert.match(results[0].preview, /湖边的灯塔/);
  assert.equal(searchCanvasNodes(nodes, '场景')[0].id, text.id);
  assert.equal(searchCanvasNodes(nodes, '分组')[0].title, '海岸');
  assert.deepEqual(searchCanvasNodes([], '灯塔'), []);
});

test('canvas search follows router display names and the add menu action labels', () => {
  const router = create.router(position);
  router.data.label = 'Router 3';
  const grade = create['color-grade'](position);
  grade.data.label = '海报';
  assert.equal(searchCanvasNodes([router], '路由 3')[0].title, '路由 3');
  assert.equal(searchCanvasNodes([grade], '色彩校正')[0].title, '海报');
  assert.equal(searchCanvasNodes([grade], 'color grade')[0].id, grade.id);
});

test('canvas search reads active media prompts without indexing unrelated configuration', () => {
  const image = create.image(position);
  const video = create.video(position);
  const audio = create.audio(position);
  image.data.composer!.prompt = '夏夜的星空';
  video.data.videoComposer!.prompt = '夏夜的海浪';
  audio.data.audioComposer!.prompt = '夏夜的蝉鸣';
  const nodes = [image, video, audio];
  assert.deepEqual(searchCanvasNodes(nodes, '夏夜').map(r => r.kind), ['图片', '视频', '音频']);
  assert.deepEqual(searchCanvasNodes(nodes, 'apimart'), []);
});
