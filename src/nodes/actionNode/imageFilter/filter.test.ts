import assert from 'node:assert/strict';
import test from 'node:test';
import { createLibraryNode } from '../../../components/libraryCatalog.ts';
import { migrateLegacyImageGraph } from '../../../persistence/legacyImageMigration.ts';
import { canConnect } from '../../connectionRules.ts';
import { connectedResult, resultHandles } from '../shared/result.ts';
import { filterPixels } from './pixels.ts';
import {
  filterControls,
  filterRenderKey,
  filterSettings,
  visibleFilterKeys,
  type Filter,
  type FilterSettings,
} from './settings.ts';

test('image filter exposes only the selected preset controls in menu order', () => {
  const filters = Object.keys(filterControls.filter.options) as Filter[];
  assert.deepEqual(
    filters,
    'grayscale sepia invert bw posterize solarize duotone clarendon moon nashville noir fade vignette colorpop crossprocess halftone'.split(
      ' '
    )
  );
  assert.deepEqual(
    filters.map(visibleFilterKeys),
    [
      [],
      ['sepiaWarmth'],
      [],
      ['bwThreshold'],
      ['posterizeBits'],
      ['solarizeThreshold'],
      ['shadowColor', 'highlightColor'],
      [],
      [],
      [],
      ['grain'],
      [],
      ['vignetteStrength', 'vignetteSoftness'],
      ['targetColor', 'colorpopTolerance'],
      [],
      ['dotSize', 'dotAngle', 'dotColor', 'dotBg'],
    ].map((extra) => ['filter', 'intensity', ...extra])
  );
  assert.deepEqual(filterSettings(), {
    filter: 'grayscale',
    intensity: 1,
    sepiaWarmth: 1,
    bwThreshold: 128,
    posterizeBits: 3,
    solarizeThreshold: 128,
    shadowColor: '#1a1033',
    highlightColor: '#ffd9a6',
    grain: 8,
    vignetteStrength: 0.7,
    vignetteSoftness: 0.6,
    targetColor: '#d33b3b',
    colorpopTolerance: 80,
    dotSize: 10,
    dotAngle: 45,
    dotColor: '#000000',
    dotBg: '#ffffff',
  });
  const safe = filterSettings({
    filter: 'constructor' as Filter,
    intensity: 0.47,
    grain: NaN,
    dotAngle: 99,
    dotColor: 'invalid',
  });
  assert.deepEqual(safe, { ...filterSettings(), intensity: 0.45, dotAngle: 90 });
});

test('pending filter sends depend on normalized visible settings only', () => {
  const key = (patch: Partial<FilterSettings>) =>
    filterRenderKey(filterSettings({ filter: 'bw', bwThreshold: 81, ...patch }));
  assert.equal(key({}), key({ bwThreshold: 81.1, solarizeThreshold: 184 }));
  assert.notEqual(key({}), key({ bwThreshold: 82 }));
  assert.notEqual(key({}), key({ intensity: 0.45 }));
  assert.notEqual(key({}), key({ filter: 'solarize', solarizeThreshold: 81 }));
});

function pixel(settings: Partial<FilterSettings>, rgb: number[]) {
  const data = new Uint8ClampedArray([...rgb, 113]);
  filterPixels(data, 1, filterSettings(settings));
  assert.equal(data[3], 113);
  return Array.from(data.slice(0, 3));
}

test('threshold equality, high bits, soft color selection and blend before clipping', () => {
  assert.deepEqual(pixel({ filter: 'bw', bwThreshold: 81 }, [81, 81, 81]), [0, 0, 0]);
  assert.deepEqual(pixel({ filter: 'bw', bwThreshold: 81, intensity: 0.5 }, [81, 81, 81]), [41, 41, 41]);
  assert.deepEqual(pixel({ filter: 'bw', bwThreshold: 81 }, [82, 82, 82]), [255, 255, 255]);
  assert.deepEqual(pixel({ filter: 'solarize' }, [127, 128, 255]), [127, 127, 0]);
  assert.deepEqual(pixel({ filter: 'posterize' }, [255, 127, 31]), [224, 96, 0]);
  assert.deepEqual(pixel({ filter: 'posterize', posterizeBits: 1 }, [255, 127, 128]), [128, 0, 128]);
  assert.deepEqual(pixel({ filter: 'colorpop', targetColor: '#502828' }, [120, 40, 40]), [92, 52, 52]);
  assert.deepEqual(pixel({ filter: 'nashville', intensity: 0.5 }, [250, 0, 0]), [255, 20, 23]);
  assert.deepEqual(pixel({ filter: 'duotone' }, [0, 0, 0]), [26, 16, 51]);
});

test('filter graph restores distinct thresholds, a single input and connected output history', () => {
  const pos = { x: 0, y: 0 };
  const node = createLibraryNode('image-filter', pos),
    source = createLibraryNode('image', pos),
    result = createLibraryNode('image', pos);
  result.data.imageSource = 'imported';
  node.data.settings = { filter: 'bw', bwThreshold: 81, solarizeThreshold: 184, intensity: 0.45 };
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
