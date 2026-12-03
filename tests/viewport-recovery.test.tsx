import {
  Panel,
  ReactFlow,
  ReactFlowProvider,
  useEdgesState,
  useNodesState,
  useReactFlow,
  useStore,
  useStoreApi,
  type Edge,
  type ReactFlowState,
} from '@xyflow/react';
import { Info } from 'lucide-react';
import { AnimatePresence, MotionConfig, motion } from 'motion/react';
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type MutableRefObject,
} from 'react';
import { createRoot } from 'react-dom/client';
import { CanvasBackground } from '../src/components/CanvasBackground';
import {
  CanvasNavigation,
  canvasMaxZoom,
  canvasMinZoom,
  type ZoomTarget,
} from '../src/components/CanvasNavigation';
import { edgeTypes } from '../src/edges';
import { nodeTypes } from '../src/nodes';
import type { AppNode } from '../src/nodes/types';
import { canvasImage } from './fixtures/canvasImage';
import {
  areAllNodesOutsideViewport,
  computeFitViewportDetailed,
  computeResetViewport,
  createCameraFlightSampler,
  RECOVERY_BANNER_EXIT_DURATION_MS,
  RECOVERY_FLIGHT_DURATION_MS,
  type CanvasViewportState,
  type FitViewportResult,
  type ViewportRectNode,
} from '../src/components/viewportRecoveryGeometry';
import '../src/index.css';
import '../src/components/CanvasViewportRecovery.css';
import './viewport-recovery.css';

const DEFAULT_NODE_WIDTH = 240;
const DEFAULT_NODE_HEIGHT = 180;
const BANNER_ENTER_EASE = [0.23, 1, 0.32, 1] as const;

interface FlightTelemetry {
  action: 'idle' | 'reset-view' | 'zoom-to-fit';
  status: 'idle' | 'flying' | 'completed' | 'interrupted';
  mode: FitViewportResult['mode'] | 'reset-origin' | '-';
  startViewport: CanvasViewportState | null;
  targetViewport: CanvasViewportState | null;
  minZoomSeen: number | null;
  elapsedMs: number;
  frameCount: number;
  bannerExitStartedAt: number | null;
  interruptedAtMs: number | null;
}

const INITIAL_TELEMETRY: FlightTelemetry = {
  action: 'idle',
  status: 'idle',
  mode: '-',
  startViewport: null,
  targetViewport: null,
  minZoomSeen: null,
  elapsedMs: 0,
  frameCount: 0,
  bannerExitStartedAt: null,
  interruptedAtMs: null,
};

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

function PrototypeViewportRecovery({
  pendingZoom,
  onTelemetry,
}: {
  pendingZoom: MutableRefObject<ZoomTarget | null>;
  onTelemetry: (telemetry: FlightTelemetry) => void;
}) {
  const allNodesOutside = useStore(selectAllNodesOutside);
  const store = useStoreApi();
  const { setViewport } = useReactFlow();
  const [bannerDismissed, setBannerDismissed] = useState(false);

  const flightFrame = useRef<number | null>(null);
  const flightActive = useRef(false);
  const flightStartTime = useRef(0);
  const dismissReleaseTimer = useRef<number | null>(null);
  const telemetryRef = useRef<FlightTelemetry>(INITIAL_TELEMETRY);

  const publishTelemetry = useCallback(
    (next: FlightTelemetry) => {
      telemetryRef.current = next;
      onTelemetry(next);
    },
    [onTelemetry],
  );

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
        const elapsedMs = Math.round(performance.now() - flightStartTime.current);
        publishTelemetry({
          ...telemetryRef.current,
          status: 'interrupted',
          elapsedMs,
          interruptedAtMs: elapsedMs,
        });

        // Allow banner to return only after its 350ms exit animation finishes if still offscreen.
        clearDismissReleaseTimer();
        const remainingExitMs = Math.max(0, RECOVERY_BANNER_EXIT_DURATION_MS - elapsedMs);
        dismissReleaseTimer.current = window.setTimeout(() => {
          dismissReleaseTimer.current = null;
          setBannerDismissed(false);
        }, remainingExitMs);
      }
    },
    [clearDismissReleaseTimer, publishTelemetry],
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

  const startFlight = useCallback(
    (
      action: 'reset-view' | 'zoom-to-fit',
      target: CanvasViewportState,
      mode: FlightTelemetry['mode'],
    ) => {
      clearDismissReleaseTimer();
      cancelFlight('replace');
      pendingZoom.current = null;

      // Immediately trigger banner exit in parallel with the 1000ms camera flight.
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

      let minZoomSeen = from.zoom;
      let frameCount = 0;

      publishTelemetry({
        action,
        status: 'flying',
        mode,
        startViewport: from,
        targetViewport: target,
        minZoomSeen,
        elapsedMs: 0,
        frameCount: 0,
        bannerExitStartedAt: startTime,
        interruptedAtMs: null,
      });

      const step = (now: number) => {
        if (!flightActive.current) return;

        const elapsed = Math.max(0, now - startTime);
        const rawT = Math.min(1, elapsed / RECOVERY_FLIGHT_DURATION_MS);
        const next = sample(rawT);
        frameCount += 1;
        if (next.zoom < minZoomSeen) minZoomSeen = next.zoom;

        void setViewport(next, { duration: 0 });

        if (rawT < 1) {
          publishTelemetry({
            ...telemetryRef.current,
            status: 'flying',
            minZoomSeen,
            elapsedMs: Math.round(elapsed),
            frameCount,
          });
          flightFrame.current = requestAnimationFrame(step);
        } else {
          flightActive.current = false;
          flightFrame.current = null;
          setBannerDismissed(false);
          publishTelemetry({
            ...telemetryRef.current,
            status: 'completed',
            minZoomSeen,
            elapsedMs: Math.round(elapsed),
            frameCount,
          });
        }
      };

      flightFrame.current = requestAnimationFrame(step);
    },
    [cancelFlight, clearDismissReleaseTimer, pendingZoom, publishTelemetry, setViewport, store],
  );

  const handleResetView = useCallback(() => {
    const state = store.getState();
    const target = computeResetViewport({ width: state.width, height: state.height });
    startFlight('reset-view', target, 'reset-origin');
  }, [startFlight, store]);

  const handleZoomToFit = useCallback(() => {
    const state = store.getState();
    const result = computeFitViewportDetailed(
      collectViewportNodes(state.nodeLookup),
      { width: state.width, height: state.height },
      canvasMinZoom,
      canvasMaxZoom,
    );
    startFlight('zoom-to-fit', result.viewport, result.mode);
  }, [startFlight, store]);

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
                transition: { duration: 0.22, ease: BANNER_ENTER_EASE },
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

interface Scenario {
  id: string;
  label: string;
  description: string;
  nodes: AppNode[];
  edges: Edge[];
  initialViewport: (size: { width: number; height: number }) => CanvasViewportState;
}

function makeDenseClusterNodes(offsetX = 0, offsetY = 0, prefix = 'c'): AppNode[] {
  return [
    canvasImage(`${prefix}-1`, offsetX + 0, offsetY + 0),
    canvasImage(`${prefix}-2`, offsetX + 340, offsetY + 40),
    canvasImage(`${prefix}-3`, offsetX + 680, offsetY + 0),
    canvasImage(`${prefix}-4`, offsetX + 120, offsetY + 380),
    canvasImage(`${prefix}-5`, offsetX + 480, offsetY + 380),
    canvasImage(`${prefix}-6`, offsetX + 840, offsetY + 360),
  ];
}

function makeLargeCohesiveGrid(): AppNode[] {
  const nodes: AppNode[] = [];
  for (let row = 0; row < 4; row += 1) {
    for (let col = 0; col < 5; col += 1) {
      nodes.push(canvasImage(`grid-${row}-${col}`, col * 3600, row * 2800));
    }
  }
  return nodes;
}

const SCENARIOS: Scenario[] = [
  {
    id: 'same-zoom-far',
    label: '1. 远距离同倍率回视',
    description: '起点倍率 ≈ 适应画布倍率，验证中途先拉远再拉近',
    nodes: makeDenseClusterNodes(0, 0, 'same'),
    edges: [],
    initialViewport: (size) => {
      const nodes = makeDenseClusterNodes(0, 0, 'same').map((n) => ({
        x: n.position.x,
        y: n.position.y,
        width: DEFAULT_NODE_WIDTH,
        height: DEFAULT_NODE_HEIGHT,
      }));
      const fit = computeFitViewportDetailed(nodes, size, canvasMinZoom, canvasMaxZoom).viewport;
      // Same zoom as fit target, shifted far away horizontally & vertically.
      return {
        x: fit.x - 16000 * fit.zoom,
        y: fit.y - 6000 * fit.zoom,
        zoom: fit.zoom,
      };
    },
  },
  {
    id: 'far-zoomed-in',
    label: '2. 高倍率远距离回视 (150%)',
    description: '150% 缩放远离内容，验证 1000ms 弧线回视',
    nodes: makeDenseClusterNodes(0, 0, 'far'),
    edges: [],
    initialViewport: () => ({ x: -24000, y: -12000, zoom: 1.5 }),
  },
  {
    id: 'dispersed-cluster',
    label: '3. 高度分散 (≤10% 对准最密簇)',
    description: '6 个密集节点 + 2 个极远孤立节点，适应画布落到 10% 最密簇',
    nodes: [
      ...makeDenseClusterNodes(0, 0, 'dense'),
      canvasImage('outlier-1', 32000, 18000),
      canvasImage('outlier-2', -26000, 16000),
    ],
    edges: [],
    initialViewport: () => ({ x: -18000, y: 12000, zoom: 0.8 }),
  },
  {
    id: 'cohesive-large',
    label: '4. 连续大图 (<10% 全览)',
    description: '5×4 连续大网格，适应画布允许低于 10% 整体全览',
    nodes: makeLargeCohesiveGrid(),
    edges: [],
    initialViewport: () => ({ x: -26000, y: -18000, zoom: 0.5 }),
  },
  {
    id: 'reset-origin',
    label: '5. 重置视图原点验证',
    description: '节点远离原点，重置视图固定回 (0, 0) 且 10% 居中',
    nodes: makeDenseClusterNodes(8000, 5000, 'offset'),
    edges: [],
    initialViewport: () => ({ x: -18000, y: -12000, zoom: 0.9 }),
  },
];

function OriginOverlay() {
  const [tx, ty] = useStore((state) => state.transform);
  return (
    <>
      <div className="recovery-viewport-center-marker" aria-hidden="true" />
      <div
        className="recovery-origin-marker"
        style={{ transform: `translate3d(${tx}px, ${ty}px, 0)` }}
        aria-hidden="true"
      >
        <span className="recovery-origin-label">(0, 0)</span>
      </div>
    </>
  );
}

declare global {
  interface Window {
    __viewportRecoveryTest?: {
      selectScenario: (id: string) => void;
      moveOffscreen: () => void;
      getState: () => {
        scenarioId: string;
        viewport: CanvasViewportState;
        canvasSize: { width: number; height: number };
        telemetry: FlightTelemetry;
        reducedMotion: boolean;
      };
    };
  }
}

function Preview() {
  const [scenarioId, setScenarioId] = useState(SCENARIOS[0].id);
  const [nodes, setNodes, onNodesChange] = useNodesState<AppNode>(SCENARIOS[0].nodes);
  const [edges, setEdges, onEdgesChange] = useEdgesState<Edge>(SCENARIOS[0].edges);
  const [panOnScroll, setPanOnScroll] = useState(true);
  const [telemetry, setTelemetry] = useState<FlightTelemetry>(INITIAL_TELEMETRY);
  const pendingZoom = useRef<ZoomTarget | null>(null);
  const initialized = useRef(false);

  const { setViewport, viewportInitialized } = useReactFlow<AppNode>();
  const store = useStoreApi();
  const [vx, vy, vzoom] = useStore((s) => s.transform);

  const reducedMotion = useMemo(
    () => window.matchMedia('(prefers-reduced-motion: reduce)').matches,
    [],
  );

  const applyScenario = useCallback(
    (id: string) => {
      const scenario = SCENARIOS.find((item) => item.id === id) ?? SCENARIOS[0];
      setScenarioId(scenario.id);
      setNodes(scenario.nodes);
      setEdges(scenario.edges);
      setTelemetry(INITIAL_TELEMETRY);
      const state = store.getState();
      const size = {
        width: state.width || window.innerWidth,
        height: state.height || window.innerHeight,
      };
      const vp = scenario.initialViewport(size);
      requestAnimationFrame(() => {
        void setViewport(vp, { duration: 0 });
      });
    },
    [setEdges, setNodes, setViewport, store],
  );

  const moveOffscreen = useCallback(() => {
    void setViewport({ x: -24000, y: -14000, zoom: 1 }, { duration: 0 });
  }, [setViewport]);

  useEffect(() => {
    if (!viewportInitialized || initialized.current) return;
    initialized.current = true;
    applyScenario(SCENARIOS[0].id);
  }, [applyScenario, viewportInitialized]);

  useEffect(() => {
    window.__viewportRecoveryTest = {
      selectScenario: applyScenario,
      moveOffscreen,
      getState: () => {
        const s = store.getState();
        return {
          scenarioId,
          viewport: { x: s.transform[0], y: s.transform[1], zoom: s.transform[2] },
          canvasSize: { width: s.width, height: s.height },
          telemetry,
          reducedMotion: window.matchMedia('(prefers-reduced-motion: reduce)').matches,
        };
      },
    };
  }, [applyScenario, moveOffscreen, scenarioId, store, telemetry]);

  return (
    <main className="recovery-preview">
      <ReactFlow<AppNode, Edge>
        tabIndex={0}
        nodes={nodes}
        edges={edges}
        nodeTypes={nodeTypes}
        edgeTypes={edgeTypes}
        onNodesChange={onNodesChange}
        onEdgesChange={onEdgesChange}
        panOnScroll={panOnScroll}
        panOnDrag={[0, 1, 2]}
        minZoom={canvasMinZoom}
        maxZoom={canvasMaxZoom}
        colorMode="dark"
        proOptions={{ hideAttribution: true }}
        onMoveStart={(event) => {
          if (event) pendingZoom.current = null;
        }}
      >
        <CanvasBackground />
        <OriginOverlay />
        <PrototypeViewportRecovery pendingZoom={pendingZoom} onTelemetry={setTelemetry} />

        <Panel position="top-left" className="recovery-preview-heading">
          <div className="recovery-preview-brand">
            MoMoFlow <span>隔离测试</span>
          </div>
          <h1>视口回视动画（D3 interpolateZoom + easeCubicInOut）</h1>
        </Panel>

        <Panel position="top-right" className="recovery-preview-controls nodrag nopan nowheel">
          <div className="recovery-preview-section-title">测试场景</div>
          <div className="recovery-preview-presets">
            {SCENARIOS.map((scenario) => (
              <button
                key={scenario.id}
                type="button"
                className="recovery-preview-preset-btn"
                data-active={scenario.id === scenarioId}
                onClick={() => applyScenario(scenario.id)}
              >
                <span className="recovery-preview-preset-label">{scenario.label}</span>
                <span className="recovery-preview-preset-desc">{scenario.description}</span>
              </button>
            ))}
          </div>

          <div className="recovery-preview-actions">
            <button
              type="button"
              className="recovery-preview-action-btn"
              onClick={moveOffscreen}
            >
              移出视野
            </button>
            <button
              type="button"
              className="recovery-preview-action-btn"
              onClick={() => applyScenario(scenarioId)}
            >
              重置当前场景
            </button>
          </div>

          <label className="recovery-preview-toggle">
            <span>滚轮平移（测试中断接管）</span>
            <input
              type="checkbox"
              checked={panOnScroll}
              onChange={(event) => setPanOnScroll(event.currentTarget.checked)}
            />
          </label>

          <dl className="recovery-preview-telemetry">
            <dt>视口 x / y</dt>
            <dd>
              {Math.round(vx)}, {Math.round(vy)}
            </dd>
            <dt>当前缩放</dt>
            <dd>{(vzoom * 100).toFixed(2)}%</dd>
            <dt>动画状态</dt>
            <dd>
              {telemetry.status} ({telemetry.elapsedMs}ms)
            </dd>
            <dt>落点模式</dt>
            <dd>{telemetry.mode}</dd>
            <dt>中途最低缩放</dt>
            <dd>
              {telemetry.minZoomSeen !== null ? `${(telemetry.minZoomSeen * 100).toFixed(2)}%` : '-'}
            </dd>
            <dt>减少动态效果</dt>
            <dd>{reducedMotion ? 'reduce (仍保留)' : 'no-preference'}</dd>
          </dl>
        </Panel>

        <CanvasNavigation pendingZoom={pendingZoom} />
      </ReactFlow>
    </main>
  );
}

createRoot(document.getElementById('root')!).render(
  <MotionConfig reducedMotion="user">
    <ReactFlowProvider>
      <Preview />
    </ReactFlowProvider>
  </MotionConfig>,
);
