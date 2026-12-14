import { isActionType } from '../nodes/types';
import { isActionResultWire } from '../nodes/actionNode/shared/result';
import { takeMentionWireAnimation } from './mentionWireAnimation';
import { useContext, useId, useLayoutEffect, useRef, useSyncExternalStore } from 'react';
import { useStore, useStoreApi, type EdgeProps } from '@xyflow/react';
import { useModelTaskStore } from '../components/useModelTasks';
import { useNodeGenerationRunning } from '../nodes/visibleCanvasText';
import { portCenter, workflowNode, workflowPort } from './workflowPort';
import { wireCurve, wirePacket, wirePacketCenter } from './wireGeometry';
import { WireEndpointsContext } from './wireSelection';
import { scheduleFrameBatch, type ReadOnce } from '../components/frameBatch';
import './workflowWire.css';

// A hidden port still has a layout box outside the card. Keep its input row
// height, but draw the existing wire all the way to the visible card boundary.
function wireEndpoint(port: Element | undefined, techniqueHost: HTMLElement | undefined, side: 'left' | 'right', inverse: DOMMatrix | undefined, fallback: { x: number; y: number }) {
  const hiddenNode = port?.closest('.canvas-node-ports-hidden .image-node, [data-wire-drag-visible] .image-node:not(:has([data-connection-eligible=true]))');
  const techniqueHidden = techniqueHost && (hiddenNode || !port || getComputedStyle(port).visibility === 'hidden');
  const card = techniqueHidden ? techniqueHost.querySelector('.tb-node-preview')
    : hiddenNode?.querySelector(':scope > :is(.image-node-card, .action-card)');
  const center = portCenter(port, inverse, fallback);
  if (!card || !inverse) return center;
  return { x: new DOMPoint(card.getBoundingClientRect()[side], 0).matrixTransform(inverse).x, y: center.y };
}

export function WorkflowEdge({ id, source, target, sourceHandleId, targetHandleId, sourceX, sourceY, targetX, targetY, selectable, selected }: EdgeProps) {
  const sweepId = useId();
  const wires = useContext(WireEndpointsContext);
  const tasks = useModelTaskStore();
  const imageRunning = useSyncExternalStore(tasks.subscribe,
    () => tasks.getSnapshot().some(task => task.nodeId === target && task.state === 'Running'));
  const nodeRunning = useNodeGenerationRunning(target);
  const running = imageRunning || nodeRunning;
  const family = useStore(state => state.nodeLookup.get(source)?.type === 'technique' || state.nodeLookup.get(target)?.type === 'technique' ? 'technique'
    : state.nodeLookup.get(source)?.type === 'batch' ? 'batch'
    : isActionType(state.nodeLookup.get(target)?.type) || isActionType(state.nodeLookup.get(source)?.type) ? 'action' : undefined);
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
    const sourceHost = workflowNode(root, source);
    const targetHost = workflowNode(root, target);
    const hosts = [...new Set([sourceHost, targetHost])].filter((host): host is HTMLElement => Boolean(host));
    const sourceTechnique = sourceHost?.classList.contains('react-flow__node-technique') ? sourceHost : undefined;
    const targetTechnique = targetHost?.classList.contains('react-flow__node-technique') ? targetHost : undefined;
    const paths = element.querySelectorAll('path');
    const light = element.querySelector('radialGradient');
    const reduced = matchMedia('(prefers-reduced-motion: reduce)');
    let packet: ReturnType<typeof wirePacket> | undefined;
    let curve = '';
    let cancelDraw: (() => void) | undefined;
    let awakeUntil = 0;
    if (!running) clock.current.duration = 0;
    const observer = new MutationObserver(wake);
    function bindPort(node: string, type: 'source' | 'target', handleId?: string | null) {
      let port: Element | undefined;
      return () => {
        if (port?.isConnected) return port;
        port = workflowPort(store.getState().domNode, node, type, handleId);
        const technique = port?.closest('.tb-node-preview');
        if (technique) observer.observe(technique, { attributes: true, attributeFilter: ['data-connecting', 'data-input-port-near', 'data-output-port-near'] });
        const button = port?.closest('[data-connection-port]');
        if (button) observer.observe(button, { attributes: true, attributeFilter: ['style', 'data-connection-eligible'] });
        return port;
      };
    }
    const sourcePort = bindPort(source, 'source', sourceHandleId);
    const targetPort = bindPort(target, 'target', targetHandleId);
    function measure(now: number, readOnce: ReadOnce) {
      cancelDraw = undefined;
      let nextCurve = curve;
      // Only geometry changes read port layout; the running light reuses it.
      if (!curve || now < awakeUntil) {
        const inverse = readOnce(viewport, () => element.getScreenCTM()?.inverse());
        const start = wireEndpoint(sourcePort(), sourceTechnique, 'right', inverse, { x: sourceX, y: sourceY });
        const end = wireEndpoint(targetPort(), targetTechnique, 'left', inverse, { x: targetX, y: targetY });
        nextCurve = wireCurve(start, end, 1);
        if (nextCurve !== curve) {
          wires?.set(id, { start, end });
          if (light) packet = wirePacket(start, end);
        }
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
    // With reduced motion, entering or leaving a card moves its ports without a transition event.
    const geometryEvents = ['transitionrun', 'pointerenter', 'pointerleave', 'focusin', 'focusout'];
    hosts.forEach(host => {
      const technique = host === sourceTechnique || host === targetTechnique;
      // A technique can replace its slot elements while the edge stays mounted.
      observer.observe(host, { childList: technique, subtree: technique, attributes: true, attributeFilter: ['class', 'data-wire-hover', 'data-wire-drag-visible'] });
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
      wires?.delete(id);
      hide();
      observer.disconnect();
      reduced.removeEventListener('change', wake);
      cancelDraw?.();
      hosts.forEach(host => geometryEvents.forEach(type => host.removeEventListener(type, wake)));
      element.removeEventListener('pointerenter', reveal);
      element.removeEventListener('pointerleave', hide);
    };
  }, [store, source, target, sourceHandleId, targetHandleId, sourceX, sourceY, targetX, targetY, running, wires, id]);
  return <g ref={group} data-wire-family={family}
    className={wires ? 'nokey' : undefined}
    onClick={event => {
      if (!wires || !selectable) return;
      const state = store.getState();
      state.domNode?.focus({ preventScroll: true });
      if (!event.shiftKey && !event.metaKey && !event.ctrlKey) return;
      event.stopPropagation();
      // A node selection can include all its incident wires. Start a fresh
      // wire selection so deleting it cannot also delete those nodes.
      const hadNodes = state.nodes.some(node => node.selected);
      if (hadNodes) state.resetSelectedElements();
      store.setState({ nodesSelectionActive: false });
      state.triggerEdgeChanges([{ type: 'select', id, selected: hadNodes || !selected }]);
    }}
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
