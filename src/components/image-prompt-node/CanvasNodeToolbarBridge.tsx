import { NodeToolbar, useNodeId, useStore } from '@xyflow/react';
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';

type Props = {
  hovered: boolean;
  selected: boolean;
  editing?: boolean;
  hidden?: boolean;
  children: ReactNode;
};

export function CanvasNodeToolbarBridge({ hovered, selected, editing, hidden, children }: Props) {
  const id = useNodeId();
  const anchor = useRef<HTMLDivElement>(null);
  const controls = useRef<HTMLDivElement>(null);
  const [focused, setFocused] = useState(false);
  const [crossingGap, setCrossingGap] = useState(false);
  const [placement, setPlacement] = useState<'floating' | 'inline' | null>(null);
  const hoverVisible = useStore(state => (hovered || crossingGap) && Math.round(state.transform[2] * 100) > 14);
  const groupSelected = useStore(state => {
    const parent = id && state.nodeLookup.get(id)?.parentId;
    return Boolean(parent && state.nodeLookup.get(parent)?.selected);
  });
  const available = !hidden && (!groupSelected || selected);
  const active = available && Boolean(hoverVisible || selected || focused || editing);

  // Keep a trigger in the same DOM tree through pointerdown, selection and menu focus.
  // Keyboard navigation keeps its natural tab order; editors use their local geometry.
  if (active && placement !== 'floating') {
    const next = hoverVisible && !selected && !focused && !editing ? 'floating' : 'inline';
    if (placement !== next) setPlacement(next);
  }
  const floating = available && placement === 'floating' && !editing;

  useEffect(() => {
    const node = anchor.current?.closest<HTMLElement>('.react-flow__node');
    if (!node) return;
    const sync = () => {
      const target = document.activeElement;
      setFocused(target === node ? node.matches(':focus-visible') : node.contains(target));
    };
    const blur = (event: FocusEvent) => {
      if (!(event.relatedTarget instanceof Node) || !node.contains(event.relatedTarget)) setFocused(false);
    };
    sync();
    node.addEventListener('focusin', sync);
    node.addEventListener('focusout', blur);
    return () => { node.removeEventListener('focusin', sync); node.removeEventListener('focusout', blur); };
  }, []);

  useLayoutEffect(() => {
    const bridge = anchor.current, toolbar = controls.current;
    if (!floating || !bridge || !toolbar) return;
    const size = () => { bridge.style.width = toolbar.offsetWidth + 'px'; };
    size();
    const observer = new ResizeObserver(size);
    observer.observe(toolbar);
    return () => { observer.disconnect(); bridge.style.removeProperty('width'); };
  }, [floating]);

  useEffect(() => {
    const bridge = anchor.current;
    if (!floating || selected || !bridge) return;
    // A neighbouring card may receive pointer events in the transparent gap.
    // Keep the toolbar reachable there without stealing clicks or title drags.
    const track = (event: PointerEvent) => {
      const rect = bridge.getBoundingClientRect();
      setCrossingGap(event.clientX >= rect.left && event.clientX < rect.right && event.clientY >= rect.top && event.clientY < rect.bottom);
    };
    const leave = () => setCrossingGap(false);
    document.addEventListener('pointermove', track);
    document.documentElement.addEventListener('pointerleave', leave);
    return () => {
      document.removeEventListener('pointermove', track);
      document.documentElement.removeEventListener('pointerleave', leave);
      leave();
    };
  }, [floating, selected]);

  useEffect(() => {
    if (active || !placement) return;
    if (!available) { setPlacement(null); return; }
    const element = controls.current ?? anchor.current;
    if (!element) return;
    let timer: number | undefined;
    const release = () => {
      window.clearTimeout(timer);
      if (!element.querySelector('[aria-expanded=true]')) timer = window.setTimeout(() => setPlacement(null), 150);
    };
    const observer = new MutationObserver(release);
    observer.observe(element, { subtree: true, attributes: true, attributeFilter: ['aria-expanded'], childList: true });
    release();
    return () => { observer.disconnect(); window.clearTimeout(timer); };
  }, [active, available, placement]);

  return <div ref={anchor} className="image-node-toolbar-bridge canvas-image-toolbar-bridge" data-active={active || undefined} data-floating={floating || undefined}>
    {available && placement && (floating
      ? <NodeToolbar isVisible offset={40} className="canvas-hover-toolbar"
        style={{ zIndex: hoverVisible ? 11 : 10 }} data-active={active}
        onFocus={() => setFocused(true)} onBlur={event => {
          if (!event.currentTarget.contains(event.relatedTarget)) setFocused(false);
        }}>
        <div ref={controls}>{children}</div>
      </NodeToolbar>
      : children)}
  </div>;
}
