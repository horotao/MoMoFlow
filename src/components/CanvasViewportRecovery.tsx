import { Panel, useReactFlow, useStore, useStoreApi, type ReactFlowState } from '@xyflow/react';
import { Info } from 'lucide-react';
import { AnimatePresence, MotionConfig, motion } from 'motion/react';
import { useCallback, useEffect, useRef, useState, type MutableRefObject } from 'react';
import { canvasMaxZoom, canvasMinZoom, type ZoomTarget } from './CanvasNavigation';
import {
  areAllNodesOutsideViewport,
  computeFitViewport,
  computeResetViewport,
  createCameraFlightSampler,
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
  const { setViewport } = useReactFlow();
  const [bannerDismissed, setBannerDismissed] = useState(false);

  const flightFrame = useRef<number | null>(null);
  const flightActive = useRef(false);
  const flightStartTime = useRef(0);
  const dismissReleaseTimer = useRef<number | null>(null);

  const clearDismissReleaseTimer = useCallback(() => {
    if (dismissReleaseTimer.current !== null) {
      window.clearTimeout(dismissReleaseTimer.current);
      dismissReleaseTimer.current = null;
    }
  }, []);

  const cancelFlight = useCallback(
    (reason: 'interrupt' | 'replace' | 'cleanup') => {
      const wasActive = flightActive.current;
      if (flightFrame.current !== null) {
        cancelAnimationFrame(flightFrame.current);
        flightFrame.current = null;
      }
      flightActive.current = false;

      if (reason === 'interrupt' && wasActive) {
        const elapsedMs = Math.max(0, performance.now() - flightStartTime.current);
        clearDismissReleaseTimer();
        const remainingExitMs = Math.max(0, RECOVERY_BANNER_EXIT_DURATION_MS - elapsedMs);
        dismissReleaseTimer.current = window.setTimeout(() => {
          dismissReleaseTimer.current = null;
          setBannerDismissed(false);
        }, remainingExitMs);
      }
    },
    [clearDismissReleaseTimer],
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

      const state = store.getState();
      const canvasSize = { width: state.width, height: state.height };
      const from: CanvasViewportState = {
        x: state.transform[0],
        y: state.transform[1],
        zoom: state.transform[2],
      };

      const sample = createCameraFlightSampler(from, target, canvasSize);
      const startTime = performance.now();
      flightStartTime.current = startTime;
      flightActive.current = true;

      const step = (now: number) => {
        if (!flightActive.current) return;

        const elapsed = Math.max(0, now - startTime);
        const rawT = Math.min(1, elapsed / RECOVERY_FLIGHT_DURATION_MS);
        const next = sample(rawT);
        void setViewport(next, { duration: 0 });

        if (rawT < 1) {
          flightFrame.current = requestAnimationFrame(step);
        } else {
          flightActive.current = false;
          flightFrame.current = null;
          setBannerDismissed(false);
        }
      };

      flightFrame.current = requestAnimationFrame(step);
    },
    [cancelFlight, clearDismissReleaseTimer, pendingZoom, setViewport, store],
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
