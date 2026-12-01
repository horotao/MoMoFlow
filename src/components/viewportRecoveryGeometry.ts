export interface ViewportRectNode {
  x: number;
  y: number;
  width: number;
  height: number;
  hidden?: boolean;
}

export interface CanvasViewportState {
  x: number;
  y: number;
  zoom: number;
}

export interface CanvasSize {
  width: number;
  height: number;
}

/**
 * Returns true when the canvas has at least one visible node and every visible
 * node lies completely outside the current viewport bounds.
 */
export function areAllNodesOutsideViewport(
  nodes: readonly ViewportRectNode[],
  viewport: CanvasViewportState,
  canvasSize: CanvasSize,
): boolean {
  if (canvasSize.width <= 0 || canvasSize.height <= 0 || viewport.zoom <= 0) {
    return false;
  }

  const viewLeft = -viewport.x / viewport.zoom;
  const viewTop = -viewport.y / viewport.zoom;
  const viewRight = (canvasSize.width - viewport.x) / viewport.zoom;
  const viewBottom = (canvasSize.height - viewport.y) / viewport.zoom;

  let visibleCount = 0;

  for (const node of nodes) {
    if (node.hidden) continue;
    visibleCount += 1;

    const left = node.x;
    const top = node.y;
    const right = left + Math.max(0, node.width);
    const bottom = top + Math.max(0, node.height);

    if (right > viewLeft && left < viewRight && bottom > viewTop && top < viewBottom) {
      return false;
    }
  }

  return visibleCount > 0;
}

/**
 * Computes a 100% (zoom = 1) viewport centered on the visible nodes' bounding box
 * so "Reset view" always restores default scale while bringing content into view.
 */
export function computeResetViewport(
  nodes: readonly ViewportRectNode[],
  canvasSize: CanvasSize,
): CanvasViewportState {
  const bounds = computeVisibleBounds(nodes);
  if (!bounds || canvasSize.width <= 0 || canvasSize.height <= 0) {
    return { x: 0, y: 0, zoom: 1 };
  }

  const centerX = bounds.x + bounds.width / 2;
  const centerY = bounds.y + bounds.height / 2;

  return {
    x: Math.round(canvasSize.width / 2 - centerX),
    y: Math.round(canvasSize.height / 2 - centerY),
    zoom: 1,
  };
}

/**
 * Computes the bounding box covering all visible nodes, or null if none exist.
 */
export function computeVisibleBounds(
  nodes: readonly ViewportRectNode[],
): { x: number; y: number; width: number; height: number } | null {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  for (const node of nodes) {
    if (node.hidden) continue;
    const width = Math.max(0, node.width);
    const height = Math.max(0, node.height);
    if (node.x < minX) minX = node.x;
    if (node.y < minY) minY = node.y;
    if (node.x + width > maxX) maxX = node.x + width;
    if (node.y + height > maxY) maxY = node.y + height;
  }

  if (!Number.isFinite(minX)) return null;
  return { x: minX, y: minY, width: maxX - minX, height: maxY - minY };
}

/**
 * Computes a fit-all viewport matching React Flow's padded bounds framing.
 */
export function computeFitViewport(
  nodes: readonly ViewportRectNode[],
  canvasSize: CanvasSize,
  minZoom: number,
  maxZoom: number,
  padding = 0.2,
): CanvasViewportState {
  const bounds = computeVisibleBounds(nodes);
  if (!bounds || canvasSize.width <= 0 || canvasSize.height <= 0) {
    return { x: 0, y: 0, zoom: 1 };
  }

  const xZoom = canvasSize.width / (Math.max(1, bounds.width) * (1 + padding * 2));
  const yZoom = canvasSize.height / (Math.max(1, bounds.height) * (1 + padding * 2));
  const zoom = Math.min(maxZoom, Math.max(minZoom, Math.min(xZoom, yZoom)));

  const centerX = bounds.x + bounds.width / 2;
  const centerY = bounds.y + bounds.height / 2;

  return {
    x: canvasSize.width / 2 - centerX * zoom,
    y: canvasSize.height / 2 - centerY * zoom,
    zoom,
  };
}

/**
 * Samples a camera flight frame from `from` to `to` with a subtle zoom-out lift
 * followed by a smooth push-in landing in world-focal-point & log-zoom space.
 */
export function sampleCameraFlight(
  from: CanvasViewportState,
  to: CanvasViewportState,
  canvasSize: CanvasSize,
  t: number,
  easedProgress: number,
  minZoom: number,
  maxZoom: number,
): CanvasViewportState {
  if (t <= 0) return { ...from };
  if (t >= 1) return { ...to };

  const cx = canvasSize.width / 2;
  const cy = canvasSize.height / 2;

  const fromFx = (cx - from.x) / from.zoom;
  const fromFy = (cy - from.y) / from.zoom;
  const toFx = (cx - to.x) / to.zoom;
  const toFy = (cy - to.y) / to.zoom;

  const fx = fromFx + (toFx - fromFx) * easedProgress;
  const fy = fromFy + (toFy - fromFy) * easedProgress;

  const baseLogZoom =
    Math.log(from.zoom) + (Math.log(to.zoom) - Math.log(from.zoom)) * easedProgress;

  // Distance in screen spans determines how deep the zoom-out arc lifts.
  const travelScreens =
    (Math.hypot(toFx - fromFx, toFy - fromFy) * Math.min(from.zoom, to.zoom)) /
    Math.max(1, Math.max(canvasSize.width, canvasSize.height));

  const pullbackRatio = Math.min(0.42, Math.max(0.24, 0.2 + travelScreens * 0.08));
  // Skewed bell curve peaks around t ≈ 0.38 so lift happens early and push-in lands gently.
  const arc = Math.sin(Math.PI * Math.pow(t, 0.72));
  const rawZoom = Math.exp(baseLogZoom) * (1 - pullbackRatio * arc);
  const zoom = Math.min(maxZoom, Math.max(minZoom, rawZoom));

  return {
    x: cx - fx * zoom,
    y: cy - fy * zoom,
    zoom,
  };
}
