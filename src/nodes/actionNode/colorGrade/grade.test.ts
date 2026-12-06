import assert from 'node:assert/strict';
import test from 'node:test';
import { createLibraryNode } from '../../../components/libraryCatalog.ts';
import { hasLegacyImageGraph, migrateLegacyImageGraph } from '../../../persistence/legacyImageMigration.ts';
import { connectedResult, resultHandles } from '../shared/result.ts';
import { canConnect, isImageWire } from '../../connectionRules.ts';
import { routedEdges } from '../../router.ts';
import { scopeDimensions } from './scopes.ts';
import { gradePixels } from './grade.ts';
import { defaultScope, gradeControls, gradeDefaults, gradeKeys, type Grade } from './settings.ts';

test('the inspector exposes the eight linear FLORA ranges in order and a preview-only switch', () => {
  assert.deepEqual(
    gradeKeys.map((k) => {
      const f = gradeControls[k];
      return f.kind === 'range' ? [k, f.min, f.max, f.initial, f.step] : [k, f.initial];
    }),
    [
      ['warmth', -0.5, 0.5, 0, 0.05],
      ['contrast', 0.5, 2, 1, 0.1],
      ['saturation', 0, 2, 1, 0.1],
      ['brightness', 0.5, 1.5, 1, 0.05],
      ['highlights', -1, 1, 0, 0.05],
      ['shadows', -1, 1, 0, 0.05],
      ['tint', -1, 1, 0, 0.05],
      ['hueShift', -180, 180, 0, 1],
      ['showScope', true],
    ]
  );
});

function pixel(rgb: number[], settings: Partial<Grade>) {
  const bytes = new Uint8ClampedArray([...rgb, 97]);
  gradePixels(bytes, { ...gradeDefaults, ...settings });
  assert.equal(bytes[3], 97);
  return [...bytes.slice(0, 3)];
}
// Reference values measured with FLORA's browser action on opaque color patches.
test('neutral settings preserve colors, tint and warmth offset channels, hue uses CSS rotation', () => {
  const gray = [128, 128, 128],
    red = [255, 0, 0];
  assert.deepEqual(pixel([37, 217, 91], {}), [37, 217, 91]);
  assert.deepEqual(pixel(gray, { warmth: 0.5 }), [148, 128, 113]);
  assert.deepEqual(pixel(gray, { tint: 1 }), [143, 98, 143]);
  assert.deepEqual(pixel(red, { hueShift: 90 }), [0, 91, 0]);
  assert.deepEqual(pixel(red, { saturation: 0 }), [54, 54, 54]);
  assert.deepEqual(pixel(gray, { brightness: 1.5 }), [192, 192, 192]);
});
test('tonal weights overlap at mid-gray and act on the unclipped biased color', () => {
  for (const [v, hi, lo] of [
    [64, 68, 98],
    [128, 143, 143],
    [192, 226, 196],
  ]) {
    assert.deepEqual(pixel([v, v, v], { highlights: 1 }), [hi, hi, hi]);
    assert.deepEqual(pixel([v, v, v], { shadows: 1 }), [lo, lo, lo]);
  }
  const mixed = {
    brightness: 0.75,
    contrast: 1.7,
    saturation: 1.4,
    hueShift: -77,
    warmth: -0.4,
    tint: 0.85,
    shadows: 0.65,
    highlights: -0.75,
  };
  assert.deepEqual(pixel([255, 0, 0], mixed), [168, 0, 255]);
  assert.deepEqual(pixel([128, 128, 128], { ...mixed, showScope: false }), [91, 69, 119]);
});
test('grade takes one selected image directly or via router and retains scope, settings and result wire on reload', () => {
  const pos = { x: 0, y: 0 },
    grade = createLibraryNode('color-grade', pos),
    source = createLibraryNode('image', pos),
    router = createLibraryNode('router', pos),
    batch = createLibraryNode('batch', pos),
    out = createLibraryNode('image', pos);
  grade.data.settings = { warmth: -0.2, hueShift: 13 };
  grade.data.scope = { ...defaultScope, mode: 'all', x: 0.3, opacity: 55 };
  out.data.imageSource = 'imported';
  const nodes = [source, router, grade, batch, out];
  const input = {
    id: 'in',
    source: source.id,
    target: grade.id,
    sourceHandle: 'result',
    targetHandle: 'image-0',
  };
  assert.ok(canConnect(input, nodes, []));
  assert.ok(!canConnect({ ...input, targetHandle: 'image-1' }, nodes, []));
  assert.ok(!canConnect({ ...input, source: batch.id, sourceHandle: 'batch' }, nodes, []));
  const first = { ...input, target: router.id, targetHandle: 'in' },
    last = { ...input, id: 'routed', source: router.id, sourceHandle: 'out' };
  assert.ok(canConnect(last, nodes, [first]));
  assert.equal(routedEdges([first, last]).find((e) => e.target === grade.id)?.source, source.id);
  const result = { id: 'out', source: grade.id, target: out.id, ...resultHandles, reconnectable: false };
  assert.equal(isImageWire(result), false);
  const edges = [input, result];
  assert.equal(hasLegacyImageGraph(nodes, edges), false);
  for (const saved of [
    edges,
    [...edges, { ...result, id: 'legacy', target: 'missing', targetHandle: 'legacy' }],
  ]) {
    const graph = migrateLegacyImageGraph(nodes, saved);
    assert.deepEqual(graph.nodes.find((n) => n.id === grade.id)?.data, grade.data);
    assert.equal(
      connectedResult(grade.id, graph.edges, (id) => graph.nodes.find((n) => n.id === id))?.target,
      out.id
    );
  }
  grade.data.locked = true;
  assert.ok(!canConnect(input, nodes, []));
});

test('scope layout uses the same band sizes and gaps for single and stacked plots', () => {
  const layout = {
    sizes: { histogram: [76, 42], waveform: [76, 48], vectorscope: [56, 56] },
    gap: 2,
  } as const;
  assert.deepEqual(scopeDimensions('vectorscope', layout), {
    visible: ['vectorscope'],
    width: 56,
    height: 56,
  });
  assert.deepEqual(scopeDimensions('all', layout), {
    visible: ['histogram', 'waveform', 'vectorscope'],
    width: 76,
    height: 150,
  });
  const custom = { ...layout, gap: 5, sizes: { ...layout.sizes, vectorscope: [88, 88] as const } };
  assert.equal(scopeDimensions('all', custom).width, 88);
  assert.equal(scopeDimensions('all', custom).height, 188);
  assert.equal(scopeDimensions('histogram', custom).height, 42);
});
