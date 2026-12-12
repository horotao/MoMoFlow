import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ViewportPortal, useStore, useStoreApi } from '@xyflow/react';
import { Joystick, Link2Off } from 'lucide-react';
import { canvasImageBaseSize } from '../../nodes/canvasImageGeometry';
import type { TechniqueSourceGraph } from '../../nodes/technique';
import { Hint, Modal } from './Controls';
import './sourceOverlay.css';

const PADDING_X = 56;
const PADDING_TOP = 64;
const PADDING_BOTTOM = 56;
const HEADER_BRIDGE_SCREEN_PX = 48;
const LEAVE_DELAY_MS = 160;

const BLOCKED_HOVER_SELECTORS = [
  '.tb-details',
  '.tb-panel',
  '.canvas-sidebar',
  '.canvas-project-panel',
  '.canvas-navigation',
  '.canvas-task-queue',
  '.canvas-color-tags',
  '.canvas-selection-toolbar',
  '.image-inspector',
  '.text-inspector',
  '.node-add-menu',
  '.canvas-node-actions',
  '[role="menu"]',
  '[role="dialog"]',
  '[role="alertdialog"]',
  'dialog[open]',
].join(',');

type SourceRect = {
  id: string;
  left: number;
  top: number;
  width: number;
  height: number;
};

function sameRects(a: SourceRect[], b: SourceRect[]) {
  return (
    a.length === b.length &&
    a.every(
      (item, index) =>
        item.id === b[index].id &&
        item.left === b[index].left &&
        item.top === b[index].top &&
        item.width === b[index].width &&
        item.height === b[index].height
    )
  );
}

export function TechniqueSourceOverlay({
  sources,
  building,
  editingSourceId,
  onUpdate,
  onUnlink,
}: {
  sources: TechniqueSourceGraph[];
  building: boolean;
  editingSourceId?: string | null;
  onUpdate: (source: TechniqueSourceGraph) => void;
  onUnlink: (source: TechniqueSourceGraph) => void;
}) {
  const store = useStoreApi();
  const domNode = useStore((state) => state.domNode);
  const busyGesture = useStore(
    (state) =>
      state.userSelectionActive ||
      state.connection.inProgress ||
      state.nodes.some((node) => node.dragging || node.resizing)
  );

  const visibleSources = useMemo(
    () => (building ? sources.filter((source) => source.id === editingSourceId) : sources),
    [sources, building, editingSourceId]
  );

  const rects = useStore(
    useCallback(
      (state): SourceRect[] => {
        const result: SourceRect[] = [];
        for (const source of visibleSources) {
          let minX = Infinity;
          let minY = Infinity;
          let maxRight = -Infinity;
          let maxBottom = -Infinity;
          for (const nodeId of source.nodeIds) {
            const internal = state.nodeLookup.get(nodeId);
            if (!internal || internal.hidden) continue;
            const x = internal.internals.positionAbsolute.x;
            const y = internal.internals.positionAbsolute.y;
            const width = internal.measured.width ?? internal.width ?? canvasImageBaseSize;
            const height = internal.measured.height ?? internal.height ?? canvasImageBaseSize;
            if (x < minX) minX = x;
            if (y < minY) minY = y;
            if (x + width > maxRight) maxRight = x + width;
            if (y + height > maxBottom) maxBottom = y + height;
          }
          if (!Number.isFinite(minX)) continue;
          const left = minX - PADDING_X;
          const top = minY - PADDING_TOP;
          result.push({
            id: source.id,
            left,
            top,
            width: maxRight + PADDING_X - left,
            height: maxBottom + PADDING_BOTTOM - top,
          });
        }
        return result;
      },
      [visibleSources]
    ),
    sameRects
  );

  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [focusedId, setFocusedId] = useState<string | null>(null);
  const [confirmUnlink, setConfirmUnlink] = useState<TechniqueSourceGraph | null>(null);

  const rectsRef = useRef(rects);
  rectsRef.current = rects;
  const hoveredIdRef = useRef(hoveredId);
  hoveredIdRef.current = hoveredId;
  const leaveTimer = useRef<number | undefined>(undefined);

  const clearLeaveTimer = useCallback(() => {
    window.clearTimeout(leaveTimer.current);
    leaveTimer.current = undefined;
  }, []);

  const scheduleLeave = useCallback(() => {
    window.clearTimeout(leaveTimer.current);
    leaveTimer.current = window.setTimeout(() => {
      setHoveredId(null);
      leaveTimer.current = undefined;
    }, LEAVE_DELAY_MS);
  }, []);

  useEffect(() => () => window.clearTimeout(leaveTimer.current), []);

  useEffect(() => {
    if (building) {
      clearLeaveTimer();
      setHoveredId(null);
      setFocusedId(null);
      setConfirmUnlink(null);
    }
  }, [building, clearLeaveTimer]);

  useEffect(() => {
    if (hoveredId && !visibleSources.some((source) => source.id === hoveredId)) {
      setHoveredId(null);
    }
    if (focusedId && !visibleSources.some((source) => source.id === focusedId)) {
      setFocusedId(null);
    }
    if (confirmUnlink && !sources.some((source) => source.id === confirmUnlink.id)) {
      setConfirmUnlink(null);
    }
  }, [visibleSources, sources, hoveredId, focusedId, confirmUnlink]);

  useEffect(() => {
    if (!domNode || building || !visibleSources.length) return;

    const handlePointerMove = (event: PointerEvent) => {
      if (event.pointerType === 'touch' || event.buttons !== 0) return;
      const target = event.target instanceof Element ? event.target : null;
      if (target?.closest(BLOCKED_HOVER_SELECTORS)) {
        if (hoveredIdRef.current) scheduleLeave();
        return;
      }
      const actionHost = target?.closest<HTMLElement>('[data-technique-source-action]');
      if (actionHost?.dataset.techniqueSourceAction) {
        clearLeaveTimer();
        setHoveredId(actionHost.dataset.techniqueSourceAction);
        return;
      }
      const currentRects = rectsRef.current;
      if (!currentRects.length) return;
      const box = domNode.getBoundingClientRect();
      const [tx, ty, zoom] = store.getState().transform;
      const fx = (event.clientX - box.left - tx) / zoom;
      const fy = (event.clientY - box.top - ty) / zoom;
      const bridgeTop = HEADER_BRIDGE_SCREEN_PX / zoom;
      const bridgeSide = 8 / zoom;

      let hit: string | null = null;
      for (let i = currentRects.length - 1; i >= 0; i--) {
        const rect = currentRects[i];
        const insideFrame =
          fx >= rect.left && fx <= rect.left + rect.width && fy >= rect.top && fy <= rect.top + rect.height;
        const insideHeaderBridge =
          rect.id === hoveredIdRef.current &&
          fx >= rect.left - bridgeSide &&
          fx <= rect.left + rect.width + bridgeSide &&
          fy >= rect.top - bridgeTop &&
          fy <= rect.top;
        if (insideFrame || insideHeaderBridge) {
          hit = rect.id;
          break;
        }
      }
      if (hit) {
        clearLeaveTimer();
        if (hit !== hoveredIdRef.current) setHoveredId(hit);
      } else if (hoveredIdRef.current) {
        scheduleLeave();
      }
    };

    const handlePointerLeave = () => {
      if (hoveredIdRef.current) scheduleLeave();
    };

    domNode.addEventListener('pointermove', handlePointerMove, true);
    domNode.addEventListener('pointerleave', handlePointerLeave);
    return () => {
      domNode.removeEventListener('pointermove', handlePointerMove, true);
      domNode.removeEventListener('pointerleave', handlePointerLeave);
    };
  }, [domNode, building, visibleSources.length, store, clearLeaveTimer, scheduleLeave]);

  const byId = useMemo(() => new Map(visibleSources.map((source) => [source.id, source])), [visibleSources]);

  if (!rects.length && !confirmUnlink) return null;

  return (
    <>
      {rects.length > 0 && (
        <ViewportPortal>
          {rects.map((rect) => {
            const source = byId.get(rect.id);
            if (!source) return null;
            const showActions = !building && !busyGesture && (hoveredId === source.id || focusedId === source.id);
            return (
              <div key={source.id} style={{ display: 'contents' }}>
                <div
                  className="tb-source-frame"
                  data-technique-source-frame={source.id}
                  aria-hidden="true"
                  style={{
                    left: rect.left,
                    top: rect.top,
                    width: rect.width,
                    height: rect.height,
                  }}
                >
                  <svg
                    className="tb-source-border"
                    width={rect.width}
                    height={rect.height}
                    viewBox={`0 0 ${rect.width} ${rect.height}`}
                    preserveAspectRatio="none"
                    aria-hidden="true"
                  >
                    <rect
                      x={1}
                      y={1}
                      width={Math.max(0, rect.width - 2)}
                      height={Math.max(0, rect.height - 2)}
                      rx={24}
                      ry={24}
                      fill="none"
                    />
                  </svg>
                </div>
                <div
                  className="tb-source-header"
                  data-hovered={showActions ? 'true' : undefined}
                  style={{
                    left: rect.left,
                    top: rect.top,
                    width: rect.width,
                  }}
                >
                  <div
                    className="tb-source-left"
                    data-technique-source-action={source.id}
                    onPointerEnter={() => {
                      if (building) return;
                      clearLeaveTimer();
                      setHoveredId(source.id);
                    }}
                    onPointerLeave={scheduleLeave}
                    onFocusCapture={() => {
                      if (!building) setFocusedId(source.id);
                    }}
                    onBlurCapture={(event) => {
                      if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
                        setFocusedId((current) => (current === source.id ? null : current));
                      }
                    }}
                  >
                    <div className="tb-source-label" data-technique-source-label={source.id}>
                      <Joystick size={12} aria-hidden="true" />
                      <span className="tb-source-name">{source.name}</span>
                    </div>
                    {showActions && (
                      <Hint text="从源解绑">
                        <button
                          type="button"
                          className="tb-source-unlink nodrag nopan nowheel"
                          aria-label="从源解绑"
                          data-technique-source-unlink={source.id}
                          onPointerDown={(event) => event.stopPropagation()}
                          onClick={(event) => {
                            event.stopPropagation();
                            clearLeaveTimer();
                            setHoveredId(null);
                            setFocusedId(null);
                            setConfirmUnlink(source);
                          }}
                        >
                          <Link2Off size={13} aria-hidden="true" />
                        </button>
                      </Hint>
                    )}
                  </div>
                  {showActions && (
                    <div
                      className="tb-source-right"
                      data-technique-source-action={source.id}
                      onPointerEnter={() => {
                        clearLeaveTimer();
                        setHoveredId(source.id);
                      }}
                      onPointerLeave={scheduleLeave}
                      onFocusCapture={() => setFocusedId(source.id)}
                      onBlurCapture={(event) => {
                        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
                          setFocusedId((current) => (current === source.id ? null : current));
                        }
                      }}
                    >
                      <button
                        type="button"
                        className="tb-source-update nodrag nopan nowheel"
                        aria-label="更新技法"
                        data-technique-source-update={source.id}
                        onPointerDown={(event) => event.stopPropagation()}
                        onClick={(event) => {
                          event.stopPropagation();
                          clearLeaveTimer();
                          setHoveredId(null);
                          setFocusedId(null);
                          onUpdate(source);
                        }}
                      >
                        更新
                      </button>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </ViewportPortal>
      )}
      {confirmUnlink && (
        <Modal alert label="从画布上解除此技法链接？" close={() => setConfirmUnlink(null)}>
          <div className="tb-unlink-modal">
            <h2>从画布上解除此技法链接？</h2>
            <p>你仍然可以从其任何技法节点编辑此技法。</p>
            <p>你将无法再从画布更新此技法。此操作不可撤销。</p>
            <div className="tb-unlink-actions">
              <button type="button" onClick={() => setConfirmUnlink(null)}>
                取消
              </button>
              <button
                type="button"
                className="tb-white"
                onClick={() => {
                  const target = confirmUnlink;
                  setConfirmUnlink(null);
                  onUnlink(target);
                }}
              >
                解除链接
              </button>
            </div>
          </div>
        </Modal>
      )}
    </>
  );
}
