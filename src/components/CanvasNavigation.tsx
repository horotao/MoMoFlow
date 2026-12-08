import { MapIcon, MinusSignIcon, PlusSignIcon } from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import { Panel, useReactFlow, useStore } from '@xyflow/react';
import { cubicBezier } from 'motion';
import { motion, useSpring, useTransform, type MotionValue } from 'motion/react';
import { memo, useCallback, useId, useLayoutEffect, useRef, useState, useSyncExternalStore, type ReactNode, type CSSProperties, type MutableRefObject } from 'react';
import { spring } from '../lib/springs';
import { ApimartBalance } from './ApimartBalance';
import { CanvasMinimap } from './CanvasMinimap';
import { minimapSize } from './minimapGeometry';
import './CanvasNavigation.css';

export const canvasMinZoom = 0.01;
export const canvasMaxZoom = 2;

const zoomStep = 1.2;
const zoomEase = cubicBezier(0.23, 1, 0.32, 1);
const digitPlaces = [100, 10, 1];
const minPercent = Math.round(canvasMinZoom * 100);
const maxPercent = Math.round(canvasMaxZoom * 100);
const minimapLayout = {
  '--navigation-map-width': `${minimapSize.width + 2}px`,
  '--navigation-map-height': `${minimapSize.height + 2}px`,
} as CSSProperties;
const reducedMotionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
const getReducedMotion = () => reducedMotionQuery.matches;
function subscribeReducedMotion(onChange: () => void) {
  reducedMotionQuery.addEventListener('change', onChange);
  return () => reducedMotionQuery.removeEventListener('change', onChange);
}

export type ZoomTarget = { value: number };
const ZoomDigit = memo(function ZoomDigit({ place, position }: { place: number; position: MotionValue<number> }) {
  // Repeat zero at the end of the units strip so wrapping from 9 to 0 is seamless.
  const rows = place === 1 ? 11 : Math.floor(maxPercent / place) + 1;
  const transform = useTransform(position, value => {
    const whole = Math.floor(value);
    const turns = Math.floor(whole / place);
    const row = place === 1 ? turns % 10 : turns;
    const carry = whole % place === place - 1 ? value - whole : 0;
    return `translateY(${-(row + carry) * 100 / rows}%)`;
  });
  const width = useTransform(position, value => `${Math.max(0, Math.min(1, value - place + 1))}ch`);

  return <motion.span className="navigation-digit" style={{ width }}>
    <motion.span className="navigation-digit-strip" style={{ transform }}>
      {Array.from({ length: rows }, (_, index) => <span key={index}>
        {place > 1 && index === 0 ? '\u00a0' : index % 10}
      </span>)}
    </motion.span>
  </motion.span>;
});

function ZoomReadout({ percent, reducedMotion }: { percent: number; reducedMotion: boolean }) {
  const rolling = useSpring(percent, { visualDuration: spring.fast.duration, bounce: spring.fast.bounce });
  const position = useTransform(rolling, value => Math.max(minPercent, Math.min(maxPercent, value)));

  const subscribe = useCallback((notify: () => void) => rolling.on('change', notify), [rolling]);
  const isRolling = useSyncExternalStore(subscribe, () => !reducedMotion && rolling.get() !== percent);

  useLayoutEffect(() => {
    if (reducedMotion) rolling.jump(percent);
    else rolling.set(percent);
  }, [percent, reducedMotion, rolling]);

  return <span className="navigation-readout" aria-hidden="true">
    <span className="navigation-digits">
      {isRolling && percent <= maxPercent
        ? digitPlaces.map(place => <ZoomDigit key={place} place={place} position={position} />)
        : percent}
    </span>
    <span className="navigation-percent-sign">%</span>
  </span>;
}

function ZoomPercentage({ percent, maxZoom, reducedMotion, onChange }: {
  maxZoom: number;
  percent: number;
  reducedMotion: boolean;
  onChange: (zoom: number) => void;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const initialValue = useRef('');
  const restoreFocus = useRef(false);
  const input = useRef<HTMLInputElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const focusBridge = useRef<HTMLDivElement>(null);
  const editing = draft !== null;

  useLayoutEffect(() => {
    if (editing) {
      input.current?.focus({ preventScroll: true });
      input.current?.select();
    } else if (restoreFocus.current) {
      restoreFocus.current = false;
      trigger.current?.focus({ preventScroll: true });
    }
  }, [editing]);

  const finishEditing = (value: string, cancelled = false) => {
    setDraft(null);
    if (cancelled) return;
    const match = /^(\d+)\s*%?$/.exec(value.normalize('NFKC').trim());
    if (!match || match[1] === initialValue.current) return;
    const number = Number(match[1]);
    if (Number.isFinite(number)) onChange(number / 100);
  };

  return <div ref={focusBridge} className="navigation-zoom-control" tabIndex={-1}>
    {draft === null ? <button type="button" className="navigation-percentage" ref={trigger}
      aria-label={`编辑缩放比例，当前 ${percent}%`} title="编辑缩放比例" onClick={() => {
        focusBridge.current?.focus({ preventScroll: true });
        initialValue.current = String(percent);
        setDraft(initialValue.current);
      }}>
      <ZoomReadout percent={percent} reducedMotion={reducedMotion} />
    </button> : <div className="navigation-percentage navigation-percentage-editor">
      <input ref={input} type="text" inputMode="numeric" enterKeyHint="done" autoComplete="off" aria-label={`缩放比例（${minPercent}% 至 ${Math.round(maxZoom * 100)}%）`}
        value={draft} style={{ width: `${Math.max(1, Math.min(4, draft.length))}ch` }}
        onChange={event => setDraft(event.currentTarget.value)}
        onBlur={event => {
          if (!restoreFocus.current) finishEditing(event.currentTarget.value);
        }}
        onKeyDown={event => {
          event.stopPropagation();
          if (event.nativeEvent.isComposing || (event.key !== 'Enter' && event.key !== 'Escape')) return;
          event.preventDefault();
          restoreFocus.current = true;
          // Keep focus inside the floating controls while input becomes a button.
          // Otherwise :focus-within can hide the new trigger before it can focus.
          focusBridge.current?.focus({ preventScroll: true });
          finishEditing(event.currentTarget.value, event.key === 'Escape');
        }} />
      {!/[%％]\s*$/.test(draft) && <span aria-hidden="true">%</span>}
    </div>}
  </div>;
}

export function CanvasNavigation({ pendingZoom, academy }: { academy?: ReactNode; pendingZoom: MutableRefObject<ZoomTarget | null> }) {
  const [mapOpen, setMapOpen] = useState(false);
  const reducedMotion = useSyncExternalStore(subscribeReducedMotion, getReducedMotion);
  const zoom = useStore(state => state.transform[2]);
  const maxZoom = useStore(state => state.maxZoom);
  const { getZoom, zoomTo } = useReactFlow();
  const mapId = useId();
  const mapTrigger = useRef<HTMLButtonElement>(null);
  const percent = Math.round(zoom * 100);
  const zoomMotion = { duration: reducedMotion ? 0 : 220, ease: zoomEase };

  const changeZoom = (value: number) => {
    const target = { value: Math.min(maxZoom, Math.max(canvasMinZoom, value)) };
    pendingZoom.current = target;
    void zoomTo(target.value, zoomMotion).then(() => {
      if (pendingZoom.current === target) pendingZoom.current = null;
    });
  };

  const stepZoom = (factor: number) => changeZoom((pendingZoom.current?.value ?? getZoom()) * factor);

  return <Panel position="bottom-left" className="canvas-navigation nodrag nopan nowheel" data-map-open={mapOpen}
    style={minimapLayout} onKeyDown={event => {
      if (event.key !== 'Escape' || !mapOpen) return;
      event.stopPropagation();
      setMapOpen(false);
      mapTrigger.current?.focus({ preventScroll: true });
    }}>
    <div className="navigation-toolbar" role="group" aria-label="画布缩放和小地图">
      <button type="button" title="缩小" aria-label="缩小" disabled={zoom <= canvasMinZoom} onClick={() => stepZoom(1 / zoomStep)}>
        <HugeiconsIcon icon={MinusSignIcon} size={16} aria-hidden="true" />
      </button>
      <ZoomPercentage maxZoom={maxZoom} percent={percent} reducedMotion={reducedMotion} onChange={changeZoom} />
      <button type="button" title="放大" aria-label="放大" disabled={zoom >= maxZoom} onClick={() => stepZoom(zoomStep)}>
        <HugeiconsIcon icon={PlusSignIcon} size={16} aria-hidden="true" />
      </button>
      <span className="navigation-divider" aria-hidden="true" />
      <button type="button" ref={mapTrigger} title={mapOpen ? '收起小地图' : '展开小地图'}
        aria-label={mapOpen ? '收起小地图' : '展开小地图'} aria-expanded={mapOpen} aria-controls={mapId}
        onClick={event => {
          setMapOpen(open => !open);
          // Pointer users reveal the floating toolbar by hovering the map;
          // keyboard users retain focus so its controls remain reachable.
          if (event.detail > 0) event.currentTarget.blur();
        }}>
        <HugeiconsIcon icon={MapIcon} size={17} aria-hidden="true" />
      </button>
    </div>
    <div className="navigation-extras"><ApimartBalance />{academy}</div>
    <div className="navigation-map-reveal" id={mapId} aria-hidden={!mapOpen}
      onPointerDownCapture={() => { pendingZoom.current = null; }}
      onWheelCapture={() => { pendingZoom.current = null; }}>
      <div className="navigation-map">
        <CanvasMinimap motion={{ ...zoomMotion, duration: mapOpen ? zoomMotion.duration : 0 }}
          minZoom={canvasMinZoom} maxZoom={maxZoom} />
      </div>
    </div>
  </Panel>;
}
