import { Panel, useOnViewportChange, useReactFlow, useStore, useStoreApi, type ReactFlowState } from '@xyflow/react';
import { Info } from 'lucide-react';
import { AnimatePresence, MotionConfig, motion } from 'motion/react';
import { useCallback, useEffect, useRef, useState, type MutableRefObject } from 'react';
import { canvasMaxZoom, canvasMinZoom, type ZoomTarget } from './CanvasNavigation';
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
import './CanvasViewportRecovery.css';

const DEFAULT_NODE_WIDTH = 240;
const DEFAULT_NODE_HEIGHT = 180;
const BANNER_ENTER_EASE = [0.23, 1, 0.32, 1] as const;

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
}: {
  pendingZoom: MutableRefObject<ZoomTarget | null>;
}) {
  const allNodesOutside = useStore(selectAllNodesOutside);
  const store = useStoreApi();
  const { getViewport, setViewport } = useReactFlow();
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
    (target: CanvasViewportState) => {
      clearDismissReleaseTimer();
      cancelFlight('replace');
      pendingZoom.current = null;
      setBannerDismissed(true);

      flight.current = { started: performance.now(), moving: false };
      // React Flow's smooth transition uses the same viewport-centered D3 zoom path.
      // One transition also gives persistence a single move-end at the landing.
      void setViewport(target, {
        duration: RECOVERY_FLIGHT_DURATION_MS,
        ease: easeCubicInOut,
        interpolate: 'smooth',
      });
    },
    [cancelFlight, clearDismissReleaseTimer, pendingZoom, setViewport],
  );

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

  return (
    <Panel
      position="top-center"
      className="canvas-viewport-recovery-panel nodrag nopan nowheel"
      role="region"
      aria-label="恢复画布视图"
    >
      {/* Keep full 350ms slide+fade exit even when prefers-reduced-motion: reduce is active */}
      <MotionConfig reducedMotion="never">
        <AnimatePresence>
          {showBanner && (
            <motion.div
              key="canvas-viewport-recovery"
              role="status"
              aria-live="polite"
              className="canvas-viewport-recovery"
              initial={{ opacity: 0, y: -10, scale: 0.975 }}
              animate={{
                opacity: 1,
                y: 0,
                scale: 1,
                transition: {
                  duration: 0.22,
                  ease: BANNER_ENTER_EASE,
                },
              }}
              exit={{
                opacity: 0,
                y: '-100%',
                pointerEvents: 'none',
                transition: {
                  duration: RECOVERY_BANNER_EXIT_DURATION_MS / 1000,
                  ease: 'easeOut',
                },
              }}
            >
              <div className="canvas-viewport-recovery-status">
                <Info
                  className="canvas-viewport-recovery-icon"
                  size={16}
                  strokeWidth={1.75}
                  aria-hidden="true"
                />
                <span>画布内容已移出视野</span>
              </div>

              <span className="canvas-viewport-recovery-divider" aria-hidden="true" />

              <button
                type="button"
                className="canvas-viewport-recovery-btn canvas-viewport-recovery-btn--ghost"
                onClick={handleResetView}
              >
                <span>重置视图</span>
              </button>

              <button
                type="button"
                className="canvas-viewport-recovery-btn canvas-viewport-recovery-btn--outlined"
                onClick={handleZoomToFit}
              >
                <span>适应画布</span>
              </button>
            </motion.div>
          )}
        </AnimatePresence>
      </MotionConfig>
    </Panel>
  );
}
