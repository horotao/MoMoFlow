import { snap } from '../shared/range.ts';
import { selectedImageResult } from '../../annotationGraph.ts';
import { isCanvasImageNode } from '../../types.ts';
import { moveView } from '../shared/navigation.ts';
import { connectedResult, appendResult, resultBounds, resultHandles } from '../shared/result.ts';
import { canReset, resetAction } from './settings.ts';
import { isCanvasWire, isImageWire } from '../../connectionRules.ts';
import assert from 'node:assert/strict';
import test from 'node:test';
import { createLibraryNode } from '../../../components/libraryCatalog.ts';
import { hasLegacyImageGraph, migrateLegacyImageGraph } from '../../../persistence/legacyImageMigration.ts';
import { canConnect } from '../../connectionRules.ts';
import { routedEdges } from '../../router.ts';
import { filterImage, samples, selectPixels, tiltAmount } from './filter.ts';
import { traceSegment } from './mask.ts';
import { controls, defaults, visibleKeys, type Settings, type Point } from './settings.ts';

test('both modes expose the matching filter controls in order, retaining the common radius', () => {
  const extras = {
    gaussian: [],
    box: [],
    motion: ['angle'],
    radial: ['radialMode', 'radialStrength'],
    bilateral: ['edgeThreshold'],
    bokeh: ['bokehShape'],
    tiltshift: ['tiltCenter', 'tiltWidth', 'tiltOrientation'],
    targetcolor: ['targetColor', 'targetTolerance', 'targetInvert'],
  };
  assert.deepEqual(Object.keys(controls.blurType.options), Object.keys(extras));
  for (const blurType of Object.keys(extras) as Settings['blurType'][]) {
    const full = ['mode', 'blurType', 'radius', ...extras[blurType]];
    assert.deepEqual(visibleKeys({ ...defaults, mode: 'full', blurType }), full);
    assert.deepEqual(visibleKeys({ ...defaults, mode: 'draw', blurType }), [
      ...full,
      'brushSize',
      'brushHardness',
      'brushIntensity',
      'erase',
    ]);
  }
  assert.deepEqual(
    [
      defaults.mode,
      defaults.blurType,
      defaults.radius,
      defaults.brushSize,
      defaults.brushHardness,
      defaults.brushIntensity,
      defaults.erase,
    ],
    ['draw', 'gaussian', 8, 80, 0.5, 1, false]
  );
  assert.equal(snap(0.524, controls.tiltWidth), 0.5);
  assert.equal(snap(-5, controls.brushIntensity), 0.05);
  assert.equal(snap(999, controls.brushSize), 800);
  assert.equal(snap(68, controls.edgeThreshold), 70);
});

const size = 31,
  index = (x: number, y: number) => 4 * (y * size + x);
function fixture() {
  const pixels = new Uint8ClampedArray(size * size * 4);
  for (let i = 3; i < pixels.length; i += 4) pixels[i] = 255;
  for (let y = 0; y < size; y++) pixels[index(20, y)] = 255;
  return pixels;
}
function image(data = fixture()): ImageData {
  return { data, width: size, height: size, colorSpace: 'srgb' };
}
test('zero radius skips every effect, including transparent directional layers', () => {
  const src = image();
  for (const blurType of Object.keys(controls.blurType.options) as Settings['blurType'][]) {
    assert.equal(filterImage(src, { ...defaults, blurType, radius: 0 }, 1), src);
  }
});
test('motion spans both sides, radial transforms start at identity and preserve extent at different radii', () => {
  const motion = samples({ ...defaults, blurType: 'motion', angle: 90 }, 0.5);
  assert.equal(motion.length, 17);
  assert.deepEqual(
    motion.map((v) => v.y),
    Array.from({ length: 17 }, (_, i) => i / 2 - 4)
  );
  const zoom = samples({ ...defaults, blurType: 'radial' }, 1);
  assert.equal(zoom.length, 9);
  assert.equal(zoom[0].zoom, 1);
  assert.equal(zoom[8].zoom, 1.15);
  const spin = samples({ ...defaults, blurType: 'radial', radialMode: 'spin', radius: 22 }, 0.5);
  assert.equal(spin.length, 23);
  assert.equal(spin[0].rotation, 0);
  assert.ok(Math.abs(spin[22].rotation - Math.PI / 60) < 1e-10);
});
test('tilt uses a linear ramp one half-band wide and applies it to alpha on the chosen axis', () => {
  assert.deepEqual(
    [0, 0.25, 0.375, 0.5].map((p) => tiltAmount(p, 0, 0.5)),
    [0, 0, 0.5, 1]
  );
  for (const tiltOrientation of ['horizontal', 'vertical'] as const) {
    const blurred = image(fixture().fill(0));
    selectPixels(image(), blurred, { ...defaults, blurType: 'tiltshift', tiltOrientation });
    assert.equal(blurred.data[index(15, 15) + 3], 255);
    assert.equal(blurred.data[index(0, 15) + 3], tiltOrientation === 'horizontal' ? 255 : 0);
  }
});
test('target tolerance is inclusive per RGB channel and invert swaps the entire RGBA pixel', () => {
  const src = image();
  src.data.set([160, 40, 160, 255, 161, 100, 100, 255]);
  for (const targetInvert of [false, true]) {
    const blurred = image(fixture().fill(0));
    selectPixels(src, blurred, {
      ...defaults,
      blurType: 'targetcolor',
      targetColor: '#646464',
      targetInvert,
    });
    assert.deepEqual(
      [...blurred.data.slice(0, 8)],
      targetInvert ? [160, 40, 160, 255, 0, 0, 0, 0] : [0, 0, 0, 0, 161, 100, 100, 255]
    );
  }
});
function apply(src: ImageData, patch: Partial<Settings>, scale = 1) {
  return filterImage(src, { ...defaults, ...patch }, scale).data;
}
function impulse() {
  const src = image();
  for (let i = 0; i < src.data.length; i += 4) src.data[i] = 0;
  src.data[index(15, 15)] = 255;
  return src;
}
test('box averages a complete square once and scales its radius with the preview', () => {
  const result = apply(impulse(), { blurType: 'box', radius: 4 }, 0.5);
  assert.equal(result[index(15, 15)], 10);
  assert.equal(result[index(17, 17)], 10);
  assert.equal(result[index(18, 15)], 0);
  assert.deepEqual(result, apply(impulse(), { blurType: 'box', radius: 2 }));
});
test('bilateral mixes across a color boundary progressively as the threshold increases', () => {
  for (const radius of [1, 8, 22, 100]) {
    const values = [5, 50, 200].map((edgeThreshold) => {
      const src = image();
      for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) src.data[index(x, y)] = x < 15 ? 0 : 90;
      return apply(src, { blurType: 'bilateral', radius, edgeThreshold })[index(14, 15)];
    });
    assert.equal(values[0], 0);
    assert.ok(values[0] < values[1] && values[1] < values[2] && values[2] < 45);
  }
});
test('aperture coverage distinguishes all shapes even at one pixel and fills the highlight', () => {
  for (const radius of [1, 6]) {
    const [circle, hex, pent] = (['circle', 'hexagon', 'pentagon'] as const).map((bokehShape) =>
      apply(impulse(), { blurType: 'bokeh', radius, bokehShape })
    );
    assert.notDeepEqual(circle, hex);
    assert.notDeepEqual(circle, pent);
    assert.notDeepEqual(hex, pent);
    if (radius === 6) {
      assert.ok(circle[index(21, 15)] > 0);
      assert.equal(hex[index(21, 15)], 0);
      assert.ok(pent[index(15, 9)] > 0);
      assert.equal(pent[index(15, 21)], 0);
      for (const result of [circle, hex, pent])
        for (let x = 11; x <= 19; x++) assert.ok(result[index(x, 15)] > 0);
    }
  }
});
test('bokeh keeps an isolated warm light bright and gives it the selected iris outline', () => {
  const results = (['circle', 'hexagon', 'pentagon'] as const).map((bokehShape) => {
    const src = impulse();
    for (let y = 14; y <= 16; y++)
      for (let x = 14; x <= 16; x++) src.data.set([255, 200, 110, 255], index(x, y));
    const data = apply(src, { blurType: 'bokeh', radius: 11, bokehShape });
    const [r, g, b] = data.slice(index(15, 15), index(15, 15) + 3);
    assert.ok(r > 120 && r > g && g > b);
    assert.equal(data[index(0, 0)], 0);
    return data;
  });
  const [circle, hex, pent] = results;
  assert.ok(circle[index(25, 15)] > hex[index(25, 15)] + 45);
  assert.ok(hex[index(15, 25)] > pent[index(15, 25)] + 45);
  assert.ok(pent[index(15, 5)] > pent[index(15, 25)] + 45);
});
test('bokeh leaves bright backgrounds diffuse and keeps alpha independent of highlight strength', () => {
  const bright = impulse();
  for (let i = 0; i < bright.data.length; i += 4) bright.data.set([180, 180, 180, 255], i);
  bright.data.set([255, 255, 255, 255], index(15, 15));
  assert.equal(apply(bright, { blurType: 'bokeh', radius: 10 })[index(15, 15)], 180);
  const alpha = (v: number) => {
    const src = impulse();
    for (let i = 0; i < src.data.length; i += 4) src.data.set([0, 0, 0, i % 12 === 0 ? 0 : 128], i);
    src.data.set([v, v, v, 255], index(15, 15));
    return apply(src, { blurType: 'bokeh', radius: 8 }).filter((_, i) => i % 4 === 3);
  };
  assert.deepEqual(alpha(255), alpha(0));
});
test('overlapping red and blue lights mix symmetrically without changing unlit corners', () => {
  const src = impulse();
  src.data[index(15, 15)] = 0;
  src.data.set([255, 0, 0, 255], index(11, 15));
  src.data.set([0, 0, 255, 255], index(19, 15));
  const result = apply(src, { blurType: 'bokeh', radius: 8 });
  const i = index(15, 15);
  assert.ok(result[i] > 10);
  assert.equal(result[i], result[i + 2]);
  assert.equal(result[i + 1], 0);
  assert.equal(result[0], 0);
});
test('transparent green cannot tint the neighboring red, including on a one-row image', () => {
  for (const blurType of ['box', 'bilateral', 'bokeh'] as const) {
    const src = {
      ...image(),
      width: 2,
      height: 1,
      data: Uint8ClampedArray.from([0, 255, 0, 0, 255, 0, 0, 255]),
    };
    const result = apply(src, { blurType, radius: 1, edgeThreshold: 200 });
    assert.deepEqual([...result.slice(4, 7)], [255, 0, 0]);
    assert.deepEqual([...result.slice(0, 3)], [255, 0, 0]);
    if (blurType === 'box') assert.deepEqual([...result], [255, 0, 0, 85, 255, 0, 0, 170]);
  }
});
test('brush preserves individual samples, fills sparse moves and avoids stamping the same endpoint twice', () => {
  const points: Point[] = [];
  const stamp = (x: number, y: number) => points.push([x, y]);
  traceSegment([0, 0], undefined, 2, 0.25, stamp);
  traceSegment([0, 0.5], [0, 0], 2, 0.25, stamp);
  traceSegment([0, 0.5], [0, 0.5], 2, 0.25, stamp);
  traceSegment([0.01, 0.5], [0, 0.5], 2, 0.25, stamp);
  assert.deepEqual(points, [
    [0, 0],
    [0, 0.125],
    [0, 0.25],
    [0, 0.375],
    [0, 0.5],
    [0.01, 0.5],
  ]);
});
test('Blur accepts one image slot including routed images, respects locks and survives graph migration', () => {
  const pos = { x: 0, y: 0 },
    blur = createLibraryNode('blur', pos),
    image = createLibraryNode('image', pos),
    router = createLibraryNode('router', pos),
    batch = createLibraryNode('batch', pos);
  blur.data.settings = { blurType: 'motion', angle: 90 };
  blur.data.strokes = [{ points: [[0.3, 0.5]], radius: 0.1, hardness: 0.5, intensity: 1, erase: false }];
  const nodes = [image, blur, router, batch];
  const wire = {
    id: 'in',
    source: image.id,
    target: blur.id,
    sourceHandle: 'result',
    targetHandle: 'image-0',
  };
  assert.ok(canConnect(wire, nodes, []));
  assert.equal(canConnect({ ...wire, targetHandle: 'image-1' }, nodes, []), false);
  assert.equal(canConnect({ ...wire, source: batch.id, sourceHandle: 'batch' }, nodes, []), false);
  const edges = [
    { ...wire, target: router.id, targetHandle: 'in' },
    { ...wire, id: 'out', source: router.id, sourceHandle: 'out' },
  ];
  assert.ok(canConnect(edges[1], nodes, [edges[0]]));
  assert.equal(routedEdges(edges).find((e) => e.target === blur.id)?.source, image.id);
  assert.equal(hasLegacyImageGraph(nodes, edges), false);
  assert.deepEqual(
    migrateLegacyImageGraph(nodes, edges).nodes.find((n) => n.id === blur.id)?.data,
    blur.data
  );
  blur.data.locked = true;
  assert.equal(canConnect(wire, nodes, []), false);
});

test('painting navigation preserves the image point under the pointer even at zoom limits', () => {
  const view = { x: 10, y: -30, zoom: 2 },
    anchor = { x: 110, y: 70 };
  assert.deepEqual(moveView(view, anchor, anchor, 10, 0.1), { x: -290, y: -330, zoom: 8 });
  assert.deepEqual(moveView(view, anchor, { x: 90, y: 55 }, 1, 0.1), { x: -10, y: -45, zoom: 2 });
  assert.deepEqual(moveView(view, anchor, { x: 90, y: 55 }, 0.001, 0.1), { x: 85, y: 50, zoom: 0.1 });
});
test('reset accounts for hidden settings and strokes and leaves node identity intact', () => {
  const { data } = createLibraryNode('blur', { x: 0, y: 0 });
  data.settings.radius = defaults.radius;
  assert.equal(canReset(data), false);
  data.settings.angle = 90;
  assert.equal(canReset(data), true);
  data.settings = {};
  data.paintedAsset = 'input';
  data.strokes.push({ points: [[0.5, 0.5]], radius: 0.1, hardness: 1, intensity: 1, erase: false });
  assert.equal(canReset(data), true);
  const restored = { ...data, ...resetAction() };
  assert.equal(canReset(restored), false);
  assert.equal(restored.paintedAsset, undefined);
  assert.equal(restored.label, data.label);
  assert.equal(data.strokes.length, 1);
});
test('sent images keep a provenance wire through normal and legacy loads without becoming model inputs', () => {
  const pos = { x: 0, y: 0 },
    blur = createLibraryNode('blur', pos),
    image = createLibraryNode('image', pos);
  image.data.imageSource = 'imported';
  const nodes = [blur, image],
    // Use the serialized IDs from existing canvases, independent of the current constants.
    wire = {
      id: 'output',
      source: blur.id,
      target: image.id,
      sourceHandle: 'blur-result',
      targetHandle: 'blur-origin',
      reconnectable: false,
    };
  assert.equal(
    connectedResult(blur.id, [wire], (id) => nodes.find((node) => node.id === id)),
    wire
  );
  assert.equal(isCanvasWire(wire), true);
  assert.equal(isImageWire(wire), false);
  assert.equal(hasLegacyImageGraph(nodes, [wire]), false);
  assert.deepEqual(migrateLegacyImageGraph(nodes, [wire]).edges, [wire]);
  assert.deepEqual(
    migrateLegacyImageGraph(nodes, [wire, { ...wire, id: 'old', target: 'missing', targetHandle: 'legacy' }])
      .edges,
    [wire]
  );
  assert.deepEqual(migrateLegacyImageGraph(nodes, [{ ...wire, target: blur.id }]).edges, []);
});
test('resends follow only the last valid result wire of this Blur, even after a move or rename', () => {
  const pos = { x: 80, y: 240 };
  const first = createLibraryNode('image', pos),
    last = createLibraryNode('image', pos);
  const model = createLibraryNode('image', pos);
  first.data.imageSource = last.data.imageSource = 'imported';
  last.data.label = '我的结果';
  const nodes = [first, last, model];
  const get = (id: string) => nodes.find((n) => n.id === id);
  const wire = (target: string) => ({ id: target, source: 'blur', target, ...resultHandles });
  const unrelated = [
    wire(model.id),
    wire('missing'),
    { ...wire(first.id), source: 'other' },
    { ...wire(first.id), targetHandle: 'image-0' },
  ];
  assert.equal(connectedResult('blur', unrelated, get), undefined);
  const edges = [wire(first.id), wire(last.id), ...unrelated];
  assert.equal(connectedResult('blur', edges, get)?.target, last.id);
  assert.equal(
    connectedResult(
      'blur',
      edges.filter((e) => e.target !== last.id),
      get
    )?.target,
    first.id
  );
  assert.equal(connectedResult('blur', [], get), undefined);
});

test('resends append in order and select the newest image even when viewing an earlier version', () => {
  const node = createLibraryNode('image', { x: 111, y: 222 });
  node.data.imageSource = 'imported';
  node.data.label = '自定义标题';
  const old = {
    id: 'old',
    kind: 'image' as const,
    name: 'old.png',
    url: 'blob:old',
    size: 42,
    mimeType: 'image/png',
    createdAt: 1,
  };
  const next = { ...old, id: 'new', url: 'blob:new' };
  node.data.results = [old];
  node.data.activeResultId = old.id;
  const other = createLibraryNode('image', { x: 0, y: 0 });
  const updated = appendResult([node, other], node.id, next);
  assert.deepEqual(updated[0], {
    ...node,
    data: { ...node.data, results: [old, next], activeResultId: next.id },
  });
  assert.equal(updated[1], other);
  assert.deepEqual(node.data.results, [old]);
  const result = updated[0];
  assert.ok(isCanvasImageNode(result));
  assert.equal(selectedImageResult(result), next);
  const browsing = { ...result, data: { ...result.data, activeResultId: old.id } };
  assert.equal(selectedImageResult(browsing), old);
  const third = { ...next, id: 'third' };
  const latest = appendResult([browsing], node.id, third)[0];
  assert.ok(isCanvasImageNode(latest));
  assert.deepEqual(latest.data.results, [old, next, third]);
  assert.equal(selectedImageResult(latest), third);
  assert.equal(selectedImageResult(browsing), old);
  node.data.locked = true;
  assert.equal(appendResult([node], node.id, next)[0], node);
});

test('new results leave space for existing cards', () => {
  const source = { x: 10, y: 20, width: 384, height: 351 },
    size = { width: 640, height: 384 };
  const first = resultBounds(source, size, () => false);
  const second = resultBounds(source, size, (rect) => rect.y < first.y + first.height);
  assert.ok(first.x > source.x + source.width);
  assert.equal(second.x, first.x);
  assert.ok(second.y > first.y + first.height);
});
