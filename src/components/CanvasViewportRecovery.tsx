import { useOnViewportChange, useReactFlow, useStore, useStoreApi, type ReactFlowState } from '@xyflow/react';
import { useCallback, useEffect, useImperativeHandle, useRef, useState, type MutableRefObject, type Ref } from 'react';
import { canvasMaxZoom, canvasMinZoom, type ZoomTarget } from './CanvasNavigation';
import { useCanvasNotifications } from './CanvasNotificationsContext';
import {
  areAllNodesOutsideViewport,
  computeFitViewport,
  computeResetViewport,
  easeCubicInOut,
  RECOVERY_BANNER_EXIT_DURATION_MS,
  RECOVERY_FLIGHT_DURATION_MS,
  type CanvasViewportState,
  type ViewportRectNode,
} from './viewportRecoveryGeometry';
const DEFAULT_NODE_WIDTH = 240;
const DEFAULT_NODE_HEIGHT = 180;

function collectViewportNodes(nodeLookup: ReactFlowState['nodeLookup']): ViewportRectNode[] {
  const rects: ViewportRectNode[] = [];
  for (const internal of nodeLookup.values()) {
    rects.push({
      x: internal.internals.positionAbsolute.x,
      y: internal.internals.positionAbsolute.y,
      width: internal.measured.width ?? internal.width ?? DEFAULT_NODE_WIDTH,
      height: internal.measured.height ?? internal.height ?? DEFAULT_NODE_HEIGHT,
      hidden: internal.hidden,
    });
  }
  return rects;
}

const selectAllNodesOutside = (state: ReactFlowState): boolean => {
  if (state.nodeLookup.size === 0 || state.width <= 0 || state.height <= 0) {
    return false;
  }
  const [x, y, zoom] = state.transform;
  return areAllNodesOutsideViewport(
    collectViewportNodes(state.nodeLookup),
    { x, y, zoom },
    { width: state.width, height: state.height },
  );
};

export function CanvasViewportRecovery({
  pendingZoom,
  focusNodeRef,
}: {
  pendingZoom: MutableRefObject<ZoomTarget | null>;
  focusNodeRef: Ref<(id: string) => void>;
}) {
  const allNodesOutside = useStore(selectAllNodesOutside);
  const store = useStoreApi();
  const { getViewport, getNodesBounds, setViewport } = useReactFlow();
  const { show: showNotice, dismiss: dismissNotice } = useCanvasNotifications();
  const [bannerDismissed, setBannerDismissed] = useState(false);

  const flight = useRef<{ started: number; moving: boolean } | null>(null);
  const dismissReleaseTimer = useRef<number | null>(null);

  const releaseFlight = useCallback(() => {
    flight.current = null;
    setBannerDismissed(false);
  }, []);

  const onMoveStart = useCallback(() => {
    if (!flight.current) return;
    if (flight.current.moving) releaseFlight(); // Another camera command took over.
    else flight.current.moving = true;
  }, [releaseFlight]);
  const onMoveEnd = useCallback((end: CanvasViewportState) => {
    if (!flight.current?.moving) return;
    const current = getViewport();
    if (end.x === current.x && end.y === current.y && end.zoom === current.zoom) releaseFlight();
  }, [getViewport, releaseFlight]);
  useOnViewportChange({ onStart: onMoveStart, onEnd: onMoveEnd });

  const clearDismissReleaseTimer = useCallback(() => {
    if (dismissReleaseTimer.current !== null) {
      window.clearTimeout(dismissReleaseTimer.current);
      dismissReleaseTimer.current = null;
    }
  }, []);

  const cancelFlight = useCallback(
    (reason: 'interrupt' | 'replace' | 'cleanup') => {
      const current = flight.current;
      if (!current) return;
      flight.current = null;
      // An immediate transform interrupts D3 at its current position.
      void setViewport(getViewport());

      if (reason === 'interrupt') {
        const elapsedMs = Math.max(0, performance.now() - current.started);
        clearDismissReleaseTimer();
        const remainingExitMs = Math.max(0, RECOVERY_BANNER_EXIT_DURATION_MS - elapsedMs);
        dismissReleaseTimer.current = window.setTimeout(() => {
          dismissReleaseTimer.current = null;
          setBannerDismissed(false);
        }, remainingExitMs);
      }
    },
    [clearDismissReleaseTimer, getViewport, setViewport],
  );

  useEffect(() => {
    if (!allNodesOutside) {
      clearDismissReleaseTimer();
      setBannerDismissed(false);
    }
  }, [allNodesOutside, clearDismissReleaseTimer]);

  useEffect(() => {
    const interrupt = () => cancelFlight('interrupt');
    window.addEventListener('wheel', interrupt, { capture: true, passive: true });
    window.addEventListener('pointerdown', interrupt, true);
    window.addEventListener('touchstart', interrupt, { capture: true, passive: true });
    return () => {
      clearDismissReleaseTimer();
      cancelFlight('cleanup');
      window.removeEventListener('wheel', interrupt, true);
      window.removeEventListener('pointerdown', interrupt, true);
      window.removeEventListener('touchstart', interrupt, true);
    };
  }, [cancelFlight, clearDismissReleaseTimer]);

  const flyToViewport = useCallback(
    (target: CanvasViewportState, duration = RECOVERY_FLIGHT_DURATION_MS) => {
      clearDismissReleaseTimer();
      cancelFlight('replace');
      pendingZoom.current = null;
      setBannerDismissed(true);

      flight.current = { started: performance.now(), moving: false };
      // React Flow's smooth transition uses the same viewport-centered D3 zoom path.
      // One transition also gives persistence a single move-end at the landing.
      void setViewport(target, {
        duration,
        ease: easeCubicInOut,
        interpolate: 'smooth',
      });
    },
    [cancelFlight, clearDismissReleaseTimer, pendingZoom, setViewport],
  );

  useImperativeHandle(focusNodeRef, () => (id: string) => {
    const { width, height, nodeLookup } = store.getState();
    if (!nodeLookup.has(id)) return;
    // Use absolute bounds for group members and keep individual results at or below 100%.
    const target = computeFitViewport([getNodesBounds([id])], { width, height }, canvasMinZoom, 1, 0.25);
    flyToViewport(target, window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : RECOVERY_FLIGHT_DURATION_MS);
  }, [flyToViewport, getNodesBounds, store]);

  const handleResetView = useCallback(() => {
    const state = store.getState();
    const target = computeResetViewport({ width: state.width, height: state.height });
    flyToViewport(target);
  }, [flyToViewport, store]);

  const handleZoomToFit = useCallback(() => {
    const state = store.getState();
    const target = computeFitViewport(
      collectViewportNodes(state.nodeLookup),
      { width: state.width, height: state.height },
      canvasMinZoom,
      canvasMaxZoom,
    );
    flyToViewport(target);
  }, [flyToViewport, store]);

  const showBanner = allNodesOutside && !bannerDismissed;
  useEffect(() => {
    if (!showBanner) return;
    showNotice({ kind: 'viewport-recovery', reset: handleResetView, fit: handleZoomToFit });
    return () => dismissNotice('viewport-recovery');
  }, [showBanner, showNotice, dismissNotice, handleResetView, handleZoomToFit]);

  return null;
}
