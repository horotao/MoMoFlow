import assert from 'node:assert/strict';
import test from 'node:test';
import { createLibraryNode } from '../../../components/libraryCatalog.ts';
import { hasLegacyImageGraph, migrateLegacyImageGraph } from '../../../persistence/legacyImageMigration.ts';
import { canConnect } from '../../connectionRules.ts';
import { connectedResult, resultHandles } from '../shared/result.ts';
import { snap } from '../shared/range.ts';
import { tintControls, tintDefaults, tintKeys, type Tint } from './settings.ts';
import { tintPixels } from './tint.ts';

test('tint exposes FLORA defaults, ordered controls and 21 intensity stops', () => {
  assert.deepEqual(tintKeys, ['color', 'intensity', 'blendMode']);
  assert.deepEqual(tintDefaults, { color: '#ff6600', intensity: 0.35, blendMode: 'multiply' });
  const range = tintControls.intensity;
  assert.deepEqual([range.min, range.max, range.step], [0, 1, 0.05]);
  assert.equal(snap(0.32, range), 0.3);
  assert.deepEqual(Object.keys(tintControls.blendMode.options), [
    'multiply',
    'screen',
    'overlay',
    'soft_light',
    'color',
  ]);
});

function pixels(input: number[], settings: Partial<Tint>) {
  const bytes = new Uint8ClampedArray(input);
  tintPixels(bytes, { ...tintDefaults, ...settings });
  return [...bytes];
}

// Measured on FLORA's browser action. Half-byte ties depend on the order of operations.
test('all five modes match the orange reference at the saved, default and full intensities', () => {
  const samples: Record<Tint['blendMode'], number[][]> = {
    multiply: [
      [128, 105, 90],
      [128, 101, 83],
      [128, 51, 0],
    ],
    screen: [
      [166, 143, 128],
      [172, 146, 128],
      [255, 179, 128],
    ],
    overlay: [
      [166, 120, 90],
      [172, 119, 84],
      [255, 103, 1],
    ],
    soft_light: [
      [147, 124, 109],
      [150, 124, 106],
      [192, 115, 64],
    ],
    color: [
      [166, 121, 90],
      [172, 119, 84],
      [255, 103, 2],
    ],
  };
  for (const blendMode of Object.keys(samples) as Tint['blendMode'][]) {
    for (const [index, intensity] of [0.3, 0.35, 1].entries()) {
      assert.deepEqual(pixels([128, 128, 128, 97], { blendMode, intensity }), [
        ...samples[blendMode][index],
        97,
      ]);
    }
  }
});

test('Color compresses shadows and highlights toward source luminance and leaves alpha untouched', () => {
  const input = [5, 12, 34, 97, 244, 210, 251, 0, 56, 168, 220, 113];
  const settings: Tint = { color: '#12afef', blendMode: 'color', intensity: 1 };
  assert.deepEqual(pixels(input, settings), [0, 15, 21, 97, 172, 231, 255, 0, 20, 177, 241, 113]);
  assert.deepEqual(pixels(input, { ...settings, intensity: 2 }), pixels(input, settings));
  assert.deepEqual(pixels(input, { ...settings, intensity: -1 }), input);
  assert.deepEqual(pixels(input, { intensity: 0 }), input);
  assert.deepEqual(pixels(input, { color: '#f60', intensity: NaN }), pixels(input, {}));
  assert.deepEqual(
    pixels(input, { color: '#12afef', blendMode: 'soft_light', intensity: 1 }),
    [1, 16, 60, 97, 235, 224, 254, 0, 18, 189, 246, 113]
  );
});

test('tint takes one image and preserves its settings and result wire through graph migration', () => {
  const pos = { x: 0, y: 0 };
  const tint = createLibraryNode('color-tint', pos);
  const source = createLibraryNode('image', pos);
  const result = createLibraryNode('image', pos);
  result.data.imageSource = 'imported';
  tint.data.settings = { color: '#123abc', intensity: 0.7, blendMode: 'overlay' };
  const nodes = [source, tint, result];
  const input = {
    id: 'in',
    source: source.id,
    target: tint.id,
    sourceHandle: 'result',
    targetHandle: 'image-0',
  };
  const output = { id: 'out', source: tint.id, target: result.id, ...resultHandles, reconnectable: false };
  assert.ok(canConnect(input, nodes, []));
  assert.ok(!canConnect({ ...input, targetHandle: 'image-1' }, nodes, []));
  assert.equal(hasLegacyImageGraph(nodes, [input, output]), false);
  const graph = migrateLegacyImageGraph(nodes, [
    input,
    output,
    { ...output, id: 'old', target: 'missing', targetHandle: 'legacy' },
  ]);
  assert.deepEqual(graph.nodes.find((n) => n.id === tint.id)?.data, tint.data);
  assert.ok(graph.edges.some((e) => e.id === input.id));
  assert.equal(
    connectedResult(tint.id, graph.edges, (id) => graph.nodes.find((n) => n.id === id))?.target,
    result.id
  );
  tint.data.locked = true;
  assert.ok(!canConnect(input, nodes, []));
});
