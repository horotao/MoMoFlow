import assert from 'node:assert/strict';
import test from 'node:test';
import {
  areAllNodesOutsideViewport,
  computeFitViewport,
  computeFitViewportDetailed,
  computeResetViewport,
  createCameraFlightSampler,
  easeCubicInOut,
  RESET_VIEW_ZOOM,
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

  assert.equal(areAllNodesOutsideViewport(nodes, { x: 0, y: 0, zoom: 1 }, canvas), false);
  assert.equal(areAllNodesOutsideViewport(nodes, { x: -659, y: 0, zoom: 1 }, canvas), false);
  assert.equal(areAllNodesOutsideViewport(nodes, { x: -660, y: 0, zoom: 1 }, canvas), true);
  assert.equal(areAllNodesOutsideViewport(nodes, { x: 0, y: -301, zoom: 1 }, canvas), true);
});

test('accounts for canvas zoom when converting screen viewport to flow coordinates', () => {
  const nodes: ViewportRectNode[] = [{ x: 100, y: 100, width: 200, height: 150 }];

  assert.equal(areAllNodesOutsideViewport(nodes, { x: -1000, y: 0, zoom: 2 }, canvas), true);
  assert.equal(areAllNodesOutsideViewport(nodes, { x: -100, y: 0, zoom: 0.5 }, canvas), false);
});

test('easeCubicInOut matches standard cubic in-out endpoints and midpoint', () => {
  assert.equal(easeCubicInOut(0), 0);
  assert.equal(easeCubicInOut(0.5), 0.5);
  assert.equal(easeCubicInOut(1), 1);
  assert.ok(easeCubicInOut(0.25) < 0.25);
  assert.ok(easeCubicInOut(0.75) > 0.75);
});

test('computeResetViewport always centers canvas origin (0, 0) at 10% zoom', () => {
  const reset = computeResetViewport(canvas);
  assert.deepEqual(reset, { x: 600, y: 400, zoom: RESET_VIEW_ZOOM });
  assert.equal(reset.zoom, 0.1);
});

test('computeFitViewport frames normal layouts with padding 0.1', () => {
  const nodes: ViewportRectNode[] = [
    { x: 0, y: 0, width: 1000, height: 600 },
    { x: 1200, y: 0, width: 1000, height: 600 },
  ];
  const fit = computeFitViewport(nodes, canvas, 0.01, 2);
  assert.ok(fit.zoom > 0.4 && fit.zoom < 0.6);
  assert.equal(areAllNodesOutsideViewport(nodes, fit, canvas), false);
});

test('computeFitViewportDetailed targets densest cluster at 10% when content is highly dispersed', () => {
  const clusterA: ViewportRectNode[] = [
    { x: 0, y: 0, width: 240, height: 180 },
    { x: 320, y: 40, width: 240, height: 180 },
    { x: 640, y: 0, width: 240, height: 180 },
    { x: 160, y: 260, width: 240, height: 180 },
    { x: 480, y: 260, width: 240, height: 180 },
  ];
  const outliers: ViewportRectNode[] = [
    { x: 32000, y: 18000, width: 240, height: 180 },
    { x: -26000, y: 16000, width: 240, height: 180 },
  ];
  const result = computeFitViewportDetailed([...clusterA, ...outliers], canvas, 0.01, 2);

  assert.equal(result.mode, 'densest-cluster');
  assert.equal(result.viewport.zoom, 0.1);
  assert.equal(result.selectedClusterSize, 5);
  assert.equal(areAllNodesOutsideViewport(clusterA, result.viewport, canvas), false);

  const centerX = (canvas.width / 2 - result.viewport.x) / result.viewport.zoom;
  const centerY = (canvas.height / 2 - result.viewport.y) / result.viewport.zoom;
  assert.ok(Math.abs(centerX - 440) < 10);
  assert.ok(Math.abs(centerY - 220) < 10);
});

test('computeFitViewportDetailed allows below-10% full overview when large content is cohesive', () => {
  const grid: ViewportRectNode[] = [];
  for (let row = 0; row < 4; row += 1) {
    for (let col = 0; col < 5; col += 1) {
      grid.push({ x: col * 3600, y: row * 2800, width: 240, height: 180 });
    }
  }
  const result = computeFitViewportDetailed(grid, canvas, 0.01, 2);

  assert.equal(result.mode, 'fit-all-below-threshold');
  assert.ok(result.viewport.zoom < 0.1 && result.viewport.zoom >= 0.01);
  assert.equal(result.clusterCount, 1);
  assert.equal(areAllNodesOutsideViewport(grid, result.viewport, canvas), false);
});

test('camera flight zooms out then in for long-distance travel even when start and end zoom match', () => {
  const from = { x: -12000, y: -6000, zoom: 1 };
  const to = { x: 600, y: 400, zoom: 1 };
  const sample = createCameraFlightSampler(from, to, canvas);

  assert.deepEqual(sample(0), from);
  assert.deepEqual(sample(1), to);

  const mid = sample(0.5);
  assert.ok(mid.zoom < 0.2, `expected strong mid-flight zoom-out, got ${mid.zoom}`);

  const quarter = sample(0.25);
  const threeQuarter = sample(0.75);
  assert.ok(quarter.zoom < from.zoom && quarter.zoom > mid.zoom);
  assert.ok(threeQuarter.zoom > mid.zoom && threeQuarter.zoom < to.zoom);
});

test('camera flight interpolates smoothly from zoomed-in offscreen to 10% reset view', () => {
  const from = { x: -24000, y: -12000, zoom: 1 };
  const to = computeResetViewport(canvas);
  const sample = createCameraFlightSampler(from, to, canvas);

  assert.deepEqual(sample(0), from);
  assert.deepEqual(sample(1), to);
  assert.ok(sample(0.5).zoom < to.zoom);
});
