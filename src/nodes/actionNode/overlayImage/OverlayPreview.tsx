import { useStore } from '@xyflow/react';
import { useContext, useLayoutEffect, useRef, useState, type CSSProperties, type PointerEvent } from 'react';
import { CanvasHistoryContext } from '../../../components/useCanvasHistory';
import type { FileAsset } from '../../types';
import { previewHeight, previewWidth } from '../shared/geometry';
import { useActionImage } from '../shared/image';
import { drawOverlay } from './render';
import type { Overlay, Point } from './settings';
import { handles, radians, transformOverlay, type Gesture } from './transform';
import './overlay.css';

type Drag = { id: number; gesture: Gesture; from: Point; start: Overlay };
function resizeCursor(x: number, y: number, rotation: number) {
  const direction = Math.round((Math.atan2(y, x) * 180 / Math.PI + rotation) / 45);
  return ['ew', 'nwse', 'ns', 'nesw'][(direction + 8) % 4] + '-resize';
}

function TransformBox({ settings, change, ratio }: { settings: Overlay; change: (next: Overlay) => void; ratio: number }) {
  const zoom = useStore(state => state.transform[2]);
  const history = useContext(CanvasHistoryContext);
  const drag = useRef<Drag>();
  const rotationGrip = useRef<HTMLSpanElement>(null);
  const [grip, setGrip] = useState({ offset: 0, radius: 0 });
  useLayoutEffect(() => {
    const style = getComputedStyle(rotationGrip.current!);
    setGrip({
      offset: parseFloat(style.getPropertyValue('--action-transform-rotation-offset')),
      radius: parseFloat(style.getPropertyValue('--action-transform-hit-size')) / 2,
    });
  }, []);
  const { center, size, rotation } = settings;
  // Keep the rotation grip reachable when the layer fills the preview.
  const width = Math.min(previewWidth, previewHeight * ratio) * zoom, height = width / ratio;
  const distance = size.y * height / 2 + grip.offset;
  const gripX = (center.x - 0.5) * width + Math.sin(radians(rotation)) * distance;
  const gripY = (center.y - 0.5) * height - Math.cos(radians(rotation)) * distance;
  const insetGrip = Math.abs(gripX) + grip.radius > previewWidth * zoom / 2
    || Math.abs(gripY) + grip.radius > previewHeight * zoom / 2;
  const local = (e: PointerEvent, rect: DOMRect) => ({ x: e.clientX - rect.left, y: e.clientY - rect.top });
  function begin(e: PointerEvent<HTMLDivElement>) {
    if (e.button !== 0 || !e.isPrimary || drag.current) return;
    const box = e.currentTarget;
    const gesture = (e.target as HTMLElement).dataset.gesture as Gesture | undefined;
    e.preventDefault();
    e.stopPropagation();
    box.setPointerCapture(e.pointerId);
    history.endEditGroup();
    drag.current = { id: e.pointerId, gesture: gesture ?? 'move', start: settings,
      from: local(e, box.parentElement!.getBoundingClientRect()) };
  }
  function move(e: PointerEvent<HTMLDivElement>) {
    const session = drag.current;
    if (!session || session.id !== e.pointerId) return;
    const rect = e.currentTarget.parentElement!.getBoundingClientRect();
    change(transformOverlay(session.start, session.gesture, session.from, local(e, rect), rect.width, rect.height));
  }
  return (
    <div className="overlay-transform" data-overlay-transform="" aria-hidden="true"
      style={{
        '--overlay-zoom': zoom,
        '--grip-limit': Math.min(width * size.x, height * size.y) / (2 * zoom) + 'px',
        left: center.x * 100 + '%', top: center.y * 100 + '%',
        width: size.x * 100 + '%', height: size.y * 100 + '%',
        transform: 'translate(-50%, -50%) rotate(' + rotation + 'deg)',
      } as CSSProperties}
      onPointerDown={begin} onPointerMove={move}
      onLostPointerCapture={e => {
        if (drag.current?.id === e.pointerId) drag.current = undefined;
      }}
    >
      {Object.entries(handles).map(([key, [x, y]]) => (
        <span key={key} data-gesture={key} style={{
          left: (x + 1) * 50 + '%', top: (y + 1) * 50 + '%',
          cursor: resizeCursor(x, y, rotation),
        }} />
      ))}
      <span ref={rotationGrip} data-gesture="rotate" data-inset={insetGrip || undefined} />
    </div>
  );
}

export function OverlayPreview({ base, layer, settings, active, report, change }: {
  base: FileAsset; layer: FileAsset; settings: Overlay; active: boolean;
  report: (message: string) => void; change: (next: Overlay) => void;
}) {
  const image = useActionImage(base, report);
  const foreground = useActionImage(layer, report);
  const canvas = useRef<HTMLCanvasElement>(null);
  useLayoutEffect(() => {
    if (!image || !foreground) return;
    const frame = requestAnimationFrame(() => {
      try {
        const out = canvas.current?.getContext('2d');
        if (!out) throw Error();
        drawOverlay(image, foreground, settings, out);
        report('');
      } catch {
        report('无法生成覆盖图片预览');
      }
    });
    return () => cancelAnimationFrame(frame);
  }, [image, foreground, settings, report]);
  if (!image || !foreground) return null;
  const ratio = image.naturalWidth / image.naturalHeight;
  const scale = Math.min(1, 1536 / Math.max(image.naturalWidth, image.naturalHeight));
  return (
    <div className="action-art overlay-art" style={{ aspectRatio: ratio, width: 'min(100%, ' + ratio * 100 + 'cqh)' }}>
      <canvas ref={canvas} aria-label="覆盖图片预览" width={Math.max(1, Math.round(image.naturalWidth * scale))}
        height={Math.max(1, Math.round(image.naturalHeight * scale))} />
      {active && <TransformBox ratio={ratio} settings={settings} change={change} />}
    </div>
  );
}
