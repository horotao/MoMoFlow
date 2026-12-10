import { NodeToolbar, Position } from '@xyflow/react';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { hasOpenCanvasOverlay } from '../modalGuards';
import { ElementEditPrompt } from './ElementEditPrompt';
import type { FileAsset } from '../../nodes/types';
import type { Box } from './detection';
import { MoveTrail } from './MoveTrail';
import { TransformControls } from './TransformControls';
import { coords, createReferenceModifiers, elementEdits, placement, selectReferences, type Edit, type ElementQuickAction } from './transform';
import './hover-boxes.css';

export function HoverBoxes({ nodeId, asset, boxes, scanning, onDismiss, apply }: { nodeId: string; asset: FileAsset; boxes: Box[]; scanning: boolean; onDismiss: () => void; apply: (edits: Edit[], prompt: string) => Promise<void> }) {
  const overlay = useRef<HTMLDivElement>(null);
  const [text,setText] = useState('');
  const plane = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState<Box>();
  const [{ queued, actions, colors, selected }, setReferences] = useState({
    queued: new Map<Box, Box>(),
    actions: new Map<Box, ElementQuickAction>(),
    colors: new Map<Box, string>(),
    selected: [] as Box[],
  });
  const [draft, setDraft] = useState<{ source: Box; target: Box }>();
  const moves = new Map([...queued].filter(([source,target]) => source !== target));
  const targets = new Map(moves);
  if (draft) {
    if (samePosition(draft.source,draft.target)) targets.delete(draft.source);
    else targets.set(draft.source,draft.target);
  }
  const [dimensions, setDimensions] = useState([0,0]);
  function commit(source: Box, target: Box) {
    const moved = !samePosition(source, target);
    setReferences(old => {
      const nextActions = new Map(old.actions);
      if (moved) nextActions.delete(source);
      return {
        ...old,
        queued: new Map(old.queued).set(source, moved ? target : source),
        actions: nextActions,
      };
    });
    setDraft(undefined);
    setActive(undefined);
  }
  function discard(box: Box) {
    setReferences(old => {
      const nextQueued = new Map(old.queued);
      const nextActions = new Map(old.actions);
      const nextColors = new Map(old.colors);
      nextQueued.delete(box);
      nextActions.delete(box);
      nextColors.delete(box);
      return { queued: nextQueued, actions: nextActions, colors: nextColors, selected: old.selected.filter(item => item !== box) };
    });
    setDraft(undefined);
  }
  function toggleAction(box: Box, action: ElementQuickAction) {
    setReferences(old => {
      const nextQueued = new Map(old.queued);
      const nextActions = new Map(old.actions);
      const nextColors = new Map(old.colors);
      if (!nextQueued.has(box)) nextQueued.set(box, box);
      if (nextActions.get(box) === action) {
        nextActions.delete(box);
      } else {
        nextActions.set(box, action);
        nextColors.delete(box);
        nextQueued.set(box, box);
      }
      return { ...old, queued: nextQueued, actions: nextActions, colors: nextColors };
    });
    setDraft(undefined);
  }
  function setColor(box: Box, color?: string) {
    setReferences(old => {
      const nextQueued = new Map(old.queued);
      const nextActions = new Map(old.actions);
      const nextColors = new Map(old.colors);
      if (!nextQueued.has(box)) nextQueued.set(box, box);
      if (color) {
        nextColors.set(box, color);
        nextActions.delete(box);
      } else {
        nextColors.delete(box);
      }
      return { ...old, queued: nextQueued, actions: nextActions, colors: nextColors };
    });
    setDraft(undefined);
  }
  const [busy, setBusy] = useState(false);
  const sending = useRef(false);
  const ready = !scanning && !busy && !draft && (!!text.trim() || moves.size > 0 || actions.size > 0 || colors.size > 0);
  const canToggleAction = !scanning && !busy && !draft;
  async function submit() {
    if (sending.current || !ready) return;
    sending.current = true; setBusy(true);
    try {
      await apply(elementEdits(queued, actions, colors), text.trim());
      setText('');
      setDraft(undefined); setReferences({ queued: new Map(), actions: new Map(), colors: new Map(), selected: [] });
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
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !hasOpenCanvasOverlay()) setReferences(old => ({ ...old, selected: [] }));
    };
    document.addEventListener('keydown', escape);
    return () => document.removeEventListener('keydown', escape);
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
    const modifiers = createReferenceModifiers();
    let down: { x: number; y: number; multiple: boolean } | undefined;
    function start(event: PointerEvent) {
      clear();
      down = event.button === 0 ? { x: event.clientX, y: event.clientY, multiple: modifiers.multiple(event) } : undefined;
    }
    function keepElementGesture(event: MouseEvent) {
      if (event.button === 0 && modifiers.multiple(event, down?.multiple) && hitAt(event)) event.stopPropagation();
    }
    function select(event: MouseEvent) {
      if (!down || Math.hypot(event.clientX - down.x, event.clientY - down.y) > 4) return;
      const multiple = modifiers.multiple(event, down.multiple);
      down = undefined;
      if ((event.target as Element)?.closest('[data-corner]') || sending.current) return;
      const frame = (event.target as Element)?.closest<HTMLElement>('.box-transform');
      const hit = frame ? boxes[Number(frame.dataset.boxIndex)] : hitAt(event);
      if (!hit) { setReferences(old => ({ ...old, selected: [] })); return; }
      if (multiple) event.stopPropagation();
      setReferences(current => selectReferences(current, hit, multiple));
    }
    // macOS can dispatch contextmenu instead of click for Ctrl + primary button.
    function controlClick(event: MouseEvent) {
      if (!modifiers.controlClick(event) || !down || (!hitAt(event) && !(event.target as Element)?.closest('.box-transform'))) return;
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
    // Capture before the prompt stops keyboard events from reaching canvas shortcuts.
    window.addEventListener('keydown', modifiers.keyDown, true);
    window.addEventListener('keyup', modifiers.keyUp, true);
    window.addEventListener('blur', modifiers.reset);
    image.addEventListener('load', sync);
    parent.addEventListener('pointermove', move);
    parent.addEventListener('pointerleave', clear);
    parent.addEventListener('pointerdown', start);
    parent.addEventListener('mousedown', keepElementGesture);
    parent.addEventListener('click', select);
    parent.addEventListener('contextmenu', controlClick);
    return () => {
      window.removeEventListener('keydown', modifiers.keyDown, true);
      window.removeEventListener('keyup', modifiers.keyUp, true);
      window.removeEventListener('blur', modifiers.reset);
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
    <NodeToolbar nodeId={nodeId} position={Position.Bottom} align="center" offset={20} isVisible
      className="element-edit-footer" style={{ zIndex: 12 }}>
      <ElementEditPrompt onDismiss={onDismiss} text={text} setText={setText} busy={busy} scanning={scanning} ready={ready} canToggleAction={canToggleAction}
        references={[...queued.keys()].map((box,index)=>({ id:boxes.indexOf(box), moving:moves.has(box), action:actions.get(box), color:colors.get(box),
          label:queued.size > 1 ? (index+1)+' · '+box.label : box.label,
          reopen:()=>setReferences(old => old.selected.includes(box) ? old : { ...old, selected: [box] }),
          remove:()=>discard(box),
          setAction:action=>{ toggleAction(box, action); },
          setColor:color=>{ setColor(box, color); } }))}
        submit={()=>{ void submit().catch(()=>{}); }} />
    </NodeToolbar>
    {active && <span className="element-hover-label">{active.label}</span>}
  </div>;
}

function samePosition(a: Box, b: Box) {
  const target = coords(b);
  return coords(a).every((value,index) => value === target[index]);
}

function area(box: Box) { return (box.x_max - box.x_min) * (box.y_max - box.y_min); }
