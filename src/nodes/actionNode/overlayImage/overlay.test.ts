import assert from 'node:assert/strict';
import test from 'node:test';
import { createLibraryNode } from '../../../components/libraryCatalog.ts';
import { migrateLegacyImageGraph } from '../../../persistence/legacyImageMigration.ts';
import { canConnect, withoutReplacedInput } from '../../connectionRules.ts';
import { connectionChoices } from '../../connectionRecommendations.ts';
import { selectionConnectionChoices } from '../../selectionConnections.ts';
import { overlayControls, overlayDefaults, overlaySettings } from './settings.ts';
import { transformOverlay } from './transform.ts';

const origin = { x: 0, y: 0 };
const start = { ...overlayDefaults, center: { x: 0.5, y: 0.5 } };

test('overlay accepts exactly two ordered image slots and preserves them through graph recovery', () => {
  const node = createLibraryNode('overlay-image', origin);
  const images = Array.from({ length: 3 }, () => createLibraryNode('image', origin));
  const nodes = [...images, node];
  const edges = images.map(({ id }, i) => ({
    id, source: id, sourceHandle: 'result', target: node.id, targetHandle: 'image-' + i,
  }));
  assert.ok(canConnect(edges[0], nodes, []));
  assert.ok(canConnect(edges[1], nodes, edges.slice(0, 1)));
  assert.ok(!canConnect(edges[2], nodes, []));
  const text = createLibraryNode('text', origin);
  assert.ok(!canConnect({ ...edges[1], source: text.id, sourceHandle: 'text' }, [...nodes, text], []));
  assert.deepEqual(withoutReplacedInput(edges[0], edges.slice(0, 2)), [edges[1]]);
  assert.deepEqual(migrateLegacyImageGraph(nodes, edges.slice(0, 2)).edges, edges.slice(0, 2));
  const reverse = connectionChoices({ nodeId: node.id, direction: 'target', handleId: 'image-1',
    screen: origin, position: origin }, nodes);
  assert.deepEqual(reverse.map(c => c.itemId), ['image', 'router']);
  const choice = (count: number) => selectionConnectionChoices(nodes, images.slice(0, count).map(n => n.id))
    .find(c => c.itemId === 'overlay-image');
  assert.deepEqual(choice(2)?.links.map(link => link.targetHandle), ['image-0', 'image-1']);
  assert.equal(choice(3), undefined);
});

test('overlay defaults, blend order and bounds match the action controls', () => {
  assert.deepEqual(overlaySettings({}), { center: { x: 0.85, y: 0.85 }, size: { x: 0.25, y: 0.25 },
    rotation: 0, opacity: 1, blend: 'normal' });
  assert.deepEqual(Object.keys(overlayControls.blend.options), ['normal', 'multiply', 'screen', 'overlay', 'soft-light']);
  assert.deepEqual(Object.values(overlayControls.blend.options), ['正常', '正片叠底', '滤色', '叠加', '柔光']);
  assert.deepEqual(overlaySettings({ size: { x: 0, y: 2 }, rotation: 210, opacity: -1 }),
    { ...overlayDefaults, size: { x: 0.01, y: 1 }, rotation: 180, opacity: 0 });
});

test('moving is relative to the grab point and keeps sub-step precision on a rectangular base', () => {
  const next = transformOverlay(start, 'move', { x: 510, y: 230 }, { x: 633, y: -90 }, 1000, 500);
  assert.deepEqual(next, { ...start, center: { x: 0.623, y: 0 } });
});

test('corners preserve aspect and the opposite anchor, including after rotation', () => {
  const next = transformOverlay(start, 'se', origin, { x: 200, y: 100 }, 800, 400);
  assert.deepEqual(next.size, { x: 0.5, y: 0.5 });
  assert.deepEqual(next.center, { x: 0.625, y: 0.625 });
  const rotated = transformOverlay({ ...start, rotation: 90 }, 'e', origin, { x: 0, y: 80 }, 800, 400);
  assert.equal(rotated.size.x, 0.35);
  assert.equal(rotated.size.y, start.size.y);
  assert.ok(Math.abs(rotated.center.y - 0.6) < 1e-10);
  assert.equal(rotated.center.x, 0.5);
});

test('rotation wraps at 180 degrees and preserves center and size', () => {
  const next = transformOverlay({ ...start, rotation: 150 }, 'rotate', { x: 400, y: 100 }, { x: 500, y: 200 }, 800, 400);
  assert.deepEqual(next, { ...start, rotation: -120 });
});
