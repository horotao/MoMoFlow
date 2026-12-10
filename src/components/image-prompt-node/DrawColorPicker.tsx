import { Pipette } from 'lucide-react';
import {
  AnimatePresence,
  arc,
  LayoutGroup,
  motion,
  useAnimate,
  useReducedMotion,
  useSpring,
  useTransform,
  useVelocity,
  type MotionValue,
  type Transition,
} from 'motion/react';
import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type MouseEvent,
  type PointerEvent,
  type ReactNode,
  type Ref,
  type RefObject,
} from 'react';
import {
  BLACK,
  clamp,
  formatHex,
  hslToHsv,
  hsvaToRgba,
  hsvToHsl,
  parseHex,
  rgbaToHsva,
  type Hsva,
  type Rgba,
} from '../../lib/color';
import { drawPaletteColors } from '../../nodes/imageDraw';
import './draw-color-picker.css';

const FORMATS = ['hex', 'rgb', 'hsl'] as const;
type ColorFormat = (typeof FORMATS)[number];

const EASE_OUT = [0.22, 1, 0.36, 1] as const;
const REF_MENU_TRANSITION: Transition = { duration: 0.15, ease: EASE_OUT };
const REF_MENU_EXIT: Transition = { duration: 0.12, ease: EASE_OUT };
const SPRING_GLIDE: Transition = { type: 'spring', stiffness: 700, damping: 50, mass: 0.5 };
const SPRING_LAYOUT: Transition = { type: 'spring', stiffness: 420, damping: 34, mass: 0.8 };
const SPRING_PRESS: Transition = { type: 'spring', stiffness: 520, damping: 32, mass: 0.6 };
const SPRING_SWAP: Transition = { type: 'spring', stiffness: 460, damping: 32, mass: 0.6 };
const MORPH: Transition = { type: 'spring', duration: 0.5, bounce: 0.2 };
const LOUPE_LIFT: Transition = { type: 'spring', stiffness: 520, damping: 24, mass: 0.6 };
const LOUPE_DROP: Transition = { duration: 0.12, ease: EASE_OUT };
const PRESET_HOP: Transition = {
  ...SPRING_LAYOUT,
  layout: { ...SPRING_LAYOUT, path: arc({ strength: -0.3 }) },
};

const LOUPE_TILT_INPUT = [-400, 400];
const LOUPE_TILT_DEGREES = [16, -16];
const PANEL_DELAY = 0.08;
const PANEL_STAGGER = 0.035;
const AREA_RADIUS = 12;
const REF_MENU_AREA_RADIUS = 8;
const CHIP_RADIUS = 10;

const CHECKERBOARD =
  'repeating-conic-gradient(#7c7b74 0% 25%, #b5b3ad 0% 50%) 0 0 / 8px 8px';

type EyeDropperConstructor = new () => { open: () => Promise<{ sRGBHex: string }> };

function useGlide(target: number) {
  const reduce = useReducedMotion();
  const spring = useSpring(target, SPRING_GLIDE);
  useEffect(() => {
    if (reduce) spring.jump(target);
    else spring.set(target);
  }, [reduce, spring, target]);
  return { spring, offset: useTransform(spring, n => `${n}%`) };
}

function useDrag(
  onPoint: (x: number, y: number) => void,
  disabled: boolean,
) {
  const railRef = useRef<HTMLDivElement>(null);
  const thumbRef = useRef<HTMLDivElement>(null);
  const draggingRef = useRef(false);
  const [dragging, setDragging] = useState(false);

  const point = (event: PointerEvent<HTMLDivElement>) => {
    const rect = railRef.current?.getBoundingClientRect();
    if (!rect || rect.width === 0 || rect.height === 0) return;
    onPoint(
      clamp((event.clientX - rect.left) / rect.width, 0, 1),
      clamp((event.clientY - rect.top) / rect.height, 0, 1),
    );
  };

  const end = (event: PointerEvent<HTMLDivElement>) => {
    if (!draggingRef.current) return;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    draggingRef.current = false;
    setDragging(false);
  };

  return {
    railRef,
    thumbRef,
    dragging,
    handlers: {
      onPointerDown: (event: PointerEvent<HTMLDivElement>) => {
        if (disabled || event.button !== 0) return;
        event.stopPropagation();
        event.preventDefault();
        draggingRef.current = true;
        setDragging(true);
        event.currentTarget.setPointerCapture(event.pointerId);
        thumbRef.current?.focus({ preventScroll: true });
        point(event);
      },
      onPointerMove: (event: PointerEvent<HTMLDivElement>) => {
        if (draggingRef.current) point(event);
      },
      onPointerUp: end,
      onPointerCancel: end,
    },
  };
}

function keyStep(event: KeyboardEvent, big: number): { axis: 'x' | 'y'; delta: number } | 'min' | 'max' | null {
  const step = event.shiftKey ? big : 1;
  switch (event.key) {
    case 'ArrowRight': return { axis: 'x', delta: step };
    case 'ArrowLeft': return { axis: 'x', delta: -step };
    case 'ArrowUp': return { axis: 'y', delta: step };
    case 'ArrowDown': return { axis: 'y', delta: -step };
    case 'PageUp': return { axis: 'y', delta: big };
    case 'PageDown': return { axis: 'y', delta: -big };
    case 'Home': return 'min';
    case 'End': return 'max';
    default: return null;
  }
}

function Thumb({
  thumbRef,
  dragging,
  color,
  glide,
  x,
  y,
  label,
  valueNow,
  valueMax,
  valueText,
  disabled,
  onKeyDown,
}: {
  thumbRef: RefObject<HTMLDivElement>;
  dragging: boolean;
  color: string;
  glide: MotionValue<number>;
  x: MotionValue<string>;
  y?: MotionValue<string>;
  label: string;
  valueNow: number;
  valueMax: number;
  valueText: string;
  disabled: boolean;
  onKeyDown: (event: KeyboardEvent<HTMLDivElement>) => void;
}) {
  const reduce = useReducedMotion();
  const velocity = useVelocity(glide);
  const tilt = useSpring(
    useTransform(velocity, LOUPE_TILT_INPUT, LOUPE_TILT_DEGREES, { clamp: true }),
    SPRING_PRESS,
  );
  const lifted = dragging && !reduce;

  return (
    <motion.div className="draw-cp-thumb-track" style={{ x, y }}>
      <div
        ref={thumbRef}
        role="slider"
        tabIndex={disabled ? -1 : 0}
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={valueMax}
        aria-valuenow={Math.round(valueNow)}
        aria-valuetext={valueText}
        aria-disabled={disabled || undefined}
        onKeyDown={onKeyDown}
        className={`draw-cp-thumb${y ? ' is-2d' : ''}`}
      >
        <motion.span
          aria-hidden="true"
          animate={{ scale: lifted ? 0.78 : 1 }}
          transition={SPRING_PRESS}
          className="draw-cp-thumb-dot"
          style={{ backgroundColor: color }}
        />
        <AnimatePresence>
          {lifted && (
            <motion.span
              aria-hidden="true"
              className="draw-cp-loupe"
              style={{ rotate: tilt, originX: 0.5, originY: 1.3 }}
              initial={{ opacity: 0, scale: 0.3, y: 16 }}
              animate={{ opacity: 1, scale: 1, y: 0, transition: LOUPE_LIFT }}
              exit={{ opacity: 0, scale: 0.3, y: 16, transition: LOUPE_DROP }}
            >
              <span className="draw-cp-loupe-drop" style={{ background: CHECKERBOARD }}>
                <span className="draw-cp-loupe-fill" style={{ background: color }} />
              </span>
            </motion.span>
          )}
        </AnimatePresence>
      </div>
    </motion.div>
  );
}

function ChannelSlider({
  value,
  max,
  onValue,
  label,
  valueText,
  background,
  thumbColor,
  disabled,
}: {
  value: number;
  max: number;
  onValue: (next: number) => void;
  label: string;
  valueText: string;
  background: string;
  thumbColor: string;
  disabled: boolean;
}) {
  const { railRef, thumbRef, dragging, handlers } = useDrag(x => onValue(x * max), disabled);
  const x = useGlide((value / max) * 100);

  return (
    <div
      {...handlers}
      className="draw-cp-slider"
      data-disabled={disabled || undefined}
      style={{ background }}
    >
      <div aria-hidden="true" className="draw-cp-slider-ring" />
      <div ref={railRef} className="draw-cp-slider-rail">
        <Thumb
          thumbRef={thumbRef}
          dragging={dragging}
          color={thumbColor}
          glide={x.spring}
          x={x.offset}
          label={label}
          valueNow={value}
          valueMax={max}
          valueText={valueText}
          disabled={disabled}
          onKeyDown={event => {
            if (disabled) return;
            const step = keyStep(event, 10);
            if (!step) return;
            event.preventDefault();
            event.stopPropagation();
            if (step === 'min') onValue(0);
            else if (step === 'max') onValue(max);
            else onValue(Math.round(value) + step.delta);
          }}
        />
      </div>
    </div>
  );
}

function HexInput({
  hsva,
  hex,
  disabled,
  showAlpha,
  onUpdate,
  onSubmitHex,
}: {
  hsva: Hsva;
  hex: string;
  disabled: boolean;
  showAlpha: boolean;
  onUpdate: (next: Hsva) => void;
  onSubmitHex?: (hex: string) => void;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const [scope, animate] = useAnimate<HTMLDivElement>();
  const reduce = useReducedMotion();

  const shake = () => {
    if (reduce || !scope.current) return;
    void animate(scope.current, { x: [0, -5, 5, -3, 3, 0] }, { duration: 0.3 });
  };

  const settle = (): string | null => {
    if (draft === null) return hex.toUpperCase();
    const parsed = parseHex(draft);
    setDraft(null);
    if (!parsed) {
      shake();
      return null;
    }
    const normalized = showAlpha ? parsed : { ...parsed, a: 1 };
    onUpdate(rgbaToHsva(normalized, hsva));
    return formatHex(normalized).toUpperCase();
  };

  return (
    <div ref={scope} className="draw-cp-hex-wrap">
      <span aria-hidden="true" className="draw-cp-hex-prefix">#</span>
      <input
        type="text"
        inputMode="text"
        autoComplete="off"
        spellCheck={false}
        maxLength={showAlpha ? 9 : 7}
        disabled={disabled}
        aria-label="HEX 颜色值"
        data-editing-draft={draft !== null ? 'true' : undefined}
        value={draft ?? hex.slice(1).toUpperCase()}
        onChange={event => {
          const next = event.target.value.replace(/^#/, '');
          setDraft(next);
          if (next.length === 6 || (showAlpha && next.length === 8)) {
            const parsed = parseHex(next);
            if (parsed) {
              onUpdate(rgbaToHsva(showAlpha ? parsed : { ...parsed, a: 1 }, hsva));
            }
          }
        }}
        onBlur={() => { settle(); }}
        onKeyDown={event => {
          event.stopPropagation();
          if (event.key === 'Enter') {
            event.preventDefault();
            const settled = settle();
            if (settled && onSubmitHex) onSubmitHex(settled);
          } else if (event.key === 'Escape' && draft !== null) {
            event.preventDefault();
            setDraft(null);
          }
        }}
        className="draw-cp-field draw-cp-hex-input"
      />
    </div>
  );
}

type ChannelSpec = { key: string; short: string; name: string; max: number; value: number; set: (n: number) => Hsva };

function ChannelField({
  spec,
  disabled,
  onUpdate,
}: {
  spec: ChannelSpec;
  disabled: boolean;
  onUpdate: (next: Hsva) => void;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const shown = Math.round(spec.value);

  return (
    <label className="draw-cp-channel">
      <input
        type="text"
        inputMode="numeric"
        autoComplete="off"
        disabled={disabled}
        aria-label={spec.name}
        value={draft ?? String(shown)}
        onChange={event => {
          const next = event.target.value.replace(/[^\d]/g, '').slice(0, 3);
          setDraft(next);
          if (next !== '') onUpdate(spec.set(clamp(Number(next), 0, spec.max)));
        }}
        onBlur={() => setDraft(null)}
        onKeyDown={event => {
          event.stopPropagation();
          const delta = event.key === 'ArrowUp' ? 1 : event.key === 'ArrowDown' ? -1 : 0;
          if (delta) {
            event.preventDefault();
            setDraft(null);
            onUpdate(spec.set(clamp(shown + delta * (event.shiftKey ? 10 : 1), 0, spec.max)));
          } else if (event.key === 'Enter') {
            event.preventDefault();
            setDraft(null);
          }
        }}
        className="draw-cp-field draw-cp-channel-input"
      />
      <span aria-hidden="true" className="draw-cp-channel-label">{spec.short}</span>
    </label>
  );
}

function ColorPickerTriggerSwatch({
  color,
  open,
  layoutId,
  className,
}: {
  color: string;
  open: boolean;
  layoutId?: string;
  className?: string;
}) {
  return (
    <span aria-hidden="true" className={className ? `draw-cp-socket ${className}` : 'draw-cp-socket'}>
      <span className="draw-cp-socket-dash" />
      {!open && (
        <motion.span
          layoutId={layoutId}
          transition={MORPH}
          className="draw-cp-chip"
          style={{ borderRadius: CHIP_RADIUS, background: CHECKERBOARD }}
        >
          <span
            className="draw-cp-chip-fill"
            style={{ backgroundColor: color, borderRadius: CHIP_RADIUS }}
          />
        </motion.span>
      )}
    </span>
  );
}

export interface ColorPickerPanelProps {
  id: string;
  value: string;
  onValueChange: (hex: string) => void;
  disabled?: boolean;
  showAlpha?: boolean;
  appearance?: 'draw' | 'ref-menu';
  morphLayoutId?: string;
  morphDependency?: unknown;
  portal?: boolean;
  className?: string;
  style?: CSSProperties;
  panelRef?: Ref<HTMLDivElement>;
  onSubmitHex?: (hex: string) => void;
  footer?: (hex: string) => ReactNode;
  onKeyDown?: (event: KeyboardEvent<HTMLDivElement>) => void;
  onClick?: (event: MouseEvent<HTMLDivElement>) => void;
  onDoubleClick?: (event: MouseEvent<HTMLDivElement>) => void;
}

export function ColorPickerPanel({
  id,
  value,
  onValueChange,
  disabled = false,
  showAlpha = true,
  appearance = 'draw',
  morphLayoutId,
  morphDependency,
  portal = false,
  className,
  style,
  panelRef,
  onSubmitHex,
  footer,
  onKeyDown,
  onClick,
  onDoubleClick,
}: ColorPickerPanelProps) {
  const reduce = useReducedMotion();
  const [format, setFormat] = useState<ColorFormat>('hex');
  const [EyeDropperCtor, setEyeDropperCtor] = useState<EyeDropperConstructor | null>(null);

  useEffect(() => {
    const ctor = (window as Window & { EyeDropper?: EyeDropperConstructor }).EyeDropper;
    if (ctor) setEyeDropperCtor(() => ctor);
  }, []);

  const parseValue = (input: string) => {
    const parsed = parseHex(input);
    if (!parsed) return null;
    return showAlpha ? parsed : { ...parsed, a: 1 };
  };

  const [state, setState] = useState(() => ({
    source: value,
    hsva: rgbaToHsva(parseValue(value) ?? BLACK),
  }));

  let hsva = state.hsva;
  if (value !== state.source) {
    const parsed = parseValue(value);
    hsva = parsed ? rgbaToHsva(parsed, state.hsva) : state.hsva;
    setState({ source: value, hsva });
  }

  const effectiveHsva: Hsva = showAlpha ? hsva : { ...hsva, a: 1 };
  const rgba = hsvaToRgba(effectiveHsva);
  const hex = formatHex(rgba);
  const hexRef = useRef(hex);
  useLayoutEffect(() => {
    hexRef.current = hex;
  }, [hex]);

  const update = (next: Hsva) => {
    const clean: Hsva = {
      h: clamp(next.h, 0, 360),
      s: clamp(next.s, 0, 100),
      v: clamp(next.v, 0, 100),
      a: showAlpha ? clamp(next.a, 0, 1) : 1,
    };
    const nextHex = formatHex(hsvaToRgba(clean));
    const changed = nextHex !== hexRef.current;
    hexRef.current = nextHex;
    setState({ source: nextHex, hsva: clean });
    if (changed) onValueChange(nextHex);
  };

  const areaDrag = useDrag(
    (x, y) => update({ ...effectiveHsva, s: x * 100, v: (1 - y) * 100 }),
    disabled,
  );
  const areaX = useGlide(effectiveHsva.s);
  const areaY = useGlide(100 - effectiveHsva.v);
  const rgb = `${rgba.r} ${rgba.g} ${rgba.b}`;
  const rgbColor = `rgb(${rgb})`;
  const nextFormat = FORMATS[(FORMATS.indexOf(format) + 1) % FORMATS.length];
  const isRefMenu = appearance === 'ref-menu';
  const morphing = !isRefMenu && Boolean(morphLayoutId) && !reduce;
  const areaRadius = isRefMenu ? REF_MENU_AREA_RADIUS : AREA_RADIUS;

  const fromRgb = (patch: Partial<Rgba>) => rgbaToHsva({ ...rgba, ...patch }, effectiveHsva);
  let channelSpecs: ChannelSpec[] = [];
  if (format === 'hsl') {
    const hsl = hsvToHsl(effectiveHsva);
    channelSpecs = [
      { key: 'h', short: 'H', name: '色相', max: 360, value: hsl.h, set: n => hslToHsv(n, hsl.s, hsl.l, effectiveHsva, effectiveHsva.a) },
      { key: 's', short: 'S', name: '饱和度', max: 100, value: hsl.s, set: n => hslToHsv(hsl.h, n, hsl.l, effectiveHsva, effectiveHsva.a) },
      { key: 'l', short: 'L', name: '亮度', max: 100, value: hsl.l, set: n => hslToHsv(hsl.h, hsl.s, n, effectiveHsva, effectiveHsva.a) },
      ...(showAlpha
        ? [{ key: 'a', short: 'A', name: '不透明度', max: 100, value: effectiveHsva.a * 100, set: (n: number) => ({ ...effectiveHsva, a: n / 100 }) }]
        : []),
    ];
  } else if (format === 'rgb') {
    channelSpecs = [
      { key: 'r', short: 'R', name: '红', max: 255, value: rgba.r, set: n => fromRgb({ r: n }) },
      { key: 'g', short: 'G', name: '绿', max: 255, value: rgba.g, set: n => fromRgb({ g: n }) },
      { key: 'b', short: 'B', name: '蓝', max: 255, value: rgba.b, set: n => fromRgb({ b: n }) },
      ...(showAlpha
        ? [{ key: 'a', short: 'A', name: '不透明度', max: 100, value: effectiveHsva.a * 100, set: (n: number) => ({ ...effectiveHsva, a: n / 100 }) }]
        : []),
    ];
  }

  const baseDelay = morphing ? PANEL_DELAY : 0.02;
  const rowMotion = (index: number) => (isRefMenu ? {} : {
    initial: reduce ? { opacity: 0 } : { opacity: 0, y: -6, filter: 'blur(4px)' },
    animate: { opacity: 1, y: 0, filter: 'blur(0px)' },
    exit: reduce ? { opacity: 0, transition: { duration: 0.1 } } : { opacity: 0, y: -4, filter: 'blur(3px)', transition: { duration: 0.12, ease: EASE_OUT } },
    transition: reduce ? { duration: 0 } : { ...SPRING_LAYOUT, delay: baseDelay + index * PANEL_STAGGER },
  });

  const popoverClassName = [
    'draw-cp-popover nodrag nopan nowheel',
    portal ? 'is-portal' : '',
    isRefMenu ? 'is-ref-menu' : '',
    className ?? '',
  ].filter(Boolean).join(' ');

  const upperHex = hex.toUpperCase();
  const content = (
    <>
      <motion.div
        {...areaDrag.handlers}
        ref={areaDrag.railRef}
        layoutId={morphing ? morphLayoutId : undefined}
        layoutDependency={morphing ? morphDependency : undefined}
        initial={morphing || isRefMenu ? undefined : reduce ? { opacity: 0 } : { opacity: 0, scale: 0.97 }}
        animate={morphing || isRefMenu ? undefined : { opacity: 1, scale: 1 }}
        exit={morphing || isRefMenu ? undefined : reduce ? { opacity: 0, transition: { duration: 0.1 } } : { opacity: 0, scale: 0.97, transition: { duration: 0.12, ease: EASE_OUT } }}
        transition={morphing ? MORPH : reduce || isRefMenu ? { duration: 0 } : SPRING_LAYOUT}
        className="draw-cp-area"
        data-disabled={disabled || undefined}
        style={{
          borderRadius: areaRadius,
          background: `linear-gradient(to top, #000, transparent), linear-gradient(to right, #fff, hsl(${effectiveHsva.h} 100% 50%))`,
        }}
      >
        {morphing && (
          <motion.div
            aria-hidden="true"
            className="draw-cp-area-dissolve"
            style={{ backgroundColor: hex }}
            initial={{ opacity: 1 }}
            animate={{ opacity: 0 }}
            transition={{ duration: 0.36, ease: EASE_OUT, delay: 0.06 }}
          />
        )}
        <div aria-hidden="true" className="draw-cp-area-ring" />
        <motion.div
          className="draw-cp-area-thumb-layer"
          initial={morphing ? { opacity: 0 } : false}
          animate={{ opacity: 1 }}
          exit={isRefMenu ? undefined : { opacity: 0, transition: { duration: 0.08 } }}
          transition={isRefMenu ? { duration: 0 } : { duration: 0.2, delay: morphing ? 0.2 : 0 }}
        >
          <Thumb
            thumbRef={areaDrag.thumbRef}
            dragging={areaDrag.dragging}
            color={rgbColor}
            glide={areaX.spring}
            x={areaX.offset}
            y={areaY.offset}
            label="饱和度与明度"
            valueNow={effectiveHsva.s}
            valueMax={100}
            valueText={`饱和度 ${Math.round(effectiveHsva.s)}%，明度 ${Math.round(effectiveHsva.v)}%`}
            disabled={disabled}
            onKeyDown={event => {
              if (disabled) return;
              const step = keyStep(event, 10);
              if (!step) return;
              event.preventDefault();
              event.stopPropagation();
              if (step === 'min') update({ ...effectiveHsva, s: 0 });
              else if (step === 'max') update({ ...effectiveHsva, s: 100 });
              else if (step.axis === 'x') update({ ...effectiveHsva, s: effectiveHsva.s + step.delta });
              else update({ ...effectiveHsva, v: effectiveHsva.v + step.delta });
            }}
          />
        </motion.div>
      </motion.div>

      <motion.div className="draw-cp-sliders-row" {...rowMotion(0)}>
        {EyeDropperCtor && (
          <motion.button
            type="button"
            disabled={disabled}
            aria-label="吸管取色"
            title="吸管取色"
            whileTap={reduce || disabled || isRefMenu ? undefined : { scale: 0.92 }}
            transition={SPRING_PRESS}
            className="draw-cp-eyedropper"
            onClick={async () => {
              try {
                const { sRGBHex } = await new EyeDropperCtor().open();
                const parsed = parseHex(sRGBHex);
                if (parsed) update(rgbaToHsva({ ...parsed, a: showAlpha ? effectiveHsva.a : 1 }, effectiveHsva));
              } catch {
                // Dismissed by user.
              }
            }}
          >
            <Pipette size={isRefMenu ? 13 : 15} aria-hidden="true" />
          </motion.button>
        )}
        <div className="draw-cp-sliders-col">
          <ChannelSlider
            value={effectiveHsva.h}
            max={360}
            onValue={next => update({ ...effectiveHsva, h: next })}
            label="色相"
            valueText={`${Math.round(effectiveHsva.h)}°`}
            background="linear-gradient(to right, #f00 0%, #ff0 17%, #0f0 33%, #0ff 50%, #00f 67%, #f0f 83%, #f00 100%)"
            thumbColor={`hsl(${effectiveHsva.h} 100% 50%)`}
            disabled={disabled}
          />
          {showAlpha && (
            <ChannelSlider
              value={effectiveHsva.a * 100}
              max={100}
              onValue={next => update({ ...effectiveHsva, a: Math.round(next) / 100 })}
              label="不透明度"
              valueText={`${Math.round(effectiveHsva.a * 100)}%`}
              background={`linear-gradient(to right, rgb(${rgb} / 0), rgb(${rgb})), ${CHECKERBOARD}`}
              thumbColor={`rgb(${rgb} / ${effectiveHsva.a})`}
              disabled={disabled}
            />
          )}
        </div>
      </motion.div>

      <motion.div className="draw-cp-inputs-row" {...rowMotion(1)}>
        <button
          type="button"
          className="draw-cp-format-btn"
          aria-label={`当前格式 ${format.toUpperCase()}，点击切换为 ${nextFormat.toUpperCase()}`}
          disabled={disabled}
          onClick={() => setFormat(nextFormat)}
        >
          <AnimatePresence mode="popLayout" initial={false}>
            <motion.span
              key={format}
              initial={{ opacity: 0, y: reduce || isRefMenu ? 0 : 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: reduce || isRefMenu ? 0 : -10 }}
              transition={isRefMenu ? REF_MENU_TRANSITION : SPRING_SWAP}
            >
              {format.toUpperCase()}
            </motion.span>
          </AnimatePresence>
        </button>

        {format === 'hex' ? (
          <>
            <HexInput
              hsva={effectiveHsva}
              hex={hex}
              disabled={disabled}
              showAlpha={showAlpha}
              onUpdate={update}
              onSubmitHex={onSubmitHex}
            />
            <span aria-hidden="true" className="draw-cp-live-swatch" style={{ background: CHECKERBOARD }}>
              <span className="draw-cp-live-swatch-fill" style={{ backgroundColor: hex }} />
            </span>
          </>
        ) : (
          <div className="draw-cp-channels">
            {channelSpecs.map(spec => (
              <ChannelField key={`${format}-${spec.key}`} spec={spec} disabled={disabled} onUpdate={update} />
            ))}
          </div>
        )}
      </motion.div>

      <motion.div className="draw-cp-presets" role="group" aria-label="预设颜色" {...rowMotion(2)}>
        <LayoutGroup id={`${id}-presets`}>
          {drawPaletteColors.map(preset => {
            const parsed = parseHex(preset.value);
            const normalized = parsed ? formatHex(showAlpha ? parsed : { ...parsed, a: 1 }) : preset.value;
            const selected = normalized === hex;
            return (
              <motion.button
                key={preset.id}
                type="button"
                disabled={disabled}
                aria-label={preset.label}
                aria-pressed={selected}
                title={preset.label}
                whileTap={reduce || disabled || isRefMenu ? undefined : { scale: 0.88 }}
                transition={SPRING_PRESS}
                className="draw-cp-preset"
                onClick={() => {
                  if (parsed) update(rgbaToHsva(showAlpha ? parsed : { ...parsed, a: 1 }, effectiveHsva));
                }}
              >
                {selected && (
                  <motion.span
                    aria-hidden="true"
                    layoutId={reduce ? undefined : 'draw-color-picker-preset'}
                    initial={false}
                    transition={isRefMenu ? REF_MENU_TRANSITION : PRESET_HOP}
                    className="draw-cp-preset-ring"
                  />
                )}
                <span aria-hidden="true" className="draw-cp-preset-bg" style={{ background: CHECKERBOARD }}>
                  <span className="draw-cp-preset-fill" style={{ backgroundColor: normalized }} />
                </span>
              </motion.button>
            );
          })}
        </LayoutGroup>
      </motion.div>

      {footer && (
        <motion.div className="draw-cp-footer" {...rowMotion(3)}>
          {footer(upperHex)}
        </motion.div>
      )}
    </>
  );

  if (isRefMenu) {
    return (
      <motion.div
        ref={panelRef}
        id={id}
        role="dialog"
        aria-label="颜色色板"
        className={popoverClassName}
        style={style}
        initial={reduce ? { opacity: 0 } : { opacity: 0, scale: 0.97 }}
        animate={{ opacity: 1, scale: 1 }}
        exit={reduce ? { opacity: 0, transition: { duration: 0.1 } } : { opacity: 0, scale: 0.97, transition: REF_MENU_EXIT }}
        transition={reduce ? { duration: 0 } : REF_MENU_TRANSITION}
        onPointerDown={event => event.stopPropagation()}
        onWheel={event => event.stopPropagation()}
        onClick={onClick}
        onDoubleClick={onDoubleClick}
        onKeyDown={onKeyDown}
      >
        <div className="draw-cp-body">{content}</div>
      </motion.div>
    );
  }

  return (
    <div
      ref={panelRef}
      id={id}
      role="dialog"
      aria-label="颜色色板"
      className={popoverClassName}
      style={style}
      onPointerDown={event => event.stopPropagation()}
      onWheel={event => event.stopPropagation()}
      onClick={onClick}
      onDoubleClick={onDoubleClick}
      onKeyDown={onKeyDown}
    >
      <motion.div
        aria-hidden="true"
        className="draw-cp-panel-bg"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1, transition: reduce ? { duration: 0 } : { duration: 0.16, ease: EASE_OUT, delay: morphing ? 0.08 : 0 } }}
        exit={{ opacity: 0, transition: { duration: 0.14, ease: EASE_OUT } }}
      />
      {content}
    </div>
  );
}

export function DrawColorPicker({
  value,
  onValueChange,
  open,
  onOpenChange,
  disabled = false,
}: {
  value: string;
  onValueChange: (hex: string) => void;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  disabled?: boolean;
}) {
  const id = useId();
  const reduce = useReducedMotion();
  const displayHex = formatHex(parseHex(value) ?? BLACK);
  const morphLayoutId = reduce ? undefined : `${id}-chip`;

  return (
    <div className="draw-cp-root">
      <button
        type="button"
        className="image-draw-tool-btn draw-cp-trigger"
        aria-label="选择颜色"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open ? `${id}-panel` : undefined}
        title={`颜色 ${displayHex.toUpperCase()}`}
        disabled={disabled}
        onClick={() => onOpenChange(!open)}
      >
        <ColorPickerTriggerSwatch color={displayHex} open={open} layoutId={morphLayoutId} />
      </button>

      <AnimatePresence>
        {open && (
          <ColorPickerPanel
            id={`${id}-panel`}
            value={value}
            onValueChange={onValueChange}
            disabled={disabled}
            morphLayoutId={morphLayoutId}
            morphDependency={open}
          />
        )}
      </AnimatePresence>
    </div>
  );
}
