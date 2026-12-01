import { Panel, useReactFlow, useStore, useStoreApi, type ReactFlowState } from '@xyflow/react';
import { Info } from 'lucide-react';
import { cubicBezier } from 'motion';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { useCallback, useEffect, useRef, type MutableRefObject } from 'react';
import { canvasMaxZoom, canvasMinZoom, type ZoomTarget } from './CanvasNavigation';
import {
  areAllNodesOutsideViewport,
  computeFitViewport,
  computeResetViewport,
  sampleCameraFlight,
  type CanvasViewportState,
  type ViewportRectNode,
} from './viewportRecoveryGeometry';
import './CanvasViewportRecovery.css';

const DEFAULT_NODE_WIDTH = 240;
const DEFAULT_NODE_HEIGHT = 180;
const EASE_OUT = [0.23, 1, 0.32, 1] as const;
const CAMERA_LANDING_EASE = cubicBezier(0.32, 0.72, 0, 1);
const CAMERA_LANDING_DURATION_MS = 1150;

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
  const prefersReducedMotion = useReducedMotion();
  const flightFrame = useRef<number | null>(null);

  const cancelFlight = useCallback(() => {
    if (flightFrame.current !== null) {
      cancelAnimationFrame(flightFrame.current);
      flightFrame.current = null;
    }
  }, []);

  useEffect(() => {
    const interrupt = () => cancelFlight();
    window.addEventListener('pointerdown', interrupt, true);
    window.addEventListener('wheel', interrupt, { capture: true, passive: true });
    window.addEventListener('touchstart', interrupt, { capture: true, passive: true });
    return () => {
      cancelFlight();
      window.removeEventListener('pointerdown', interrupt, true);
      window.removeEventListener('wheel', interrupt, true);
      window.removeEventListener('touchstart', interrupt, true);
    };
  }, [cancelFlight]);

  const flyToViewport = useCallback(
    (target: CanvasViewportState) => {
      cancelFlight();
      pendingZoom.current = null;

      if (prefersReducedMotion) {
        void setViewport(target, { duration: 0 });
        return;
      }

      const state = store.getState();
      const canvasSize = { width: state.width, height: state.height };
      const from: CanvasViewportState = {
        x: state.transform[0],
        y: state.transform[1],
        zoom: state.transform[2],
      };
      const startTime = performance.now();

      const step = (now: number) => {
        const rawT = Math.min(1, (now - startTime) / CAMERA_LANDING_DURATION_MS);
        const eased = CAMERA_LANDING_EASE(rawT);
        const next = sampleCameraFlight(
          from,
          target,
          canvasSize,
          rawT,
          eased,
          canvasMinZoom,
          canvasMaxZoom,
        );
        void setViewport(next, { duration: 0 });

        if (rawT < 1) {
          flightFrame.current = requestAnimationFrame(step);
        } else {
          flightFrame.current = null;
        }
      };

      flightFrame.current = requestAnimationFrame(step);
    },
    [cancelFlight, pendingZoom, prefersReducedMotion, setViewport, store],
  );

  const handleResetView = useCallback(() => {
    const state = store.getState();
    const target = computeResetViewport(collectViewportNodes(state.nodeLookup), {
      width: state.width,
      height: state.height,
    });
    flyToViewport(target);
  }, [flyToViewport, store]);

  const handleZoomToFit = useCallback(() => {
    const state = store.getState();
    const target = computeFitViewport(
      collectViewportNodes(state.nodeLookup),
      { width: state.width, height: state.height },
      canvasMinZoom,
      canvasMaxZoom,
      0.2,
    );
    flyToViewport(target);
  }, [flyToViewport, store]);

  return (
    <Panel
      position="top-center"
      className="canvas-viewport-recovery-panel nodrag nopan nowheel"
      role="region"
      aria-label="恢复画布视图"
    >
      <AnimatePresence>
        {allNodesOutside && (
          <motion.div
            key="canvas-viewport-recovery"
            role="status"
            aria-live="polite"
            className="canvas-viewport-recovery"
            initial={
              prefersReducedMotion
                ? { opacity: 0 }
                : { opacity: 0, y: -10, scale: 0.975 }
            }
            animate={{
              opacity: 1,
              y: 0,
              scale: 1,
              transition: {
                duration: prefersReducedMotion ? 0.14 : 0.22,
                ease: EASE_OUT,
              },
            }}
            exit={
              prefersReducedMotion
                ? { opacity: 0, transition: { duration: 0.12 } }
                : {
                    opacity: 0,
                    y: -8,
                    scale: 0.98,
                    transition: { duration: 0.15, ease: EASE_OUT },
                  }
            }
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
    </Panel>
  );
}
