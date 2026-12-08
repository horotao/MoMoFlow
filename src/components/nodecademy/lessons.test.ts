import { isCanvasGrade, isCanvasImageNode } from '../../nodes/types.ts';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { test } from 'node:test';
import { advance, initial, lessons, photo, readProgress, resume } from './lessons.ts';
import { lessonGraph, mergeLessonNodes, restoreCompletedLessons } from './lessonGraph.ts';
import { createLibraryNode } from '../libraryCatalog.ts';
import { generationNodes } from '../../nodes/selectionGeneration.ts';
import { prepareModel, selectedResult } from '../../nodes/executionGraph.ts';
import { changeComposerSettings } from '../../nodes/imageComposerSettings.ts';
import { canvasImageSize } from '../../nodes/canvasImageGeometry.ts';

test('每一步只引用已出现的节点，所有运行结果均有本地预设', () => {
  function checkPhoto(name: string) {
    const path = photo(name).split('#')[0];
    assert.match(path, /^\/nodecademy\/[a-z]+\.jpg$/);
    assert.ok(existsSync('public' + path), path);
  }
  for (const lesson of lessons) {
    checkPhoto(lesson.cover);
    let last = -1;
    for (const step of lesson.steps) {
      assert.ok(step.node === last || step.node === last + 1);
      last = step.node;
      const node = lesson.nodes[last];
      for (const input of node.inputs ?? []) assert.ok(input >= 0 && input < last);
      if (node.kind === 'color-grade') {
        assert.ok(!step.run);
        continue;
      }
      assert.ok(node.output.trim());
      if (node.kind !== 'text') checkPhoto(node.output);
      if (step.run) {
        assert.notEqual(node.kind, 'asset');
        assert.ok(node.duration && node.duration > 0 && node.prompt);
      }
    }
    assert.equal(last, lesson.nodes.length - 1);
  }
});

test('回看保留最远进度，重学保留完成记录且可在最后一步续学', () => {
  for (const lesson of lessons) {
    let progress = initial;
    for (let i = 0; i < lesson.steps.length; i++) progress = advance(lesson, progress);
    assert.ok(progress.finished && progress.done);
    progress = resume(progress);
    assert.equal(progress.step, 0);
    assert.ok(progress.done && !progress.finished);
    for (let i = 1; i < lesson.steps.length; i++) progress = advance(lesson, progress);
    assert.deepEqual(resume(readProgress(lesson, progress)), progress);
    assert.equal(advance(lesson, { ...progress, step: 0 }).reached, progress.reached);
  }
});

test('忽略无效的本地学习进度', () => {
  const lesson = lessons[0];
  for (const [step, reached] of [[-1, 0], [2, 1], [0, 99], [0.5, 1]]) {
    assert.deepEqual(readProgress(lesson, { step, reached, done: true }), initial);
  }
});


test('课程使用正式节点和端口，保留已有节点与手动拖动的位置', () => {
  const course = lessons.find(item => item.id === 'style')!;
  const session = crypto.randomUUID();
  const origin = { x: 1200, y: 0 };
  const first = lessonGraph(course, initial, session, origin);
  const original = createLibraryNode('text', { x: 0, y: 0 });
  const moved = { ...first.nodes[0], position: { x: 900, y: 100 } };
  const complete = lessonGraph(course, { step: 4, reached: 4, done: true, finished: true }, session, origin);
  const nodes = mergeLessonNodes([original, moved], complete.nodes);
  assert.equal(nodes.length, 6);
  assert.equal(nodes[0].id, original.id);
  assert.deepEqual(nodes[1].position, moved.position);
  assert.deepEqual(complete.edges.map(e => [e.sourceHandle, e.targetHandle]), [
    ['result', 'image-0'], ['text', 'text'], ['text', 'prompt'], ['result', 'image-0'],
  ]);
  assert.deepEqual(generationNodes(nodes).map(n => n.id), [original.id, nodes[2].id, nodes[3].id, nodes[5].id]);
  assert.equal(selectedResult(nodes[5])?.url, '/nodecademy/blueclock.jpg');
  assert.equal(prepareModel({ nodes, edges: complete.edges }, nodes[5].id).length, 1);
});

test('模拟运行前后图片节点尺寸一致，续学不重复插入节点', () => {
  for (const course of lessons) {
    const session = crypto.randomUUID();
    const step = course.steps.map(s => Boolean(s.run)).lastIndexOf(true);
    if (step < 0) continue;
    const progress = { ...initial, step, reached: step };
    const origin = { x: 0, y: 0 };
    const before = lessonGraph(course, progress, session, origin);
    const after = lessonGraph(course, advance(course, progress), session, origin);
    const nodes = mergeLessonNodes(before.nodes, after.nodes);
    assert.equal(nodes.length, before.nodes.length);
    const image = before.nodes[course.steps[step].node];
    assert.ok(isCanvasImageNode(image) && image.data.lessonPreset);
    assert.deepEqual(canvasImageSize('auto', image.data.lessonPreset), canvasImageSize('auto', selectedResult(nodes[course.steps[step].node])));
  }
});

test('教学期间只运行预设，结课后所有生成节点可正常运行并保留预设结果', () => {
  for (const course of lessons) {
    if (!course.steps.some(s => s.run)) continue;
    const session = crypto.randomUUID();
    const origin = { x: 0, y: 0 };
    const step = course.steps.length - 1;
    const progress = { ...initial, session, step, reached: step };
    const before = lessonGraph(course, progress, session, origin);
    const target = before.nodes[course.steps[step].node].id;
    assert.equal(generationNodes(before.nodes).length, 0);
    assert.throws(() => prepareModel(before, target), /不能运行/);
    const done = lessonGraph(course, advance(course, progress), session, origin);
    const nodes = mergeLessonNodes(before.nodes, done.nodes);
    assert.equal(generationNodes(nodes).length, course.steps.filter(s => s.run).length);
    assert.equal(prepareModel({ nodes, edges: done.edges }, target).length, 1);
    assert.equal(selectedResult(nodes[course.steps[step].node])?.url, photo(course.cover));
  }
});

test('旧版已完成课程恢复正式生成，同课重学暂停时继续保留预设', () => {
  const course = lessons[0];
  const origin = { x: 0, y: 0 };
  const session = crypto.randomUUID();
  const previous = crypto.randomUUID();
  const progress = { ...initial, session, step: 2, reached: 2, done: true };
  const nodes = [previous, session].flatMap(id => lessonGraph(course, progress, id, origin).nodes);
  const restored = restoreCompletedLessons(nodes, { [course.id]: progress });
  assert.deepEqual(generationNodes(restored).map(n => n.id), [nodes[0].id]);
  assert.equal(restored[1], nodes[1]);
  const completed = restoreCompletedLessons(nodes, { [course.id]: advance(course, progress) });
  assert.equal(generationNodes(completed).length, 2);
  assert.deepEqual(selectedResult(completed[1]), selectedResult(nodes[1]));
});

test('风格课显示比例和再次生成尺寸一致，旧节点可继续调整分辨率和画质', () => {
  const course = lessons.find(item => item.id === 'style')!;
  const session = crypto.randomUUID();
  const progress = { session, step: 4, reached: 4, done: true, finished: true };
  const graph = lessonGraph(course, progress, session, { x: 0, y: 0 });
  const image = graph.nodes[4];
  assert.ok(isCanvasImageNode(image));
  assert.equal(image.data.composer.ratio, '2:3');
  assert.equal(prepareModel(graph, image.id)[0].imageRequest?.size, '2:3');
  const legacy = { ...image, data: { ...image.data, size: '1:1',
    composer: { ...image.data.composer, followReferenceRatio: false } } };
  const [restored] = restoreCompletedLessons([legacy], { style: progress });
  assert.ok(isCanvasImageNode(restored));
  assert.equal(restored.data.size, '2:3');
  const oldPrompt = '保留参考图中的人物身份和服装。采用竖幅低机位仰拍，人物身后留出大面积天空。夕阳从侧后方勾勒发丝和肩部，暖橙色高光与冷色阴影形成鲜明对比。让风吹动头发，保持皮肤与织物的真实纹理，呈现自然抓拍的时装摄影质感。';
  const legacyText = graph.nodes[2];
  assert.ok('text' in legacyText.data);
  legacyText.data.text = oldPrompt;
  restored.data.composer.prompt = oldPrompt;
  graph.nodes[4] = restored;
  graph.nodes = restoreCompletedLessons(graph.nodes, { style: progress });
  for (const [ratio, resolution, quality, outputFormat] of [
    ['16:9', '2K', 'high', 'jpeg'], ['1:1', '4K', 'low', 'png'],
  ]) {
    const current = graph.nodes[4];
    assert.ok(isCanvasImageNode(current));
    const patch = changeComposerSettings(current.data, { ratio }, { resolution, quality, outputFormat });
    graph.nodes[4] = { ...current, data: { ...current.data, ...patch } };
    graph.nodes = restoreCompletedLessons(graph.nodes, { style: progress });
    const request: ReturnType<typeof prepareModel>[number]['imageRequest'] = prepareModel(graph, image.id)[0].imageRequest;
    assert.ok(request);
    assert.equal(request.size, ratio);
    assert.equal(request.resolution, resolution);
    assert.equal(request.quality, quality);
    assert.equal(request.outputFormat, outputFormat);
    assert.doesNotMatch(request.prompt, /竖幅/);
  }
  restored.data.composer.prompt = oldPrompt + '保留竖幅';
  assert.equal(restoreCompletedLessons([restored], {})[0], restored);
});

test('调色练习使用真实动作节点，换步与结课保留用户参数', () => {
  const course = lessons.find(item => item.id === 'grade')!;
  const session = crypto.randomUUID();
  const graph = lessonGraph(course, { ...initial, step: 1, reached: 1 }, session, { x: 0, y: 0 });
  const action = graph.nodes[1];
  assert.ok(isCanvasGrade(action));
  assert.deepEqual(graph.edges.map(e => [e.source, e.sourceHandle, e.target, e.targetHandle]),
    [[graph.nodes[0].id, 'result', action.id, 'image-0']]);
  action.data.settings = { warmth: .3, saturation: 1.2 };
  const finished = lessonGraph(course, { step: 3, reached: 3, done: true, finished: true }, session, { x: 0, y: 0 });
  const nodes = mergeLessonNodes(graph.nodes, finished.nodes);
  assert.deepEqual(nodes[1].data, action.data);
  assert.equal(generationNodes(nodes).length, 0);
});
