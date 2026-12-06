import { isImageActionType } from '../nodes/types';
import { isActionResultWire } from '../nodes/actionNode/shared/result';
import { takeMentionWireAnimation } from './mentionWireAnimation';
import { useId, useLayoutEffect, useRef, useSyncExternalStore } from 'react';
import { useStore, useStoreApi, type EdgeProps } from '@xyflow/react';
import { useModelTaskStore } from '../components/useModelTasks';
import { useNodeGenerationRunning } from '../nodes/visibleCanvasText';
import { portCenter, workflowPort } from './workflowPort';
import { wireCurve, wirePacket, wirePacketCenter } from './wireGeometry';
import { scheduleFrameBatch, type ReadOnce } from '../components/frameBatch';
import './workflowWire.css';

// A hidden port still has a layout box outside the card. Keep its input row
// height, but draw the existing wire all the way to the visible card boundary.
function wireEndpoint(port: Element | null | undefined, side: 'left' | 'right', inverse: DOMMatrix | undefined, fallback: { x: number; y: number }) {
  const card = port?.closest('.canvas-node-ports-hidden .image-node, [data-wire-drag-visible] .image-node:not(:has([data-connection-eligible=true]))')
    ?.querySelector(':scope > :is(.image-node-card, .action-card)');
  if (!port || !card || !inverse) return portCenter(port, inverse, fallback);
  const { top, height } = port.getBoundingClientRect();
  return new DOMPoint(card.getBoundingClientRect()[side], top + height / 2).matrixTransform(inverse);
}

export function WorkflowEdge({ id, source, target, sourceHandleId, targetHandleId, sourceX, sourceY, targetX, targetY }: EdgeProps) {
  const sweepId = useId();
  const tasks = useModelTaskStore();
  const imageRunning = useSyncExternalStore(tasks.subscribe,
    () => tasks.getSnapshot().some(task => task.nodeId === target && task.state === 'Running'));
  const nodeRunning = useNodeGenerationRunning(target);
  const running = imageRunning || nodeRunning;
  const family = useStore(state => state.nodeLookup.get(source)?.type === 'batch' ? 'batch'
    : isImageActionType(state.nodeLookup.get(target)?.type) || isImageActionType(state.nodeLookup.get(source)?.type) ? 'action' : undefined);
  const connectedNodeSelected = useStore(state => Boolean(
    state.nodeLookup.get(source)?.selected || state.nodeLookup.get(target)?.selected,
  ));
  const group = useRef<SVGGElement>(null);
  const revealWire = useRef<boolean>();
  useLayoutEffect(() => {
    if (revealWire.current === undefined) revealWire.current = takeMentionWireAnimation(id);
    if (!revealWire.current) return;
    const reduced = matchMedia('(prefers-reduced-motion: reduce)');
    const path = group.current?.querySelector<SVGPathElement>('.workflow-wire');
    if (!path || reduced.matches) return;
    // SVG dash reveal follows the same curve as the real wire, including while
    // either endpoint moves. Only @-created wires play it; saved edges do not.
    path.setAttribute('pathLength', '1');
    path.style.strokeDasharray = '1';
    const animation = path.animate([{ strokeDashoffset: '1' }, { strokeDashoffset: '0' }], {
      duration: 400, easing: 'cubic-bezier(.333333, 0, .666667, 1)',
    });
    const clean = () => { path.style.removeProperty('stroke-dasharray'); path.removeAttribute('pathLength'); };
    animation.onfinish = clean;
    const stop = () => { if (reduced.matches) { animation.cancel(); clean(); } };
    reduced.addEventListener('change', stop);
    return () => { animation.cancel(); clean(); reduced.removeEventListener('change', stop); };
  }, [id]);
  const clock = useRef({ started: 0, duration: 0 });
  const store = useStoreApi();
  useLayoutEffect(() => {
    const element = group.current!;
    const root = store.getState().domNode;
    const viewport = element.closest('.react-flow__viewport') ?? element;
    const a = workflowPort(root, source, 'source', sourceHandleId);
    const b = workflowPort(root, target, 'target', targetHandleId);
    const paths = element.querySelectorAll('path');
    const light = element.querySelector('radialGradient');
    const reduced = matchMedia('(prefers-reduced-motion: reduce)');
    let packet: ReturnType<typeof wirePacket> | undefined;
    let curve = '';
    let cancelDraw: (() => void) | undefined;
    let awakeUntil = 0;
    if (!running) clock.current.duration = 0;
    function measure(now: number, readOnce: ReadOnce) {
      cancelDraw = undefined;
      let nextCurve = curve;
      // Only geometry changes read port layout; the running light reuses it.
      if (!curve || now < awakeUntil) {
        const inverse = readOnce(viewport, () => element.getScreenCTM()?.inverse());
        const start = wireEndpoint(a, 'right', inverse, { x: sourceX, y: sourceY });
        const end = wireEndpoint(b, 'left', inverse, { x: targetX, y: targetY });
        nextCurve = wireCurve(start, end, 1);
        if (nextCurve !== curve && light) packet = wirePacket(start, end);
      }
      // All edges finish reading their ports before any path invalidates layout.
      return () => {
        if (nextCurve !== curve) {
          curve = nextCurve;
          paths.forEach(path => path.setAttribute('d', curve));
          if (light && packet) light.setAttribute('r', String(packet.radius));
        }
        const animating = packet && light && !reduced.matches;
        if (packet && light && animating) {
          const timing = clock.current;
          if (timing.duration !== packet.durationMs) {
            // Keep the same phase when dragging changes the length or duration.
            const phase = timing.duration ? ((now - timing.started) / timing.duration) % 1 : 0;
            timing.duration = packet.durationMs;
            timing.started = now - phase * timing.duration;
          }
          const center = wirePacketCenter(packet, ((now - timing.started) / timing.duration) % 1);
          light.setAttribute('cx', String(center.x));
          light.setAttribute('cy', String(center.y));
        }
        if (animating || now < awakeUntil) cancelDraw = scheduleFrameBatch(measure);
      };
    }
    function wake() {
      awakeUntil = performance.now() + 180;
      if (!cancelDraw) cancelDraw = scheduleFrameBatch(measure);
    }
    const hosts = [a, b].map(port => port?.closest('.react-flow__node')).filter((host): host is Element => !!host);
    const observer = new MutationObserver(wake);
    for (const port of [a, b]) {
      const button = port?.closest('[data-connection-port]');
      if (button) observer.observe(button, { attributes: true, attributeFilter: ['style', 'data-connection-eligible'] });
    }
    // With reduced motion, entering or leaving a card moves its ports without a transition event.
    const geometryEvents = ['transitionrun', 'pointerenter', 'pointerleave'];
    hosts.forEach(host => {
      observer.observe(host, { attributes: true, attributeFilter: ['class', 'data-wire-hover', 'data-wire-drag-visible'] });
      geometryEvents.forEach(type => host.addEventListener(type, wake));
    });
    const reveal = () => hosts.forEach(host => host.setAttribute('data-wire-hover', 'true'));
    const hide = () => hosts.forEach(host => host.removeAttribute('data-wire-hover'));
    element.addEventListener('pointerenter', reveal);
    element.addEventListener('pointerleave', hide);
    reduced.addEventListener('change', wake);
    if (element.matches(':hover')) reveal();
    cancelDraw = scheduleFrameBatch(measure, true);
    return () => {
      hide();
      observer.disconnect();
      reduced.removeEventListener('change', wake);
      cancelDraw?.();
      hosts.forEach(host => geometryEvents.forEach(type => host.removeEventListener(type, wake)));
      element.removeEventListener('pointerenter', reveal);
      element.removeEventListener('pointerleave', hide);
    };
  }, [store, source, target, sourceHandleId, targetHandleId, sourceX, sourceY, targetX, targetY, running]);
  return <g ref={group} data-wire-family={family}
    data-action-result={isActionResultWire({sourceHandle: sourceHandleId, targetHandle: targetHandleId}) || undefined}
    data-node-selected={connectedNodeSelected || undefined} data-running={running || undefined}>
    <path className="workflow-wire" />
    {running && <>
      <defs><radialGradient id={sweepId} gradientUnits="userSpaceOnUse">
        <stop offset="0.4" stopColor="#fff" />
        <stop offset="1" stopColor="#fff" stopOpacity="0.25" />
        <stop offset="1" stopColor="#fff" stopOpacity="0" />
      </radialGradient></defs>
      <path className="workflow-wire-sweep" stroke={`url(#${sweepId})`} aria-hidden="true" />
    </>}
    <path className="workflow-wire-hit" />
  </g>;
}
