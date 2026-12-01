import assert from 'node:assert/strict';
import test from 'node:test';
import {
  areAllNodesOutsideViewport,
  computeFitViewport,
  computeResetViewport,
  sampleCameraFlight,
  type ViewportRectNode,
} from './viewportRecoveryGeometry.ts';

const canvas = { width: 1200, height: 800 };

test('returns false when canvas has no nodes or only hidden nodes', () => {
  assert.equal(areAllNodesOutsideViewport([], { x: 0, y: 0, zoom: 1 }, canvas), false);
  assert.equal(
    areAllNodesOutsideViewport(
      [{ x: 2000, y: 2000, width: 200, height: 150, hidden: true }],
      { x: 0, y: 0, zoom: 1 },
      canvas,
    ),
    false,
  );
});

test('returns false when canvas size or zoom is not initialized', () => {
  const nodes: ViewportRectNode[] = [{ x: 2000, y: 2000, width: 200, height: 150 }];
  assert.equal(areAllNodesOutsideViewport(nodes, { x: 0, y: 0, zoom: 1 }, { width: 0, height: 800 }), false);
  assert.equal(areAllNodesOutsideViewport(nodes, { x: 0, y: 0, zoom: 0 }, canvas), false);
});

test('returns true only when every visible node is completely outside the viewport', () => {
  const nodes: ViewportRectNode[] = [
    { x: 100, y: 100, width: 240, height: 180 },
    { x: 420, y: 120, width: 240, height: 180 },
  ];

  // Both nodes inside
  assert.equal(areAllNodesOutsideViewport(nodes, { x: 0, y: 0, zoom: 1 }, canvas), false);

  // Only one edge of the second node intersects the left edge of the viewport
  assert.equal(areAllNodesOutsideViewport(nodes, { x: -659, y: 0, zoom: 1 }, canvas), false);

  // Strictly past the right edge of the second node (420 + 240 = 660)
  assert.equal(areAllNodesOutsideViewport(nodes, { x: -660, y: 0, zoom: 1 }, canvas), true);

  // Strictly above the viewport
  assert.equal(areAllNodesOutsideViewport(nodes, { x: 0, y: -301, zoom: 1 }, canvas), true);
});

test('accounts for canvas zoom when converting screen viewport to flow coordinates', () => {
  const nodes: ViewportRectNode[] = [{ x: 100, y: 100, width: 200, height: 150 }];

  // At 200% zoom, flow viewport x spans [500, 1100] -> node [100, 300] is outside
  assert.equal(areAllNodesOutsideViewport(nodes, { x: -1000, y: 0, zoom: 2 }, canvas), true);

  // At 50% zoom, flow viewport x spans [200, 2600] -> node [100, 300] intersects [200, 300]
  assert.equal(areAllNodesOutsideViewport(nodes, { x: -100, y: 0, zoom: 0.5 }, canvas), false);
});

test('computeResetViewport centers visible nodes at 100% zoom', () => {
  const nodes: ViewportRectNode[] = [
    { x: 1000, y: 500, width: 200, height: 100 },
    { x: 1400, y: 700, width: 200, height: 100 },
  ];
  // Bounding box: x [1000, 1600] (center 1300), y [500, 800] (center 650)
  const reset = computeResetViewport(nodes, canvas);
  assert.deepEqual(reset, { x: -700, y: -250, zoom: 1 });
  assert.equal(areAllNodesOutsideViewport(nodes, reset, canvas), false);
});

test('computeResetViewport falls back to origin when no visible nodes exist', () => {
  assert.deepEqual(computeResetViewport([], canvas), { x: 0, y: 0, zoom: 1 });
});

test('computeFitViewport frames visible nodes within zoom limits', () => {
  const nodes: ViewportRectNode[] = [
    { x: 0, y: 0, width: 1000, height: 600 },
    { x: 1200, y: 0, width: 1000, height: 600 },
  ];
  const fit = computeFitViewport(nodes, canvas, 0.01, 2, 0.2);
  assert.ok(fit.zoom > 0.01 && fit.zoom < 1);
  assert.equal(areAllNodesOutsideViewport(nodes, fit, canvas), false);
});

test('sampleCameraFlight lifts zoom out mid-flight and lands cleanly on endpoints', () => {
  const from = { x: -2400, y: -900, zoom: 1 };
  const to = { x: 200, y: 150, zoom: 1 };

  assert.deepEqual(sampleCameraFlight(from, to, canvas, 0, 0, 0.01, 2), from);
  assert.deepEqual(sampleCameraFlight(from, to, canvas, 1, 1, 0.01, 2), to);

  const apex = sampleCameraFlight(from, to, canvas, 0.38, 0.65, 0.01, 2);
  assert.ok(apex.zoom < 0.78 && apex.zoom >= 0.55, `expected noticeable zoom-out lift, got ${apex.zoom}`);

  const late = sampleCameraFlight(from, to, canvas, 0.85, 0.96, 0.01, 2);
  assert.ok(late.zoom > apex.zoom && late.zoom < to.zoom);
});
