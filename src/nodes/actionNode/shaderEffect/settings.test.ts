import assert from 'node:assert/strict';
import test from 'node:test';
import { createLibraryNode } from '../../../components/libraryCatalog.ts';
import { migrateLegacyImageGraph } from '../../../persistence/legacyImageMigration.ts';
import { canConnect } from '../../connectionRules.ts';
import { connectedResult, resultHandles } from '../shared/result.ts';
import { snap } from '../shared/range.ts';
import { shaderControls, shaderKeys, shaderSettings, visibleShaderKeys, type Effect } from './settings.ts';

test('shader menu order, conditional controls and slider stops cover all eight modes', () => {
  const effects = Object.keys(shaderControls.effect.options) as Effect[];
  assert.deepEqual(effects, [
    'chromatic',
    'glitch',
    'edges',
    'crt',
    'ripple',
    'kaleidoscope',
    'bloom',
    'pixelate',
  ]);
  assert.equal(shaderSettings().effect, 'chromatic');
  assert.deepEqual(
    effects.map(visibleShaderKeys),
    [
      ['shift'],
      ['glitchAmount'],
      ['edgeThickness'],
      ['scanlineStrength'],
      ['rippleFreq', 'rippleAmp'],
      ['segments'],
      ['bloomThreshold', 'bloomStrength'],
      ['blockSize'],
    ].map((keys) => ['effect', 'intensity', ...keys])
  );
  assert.deepEqual(
    shaderKeys.flatMap((key) => {
      const c = shaderControls[key];
      return c.kind === 'range' ? [[key, c.initial, c.min, c.max, c.step]] : [];
    }),
    [
      ['intensity', 1, 0, 1, 0.05],
      ['shift', 6, 0, 40, 0.5],
      ['glitchAmount', 0.5, 0, 1, 0.05],
      ['edgeThickness', 1, 0.5, 3, 0.1],
      ['scanlineStrength', 1, 0, 1, 0.05],
      ['rippleFreq', 12, 1, 60, 1],
      ['rippleAmp', 0.02, 0, 0.1, 0.005],
      ['segments', 6, 2, 24, 1],
      ['bloomThreshold', 0.7, 0, 1, 0.05],
      ['bloomStrength', 0.6, 0, 2, 0.05],
      ['blockSize', 12, 1, 128, 1],
    ]
  );
  assert.equal(snap(0.026, shaderControls.rippleAmp), 0.025);
  assert.equal(shaderSettings({ segments: 99 }).segments, 24);
  assert.equal(shaderSettings({ shift: NaN }).shift, 6);
});

test('pixelate keeps the original grid for older nodes and accepts whole pixel sizes', () => {
  assert.equal(shaderSettings({ effect: 'pixelate' }).blockSize, 12);
  assert.equal(shaderSettings({ blockSize: 0 }).blockSize, 1);
  assert.equal(shaderSettings({ blockSize: 200 }).blockSize, 128);
  assert.equal(snap(23.7, shaderControls.blockSize), 24);
});

test('shader preserves hidden values, a single image input and the result history connection on restore', () => {
  const pos = { x: 0, y: 0 };
  const node = createLibraryNode('shader-effect', pos);
  const source = createLibraryNode('image', pos);
  const result = createLibraryNode('image', pos);
  result.data.imageSource = 'imported';
  node.data.settings = { effect: 'glitch', intensity: 0.45, bloomThreshold: 0.8 };
  const nodes = [source, node, result];
  const input = {
    id: 'in',
    source: source.id,
    target: node.id,
    sourceHandle: 'result',
    targetHandle: 'image-0',
  };
  assert.ok(canConnect(input, nodes, []));
  assert.ok(!canConnect({ ...input, targetHandle: 'image-1' }, nodes, []));
  const graph = migrateLegacyImageGraph(nodes, [
    input,
    { id: 'out', source: node.id, target: result.id, ...resultHandles, reconnectable: false },
  ]);
  assert.deepEqual(graph.nodes.find((n) => n.id === node.id)?.data, node.data);
  assert.equal(
    connectedResult(node.id, graph.edges, (id) => graph.nodes.find((n) => n.id === id))?.target,
    result.id
  );
});
