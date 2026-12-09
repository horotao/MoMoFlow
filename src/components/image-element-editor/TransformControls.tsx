import { useRef } from 'react';
import type { CSSProperties, PointerEvent } from 'react';
import type { Box } from './detection';
import { transform, type Corner } from './transform';

export function TransformControls({ index, style, box, original, onChange, disabled, onCommit, onAbort }: {
  index: number; style: CSSProperties; box: Box; original: Box; onChange: (b: Box) => void; disabled: boolean; onCommit: (b: Box) => void; onAbort: () => void;
}) {
  const gesture = useRef<{ x: number; y: number; w: number; h: number; start: Box; corner?: Corner; id: number; moved?: boolean } | null>(null);
  function begin(e: PointerEvent<HTMLDivElement>) {
    if (gesture.current || disabled || e.button || e.metaKey || e.ctrlKey) return;
    const r = e.currentTarget.parentElement!.getBoundingClientRect();
    const corner = (e.target as HTMLElement).dataset.corner as Corner | undefined;
    gesture.current = { x: e.clientX, y: e.clientY, w: r.width, h: r.height, start: box, corner, id: e.pointerId };
    e.currentTarget.setPointerCapture(e.pointerId);
  }
  function move(e: PointerEvent<HTMLDivElement>) {
    const g = gesture.current;
    if (!g || g.id !== e.pointerId) return;
    const dx = e.clientX-g.x, dy = e.clientY-g.y;
    if (!g.moved && Math.hypot(dx,dy) < 3) return;
    g.moved = true;
    onChange(transform(g.start, dx/g.w*1000, dy/g.h*1000, g.corner));
  }
  return <div data-box-index={index} data-moved={box !== original || undefined} className="box-transform nodrag nopan" style={style} role="group" aria-label={original.label + '目标框'}
    onPointerDown={begin} onPointerMove={move} onPointerUp={e=>{
      const g=gesture.current;
      if (!g || g.id!==e.pointerId) return;
      gesture.current=null;
      if (g.moved) onCommit(transform(g.start,(e.clientX-g.x)/g.w*1000,(e.clientY-g.y)/g.h*1000,g.corner));
    }}
    onLostPointerCapture={e=>{ if (gesture.current?.id===e.pointerId) { gesture.current=null; onAbort(); } }}
    onPointerCancel={e=>{ if (gesture.current?.id===e.pointerId) { gesture.current=null; onAbort(); } }}>
    {(['nw','ne','sw','se'] as const).map(c => <i key={c} data-corner={c} />)}
  </div>;
}
