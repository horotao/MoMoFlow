import { interpolateZoom } from 'd3-interpolate';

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

export interface Bounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface FitViewportResult {
  viewport: CanvasViewportState;
  mode: 'fit-all' | 'fit-all-below-threshold' | 'densest-cluster' | 'empty';
  fullZoom: number;
  clusterCount: number;
  selectedClusterSize: number;
}

export const RECOVERY_FLIGHT_DURATION_MS = 1000;
export const RECOVERY_BANNER_EXIT_DURATION_MS = 350;
export const RESET_VIEW_ZOOM = 0.1;
export const FIT_VIEW_PADDING = 0.1;
export const DENSE_CLUSTER_ZOOM_THRESHOLD = 0.105;

/**
 * Exact d3-ease cubicInOut curve.
 */
export function easeCubicInOut(t: number): number {
  const clamped = Math.max(0, Math.min(1, t));
  const u = clamped * 2;
  return (u <= 1 ? u * u * u : (u - 2) * (u - 2) * (u - 2) + 2) / 2;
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
 * Computes the bounding box covering all visible nodes, or null if none exist.
 */
export function computeVisibleBounds(
  nodes: readonly ViewportRectNode[],
): Bounds | null {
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
 * Matches React Flow's numeric padding calculation for `fitView({ padding })`.
 */
function computeUsableSize(canvasSize: CanvasSize, padding: number): CanvasSize {
  const padX = Math.floor((canvasSize.width - canvasSize.width / (1 + padding)) * 0.5);
  const padY = Math.floor((canvasSize.height - canvasSize.height / (1 + padding)) * 0.5);
  return {
    width: Math.max(1, canvasSize.width - padX * 2),
    height: Math.max(1, canvasSize.height - padY * 2),
  };
}

function centerBoundsInViewport(
  bounds: Bounds,
  canvasSize: CanvasSize,
  zoom: number,
): CanvasViewportState {
  const centerX = bounds.x + bounds.width / 2;
  const centerY = bounds.y + bounds.height / 2;
  return {
    x: canvasSize.width / 2 - centerX * zoom,
    y: canvasSize.height / 2 - centerY * zoom,
    zoom,
  };
}

/**
 * Reset view always lands on canvas origin (0, 0) at 10% zoom, centered in the
 * available viewport.
 */
export function computeResetViewport(canvasSize: CanvasSize): CanvasViewportState {
  return {
    x: canvasSize.width / 2,
    y: canvasSize.height / 2,
    zoom: RESET_VIEW_ZOOM,
  };
}

interface NodeCluster {
  nodes: ViewportRectNode[];
  bounds: Bounds;
  totalNodeArea: number;
  density: number;
  distanceToOrigin: number;
}

function rectGapX(a: ViewportRectNode, b: ViewportRectNode): number {
  const aRight = a.x + Math.max(0, a.width);
  const bRight = b.x + Math.max(0, b.width);
  return Math.max(0, a.x - bRight, b.x - aRight);
}

function rectGapY(a: ViewportRectNode, b: ViewportRectNode): number {
  const aBottom = a.y + Math.max(0, a.height);
  const bBottom = b.y + Math.max(0, b.height);
  return Math.max(0, a.y - bBottom, b.y - aBottom);
}

function buildSpatialClusters(
  visibleNodes: readonly ViewportRectNode[],
  maxGapX: number,
  maxGapY: number,
): NodeCluster[] {
  const count = visibleNodes.length;
  const visited = new Uint8Array(count);
  const clusters: NodeCluster[] = [];

  for (let i = 0; i < count; i += 1) {
    if (visited[i]) continue;
    visited[i] = 1;
    const queue = [i];
    const members: ViewportRectNode[] = [];

    while (queue.length > 0) {
      const idx = queue.pop()!;
      const current = visibleNodes[idx];
      members.push(current);

      for (let j = 0; j < count; j += 1) {
        if (visited[j]) continue;
        const candidate = visibleNodes[j];
        if (rectGapX(current, candidate) <= maxGapX && rectGapY(current, candidate) <= maxGapY) {
          visited[j] = 1;
          queue.push(j);
        }
      }
    }

    const bounds = computeVisibleBounds(members)!;
    const totalNodeArea = members.reduce(
      (sum, node) => sum + Math.max(1, node.width) * Math.max(1, node.height),
      0,
    );
    const bboxArea = Math.max(1, bounds.width) * Math.max(1, bounds.height);
    const centerX = bounds.x + bounds.width / 2;
    const centerY = bounds.y + bounds.height / 2;

    clusters.push({
      nodes: members,
      bounds,
      totalNodeArea,
      density: members.length / Math.max(1, Math.sqrt(bboxArea)),
      distanceToOrigin: Math.hypot(centerX, centerY),
    });
  }

  clusters.sort((a, b) => {
    if (b.nodes.length !== a.nodes.length) return b.nodes.length - a.nodes.length;
    if (Math.abs(b.density - a.density) > 1e-6) return b.density - a.density;
    if (Math.abs(b.totalNodeArea - a.totalNodeArea) > 1e-6) return b.totalNodeArea - a.totalNodeArea;
    return a.distanceToOrigin - b.distanceToOrigin;
  });

  return clusters;
}

/**
 * Computes the Zoom-to-fit target viewport with `padding: 0.1`.
 *
 * When the full overview zoom is ~10% or lower:
 * - If the nodes are highly dispersed across disconnected regions, focuses the
 *   densest cluster at 10% zoom.
 * - If the nodes form a cohesive layout that can still be framed together,
 *   allows zooming out below 10% (clamped to [minZoom, maxZoom]).
 */
export function computeFitViewportDetailed(
  nodes: readonly ViewportRectNode[],
  canvasSize: CanvasSize,
  minZoom: number,
  maxZoom: number,
  padding = FIT_VIEW_PADDING,
): FitViewportResult {
  const visibleNodes = nodes.filter((node) => !node.hidden);
  const fullBounds = computeVisibleBounds(visibleNodes);

  if (!fullBounds || canvasSize.width <= 0 || canvasSize.height <= 0) {
    return {
      viewport: computeResetViewport(canvasSize),
      mode: 'empty',
      fullZoom: RESET_VIEW_ZOOM,
      clusterCount: 0,
      selectedClusterSize: 0,
    };
  }

  const usable = computeUsableSize(canvasSize, padding);
  const xZoom = usable.width / Math.max(1, fullBounds.width);
  const yZoom = usable.height / Math.max(1, fullBounds.height);
  const rawFullZoom = Math.min(xZoom, yZoom);
  const fullZoom = Math.min(maxZoom, Math.max(minZoom, rawFullZoom));

  if (rawFullZoom > DENSE_CLUSTER_ZOOM_THRESHOLD || visibleNodes.length <= 1) {
    return {
      viewport: centerBoundsInViewport(fullBounds, canvasSize, fullZoom),
      mode: rawFullZoom <= DENSE_CLUSTER_ZOOM_THRESHOLD ? 'fit-all-below-threshold' : 'fit-all',
      fullZoom,
      clusterCount: 1,
      selectedClusterSize: visibleNodes.length,
    };
  }

  const windowAtTenPercentW = usable.width / RESET_VIEW_ZOOM;
  const windowAtTenPercentH = usable.height / RESET_VIEW_ZOOM;
  const clusters = buildSpatialClusters(
    visibleNodes,
    windowAtTenPercentW * 0.5,
    windowAtTenPercentH * 0.5,
  );

  const densest = clusters[0];
  const isHighlyDispersed =
    clusters.length >= 2 && (densest.nodes.length >= 2 || rawFullZoom < RESET_VIEW_ZOOM * 0.5);

  if (isHighlyDispersed) {
    const clusterZoom = Math.min(maxZoom, Math.max(minZoom, RESET_VIEW_ZOOM));
    return {
      viewport: centerBoundsInViewport(densest.bounds, canvasSize, clusterZoom),
      mode: 'densest-cluster',
      fullZoom,
      clusterCount: clusters.length,
      selectedClusterSize: densest.nodes.length,
    };
  }

  return {
    viewport: centerBoundsInViewport(fullBounds, canvasSize, fullZoom),
    mode: 'fit-all-below-threshold',
    fullZoom,
    clusterCount: clusters.length,
    selectedClusterSize: visibleNodes.length,
  };
}

export function computeFitViewport(
  nodes: readonly ViewportRectNode[],
  canvasSize: CanvasSize,
  minZoom: number,
  maxZoom: number,
  padding = FIT_VIEW_PADDING,
): CanvasViewportState {
  return computeFitViewportDetailed(nodes, canvasSize, minZoom, maxZoom, padding).viewport;
}

/**
 * Creates a D3 `interpolateZoom` camera flight sampler referenced to the
 * viewport center. Each sample takes normalized elapsed time `t` in [0, 1],
 * applies `easeCubicInOut`, interpolates `[centerX, centerY, visibleSpan]`,
 * and converts back to `{ x, y, zoom }`.
 */
export function createCameraFlightSampler(
  from: CanvasViewportState,
  to: CanvasViewportState,
  canvasSize: CanvasSize,
): (t: number) => CanvasViewportState {
  const cx = canvasSize.width / 2;
  const cy = canvasSize.height / 2;
  const viewSize = Math.max(1, Math.max(canvasSize.width, canvasSize.height));

  const fromZoom = Math.max(1e-6, from.zoom);
  const toZoom = Math.max(1e-6, to.zoom);

  const fromView: [number, number, number] = [
    (cx - from.x) / fromZoom,
    (cy - from.y) / fromZoom,
    viewSize / fromZoom,
  ];
  const toView: [number, number, number] = [
    (cx - to.x) / toZoom,
    (cy - to.y) / toZoom,
    viewSize / toZoom,
  ];

  const zoomInterpolator = interpolateZoom(fromView, toView);

  return (rawT: number): CanvasViewportState => {
    if (rawT <= 0) return { ...from };
    if (rawT >= 1) return { ...to };

    const eased = easeCubicInOut(rawT);
    const [ux, uy, span] = zoomInterpolator(eased);
    const zoom = span > 0 && Number.isFinite(span) ? viewSize / span : toZoom;

    return {
      x: cx - ux * zoom,
      y: cy - uy * zoom,
      zoom,
    };
  };
}
