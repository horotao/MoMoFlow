import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ElementEditPrompt } from './ElementEditPrompt';
import type { FileAsset } from '../../nodes/types';
import type { Box } from './detection';
import { MoveTrail } from './MoveTrail';
import { TransformControls } from './TransformControls';
import { coords, elementEdits, placement, selectBox, type Edit } from './transform';
import './hover-boxes.css';

export function HoverBoxes({ asset, boxes, scanning, apply }: { asset: FileAsset; boxes: Box[]; scanning: boolean; apply: (edits: Edit[], prompt: string) => Promise<void> }) {
  const overlay = useRef<HTMLDivElement>(null);
  const form = useRef<HTMLFormElement>(null);
  const [host,setHost] = useState<HTMLElement | null>(null);
  const [text,setText] = useState('');
  useLayoutEffect(()=>{ setHost(overlay.current?.closest('section') ?? null); },[]);
  const plane = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState<Box>();
  const [selected, setSelected] = useState<Box[]>([]);
  const [moves, setMoves] = useState(new Map<Box, Box>());
  const [draft, setDraft] = useState<{ source: Box; target: Box }>();
  const queued = new Map(moves);
  for (const box of selected) if (!queued.has(box)) queued.set(box,box);
  const targets = new Map(moves);
  function place(map: Map<Box, Box>, source: Box, target: Box) {
    if (coords(source).every((v,i)=>v===coords(target)[i])) map.delete(source);
    else map.set(source,target);
  }
  if (draft) place(targets,draft.source,draft.target);
  const [dimensions, setDimensions] = useState([0,0]);
  function commit(source: Box, target: Box) {
    setMoves(old=>{ const next=new Map(old); place(next,source,target); return next; });
    setDraft(undefined);
    setActive(undefined);
  }
  function discard(box: Box) {
    setMoves(old=>{ const next=new Map(old); next.delete(box); return next; });
    setDraft(undefined);
    setSelected(old=>old.filter(item=>item!==box));
  }
  const [busy, setBusy] = useState(false);
  const sending = useRef(false);
  const ready = !scanning && !busy && !draft && (!!text.trim() || moves.size>0);
  async function submit() {
    if (sending.current || !ready) return;
    sending.current = true; setBusy(true);
    try {
      await apply(elementEdits(queued),text.trim());
      setText('');
      setDraft(undefined); setMoves(new Map()); setSelected([]);
    } finally { sending.current = false; setBusy(false); }
  }
  const pulseStart = useRef<CSSNumberish | null>(null);
  useLayoutEffect(() => {
    if (!selected.length) {
      pulseStart.current = null;
      return;
    }
    // Keep the first selection's phase when later boxes join the pulse.
    pulseStart.current ??= document.timeline.currentTime;
    for (const box of plane.current?.querySelectorAll('[data-selected]') ?? []) {
      for (const animation of box.getAnimations()) {
        if (animation instanceof CSSAnimation && animation.animationName === 'element-box-breathe'
          && pulseStart.current !== null && animation.startTime !== pulseStart.current) {
          animation.startTime = pulseStart.current;
        }
      }
    }
  }, [selected]);
  const hasSelection = selected.length > 0;
  useEffect(() => {
    if (!hasSelection) return;
    const outside = (event: PointerEvent) => {
      if (event.target instanceof Node && !form.current?.contains(event.target) && !overlay.current?.parentElement?.contains(event.target)) setSelected([]);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setSelected([]);
    };
    document.addEventListener('pointerdown', outside, true);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('pointerdown', outside, true);
      document.removeEventListener('keydown', escape);
    };
  }, [hasSelection]);
  useEffect(() => {
    const layer = overlay.current;
    const bounds = plane.current;
    const parent = layer?.parentElement;
    const image = parent?.querySelector<HTMLImageElement>('.image-node-result-layer:not([aria-hidden=true]) img');
    if (!layer || !bounds || !parent || !image) return;
    const sync = () => {
      if (!image.naturalWidth || !image.naturalHeight) return;
      const sx = layer.clientWidth / image.naturalWidth, sy = layer.clientHeight / image.naturalHeight;
      const scale = getComputedStyle(image).objectFit === 'cover' ? Math.max(sx, sy) : Math.min(sx, sy);
      bounds.style.width = image.naturalWidth * scale + 'px';
      bounds.style.height = image.naturalHeight * scale + 'px';
      setDimensions([image.naturalWidth * scale,image.naturalHeight * scale]);
    };
    sync();
    const resize = new ResizeObserver(sync);
    resize.observe(layer);
    const clear = () => setActive(undefined);
    const smallestFirst = [...boxes].sort((a, b) => area(a) - area(b));
    function hitAt(event: MouseEvent) {
      const r = bounds!.getBoundingClientRect();
      const x = (event.clientX - r.left) / r.width * 1000;
      const y = (event.clientY - r.top) / r.height * 1000;
      return smallestFirst.find(box => x >= box.x_min && x <= box.x_max && y >= box.y_min && y <= box.y_max);
    }
    let down: { x: number; y: number } | undefined;
    function start(event: PointerEvent) {
      clear();
      down = event.button === 0 ? { x: event.clientX, y: event.clientY } : undefined;
    }
    function keepElementGesture(event: MouseEvent) {
      if (event.button === 0 && additive(event) && hitAt(event)) event.stopPropagation();
    }
    function select(event: MouseEvent) {
      if (!down || Math.hypot(event.clientX - down.x, event.clientY - down.y) > 4) return;
      down = undefined;
      if ((event.target as Element)?.closest('[data-corner]') || sending.current) return;
      const frame = (event.target as Element)?.closest<HTMLElement>('.box-transform');
      const hit = frame ? boxes[Number(frame.dataset.boxIndex)] : hitAt(event);
      if (!hit) { setSelected([]); return; }
      const multiple = additive(event);
      if (multiple) event.stopPropagation();
      setSelected(current => selectBox(current, hit, multiple));
    }
    // macOS can dispatch contextmenu instead of click for Ctrl + primary button.
    function controlClick(event: MouseEvent) {
      if (!event.ctrlKey || !down || (!hitAt(event) && !(event.target as Element)?.closest('.box-transform'))) return;
      event.preventDefault();
      event.stopPropagation();
      select(event);
    }
    function move(event: PointerEvent) {
      if ((event.target as Element)?.closest('.box-transform')) return clear();
      if (!layer || event.buttons || event.pointerType === 'touch') return clear();
      const hit = hitAt(event);
      setActive(hit);
      if (!hit) return;
      const visible = layer.getBoundingClientRect();
      const px = (event.clientX - visible.left) * layer.clientWidth / visible.width;
      const py = (event.clientY - visible.top) * layer.clientHeight / visible.height;
      layer.style.setProperty('--pointer-x', px + 'px');
      layer.style.setProperty('--pointer-y', py + 'px');
      layer.toggleAttribute('data-above', py + 20 + 32 + 8 > layer.clientHeight);
    }
    image.addEventListener('load', sync);
    parent.addEventListener('pointermove', move);
    parent.addEventListener('pointerleave', clear);
    parent.addEventListener('pointerdown', start);
    parent.addEventListener('mousedown', keepElementGesture);
    parent.addEventListener('click', select);
    parent.addEventListener('contextmenu', controlClick);
    return () => {
      resize.disconnect();
      image.removeEventListener('load', sync);
      parent.removeEventListener('pointermove', move);
      parent.removeEventListener('pointerleave', clear);
      parent.removeEventListener('pointerdown', start);
      parent.removeEventListener('mousedown', keepElementGesture);
      parent.removeEventListener('click', select);
      parent.removeEventListener('contextmenu', controlClick);
    };
  }, [asset.url, boxes]);
  return <div ref={overlay} className="element-hover-layer">
    <div ref={plane} className="element-hover-plane">
      {boxes.map((box, index) => <div key={index} className="element-hover-box" data-active={box === active && !targets.has(box) || undefined} data-selected={selected.includes(box) && !targets.has(box) || undefined}
        style={placement(box,dimensions[0],dimensions[1])} />)}
      {[...targets].map(([box,target])=><MoveTrail key={boxes.indexOf(box)} source={box} target={target} width={dimensions[0]} height={dimensions[1]}/>)}
      {[...selected].sort((a,b)=>area(b)-area(a)).map(box=>{
        const target=targets.get(box) ?? box;
        return <TransformControls key={boxes.indexOf(box)} index={boxes.indexOf(box)} original={box} box={target} style={placement(target,dimensions[0],dimensions[1])}
          disabled={busy} onChange={target=>setDraft({source:box,target})} onCommit={target=>commit(box,target)} onAbort={()=>setDraft(undefined)}/>;
      })}
    </div>
    {host && createPortal(<ElementEditPrompt formRef={form} text={text} setText={setText} busy={busy} ready={ready}
      references={[...queued.keys()].map((box,index)=>({ id:boxes.indexOf(box), moving:moves.has(box),
        label:queued.size > 1 ? (index+1)+' · '+box.label : box.label,
        reopen:()=>setSelected(old=>old.includes(box) ? old : [box]), remove:()=>discard(box) }))}
      submit={()=>{ void submit().catch(()=>{}); }} />,host)}
    {active && <span className="element-hover-label">{active.label}</span>}
  </div>;
}

function area(box: Box) { return (box.x_max - box.x_min) * (box.y_max - box.y_min); }

function additive(event: MouseEvent) { return event.metaKey || event.ctrlKey; }
