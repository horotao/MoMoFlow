import { useEffect, useLayoutEffect, useRef, useState, type Dispatch, type ReactNode, type SetStateAction } from 'react';
import { useReactFlow, useStore, ViewportPortal, type Edge } from '@xyflow/react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { animateMentionWire } from '../../edges/mentionWireAnimation';
import { isCanvasGrade, type AppNode } from '../../nodes/types';
import { usePublishNodeGeneration } from '../../nodes/visibleCanvasText';
import { connectedResult } from '../../nodes/actionNode/shared/result';
import { photo, type Lesson, type Progress } from './lessons';
import { lessonGraph, lessonId, mergeLessonNodes } from './lessonGraph';
import { LessonRunContext } from './lessonRun';

export type Session = { course: Lesson; progress: Progress; focus: number; advance: () => void };
type Graph = { setNodes: Dispatch<SetStateAction<AppNode[]>>; setEdges: Dispatch<SetStateAction<Edge[]>> };
const currentId = ({ course, progress }: Session) => lessonId(progress.session!, course.steps[progress.step].node);

// Keep transient playback out of project state. Only a step change writes the graph.
export function LessonPlayback({ session, children }: { session: Session | null; children: ReactNode }) {
  const id = session ? currentId(session) : '';
  const current = session?.course.steps[session.progress.step];
  const item = current && session?.course.nodes[current.node];
  const exists = useStore(s => s.nodeLookup.has(id));
  const enabled = Boolean(exists && current?.run && !session?.progress.finished);
  const [start, setStart] = useState<number | null>(null);
  const [failure, fail] = useState(false);
  const next = useRef(session?.advance);
  useLayoutEffect(() => { next.current = session?.advance; });
  useLayoutEffect(() => { setStart(null); fail(false); }, [id, enabled]);
  usePublishNodeGeneration(id, enabled && start !== null);
  function run() {
    if (!enabled || start !== null) return;
    fail(false);

    setStart(Date.now());
  }
  useEffect(() => {
    if (!enabled) return;
    const shortcut = (event: KeyboardEvent) => {
      if (event.key !== 'Enter' || !(event.metaKey || event.ctrlKey) || !document.querySelector('.react-flow__node.selected[data-id="' + id + '"]')) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      if (!event.repeat && start === null) { fail(false); setStart(Date.now()); }
    };
    window.addEventListener('keydown', shortcut, true);
    return () => window.removeEventListener('keydown', shortcut, true);
  }, [enabled, id, start]);
  useLayoutEffect(() => {
    if (!enabled || start === null || !item?.duration) return;
    const duration = item.duration;
    let cancelled = false;
    const preload = new Image();
    const decoded = item.kind === 'image' ? (() => {
      preload.src = photo(item.output);
      return preload.decode().then(() => true, () => false);
    })() : Promise.resolve(true);
    const timer = window.setTimeout(() => {
      void decoded.then(ok => {
        if (cancelled) return;
        setStart(null);
        if (ok) next.current?.(); else fail(true);
      });
    }, duration);
    return () => { cancelled = true; clearTimeout(timer); };
  }, [enabled, item, start]);
  return <LessonRunContext.Provider value={enabled && item ? {
    id, label: item.name, run, cancel: () => setStart(null), duration: item.duration ?? 4600,
    generation: start === null ? null : { id, startedAt: start, estimatedSeconds: (item.duration ?? 4600) / 2000 },
    text: start !== null && item.kind === 'text' ? item.output : undefined,
  } : null}>
    {children}
    {failure && <span className="nc-failure" role="alert">图片加载失败，请再次点击运行。</span>}
  </LessonRunContext.Provider>;
}

export function LessonGuide({ session, setNodes, setEdges }: Graph & { session: Session }) {
  const { course, progress, focus, advance } = session;
  const id = currentId(session);
  const current = course.steps[progress.step];
  const { getNodes, getEdges, getNodesBounds, setViewport } = useReactFlow<AppNode>();
  const reduced = useReducedMotion();
  const width = useStore(s => s.width);
  const height = useStore(s => s.height);
  const x = useStore(s => s.nodeLookup.get(id)?.internals.positionAbsolute.x);
  const y = useStore(s => s.nodeLookup.get(id)?.internals.positionAbsolute.y);
  const w = useStore(s => s.nodeLookup.get(id)?.measured.width);
  const ready = useStore(s => {
    if (!current.requires) return true;
    if (current.requires === 'result') return !!connectedResult(id, s.edges, key => s.nodeLookup.get(key)?.internals.userNode as AppNode | undefined);
    const node = s.nodeLookup.get(id)?.internals.userNode as AppNode | undefined;
    if (!isCanvasGrade(node)) return false;
    return current.requires === 'warmth' ? (node.data.settings.warmth ?? 0) > 0 : (node.data.settings.saturation ?? 1) > 1;
  });
  const h = useStore(s => s.nodeLookup.get(id)?.measured.height);
  useLayoutEffect(() => {
    const key = progress.session!;
    const existing = getNodes();
    const first = existing.find(node => node.id === lessonId(key, 0));
    const bounds = getNodesBounds(existing);
    const origin = first ? { x: first.position.x - 192, y: first.position.y }
      : { x: existing.length ? bounds.x + bounds.width + 480 : 0, y: existing.length ? bounds.y : 0 };
    const graph = lessonGraph(course, progress, key, origin);
    const known = new Set(getEdges().map(edge => edge.id));
    for (const edge of graph.edges) if (!known.has(edge.id)) animateMentionWire(edge.id);
    setNodes(nodes => mergeLessonNodes(nodes, graph.nodes));
    setEdges(edges => {
      const ids = new Set(edges.map(edge => edge.id));
      return [...edges.map(edge => edge.selected ? { ...edge, selected: false } : edge), ...graph.edges.filter(edge => !ids.has(edge.id))];
    });
  }, [course, progress, getNodes, getEdges, getNodesBounds, setNodes, setEdges]);

  // Track a dragged node with the coach, but only move the camera when navigating.
  const last = useRef('');
  useLayoutEffect(() => {
    if (progress.finished || x === undefined || y === undefined || !w || !h || !width || !height) return;
    const key = [id, focus, width, height].join('/');
    if (last.current === key) return;
    const narrow = width < 760;
    const left = narrow ? 12 : 402;
    const top = narrow ? height * .39 : 88;
    const right = width >= 1160 ? 336 : 16;
    const available = width - left - right;
    const zoom = Math.max(.15, Math.min(1, available / (w + 348), (height - top - 76) / h));
    const duration = reduced ? 0 : last.current ? 650 : 450;
    last.current = key;
    void setViewport({ x: left + available / 2 - (x + (w + 332) / 2) * zoom,
      y: (top + height - 76) / 2 - (y + h / 2) * zoom, zoom }, { duration, interpolate: 'smooth' });
  }, [id, focus, width, height, x, y, w, h, reduced, setViewport, progress.finished]);
  return <ViewportPortal><AnimatePresence>
    {!progress.finished && x !== undefined && y !== undefined && w && h && <motion.aside key={progress.step}
      className="nc-coach nodrag nopan nowheel" aria-live="polite"
      style={{ left: x + w + 12, ...(current.run ? { top: y + h - 10, translateY: '-100%' } : { top: y + 28 }) }}
      data-run={!!current.run} initial={{ opacity: 0, x: reduced ? 0 : -5 }}
      animate={{ opacity: 1, x: 0, transition: { delay: reduced ? 0 : .41, duration: reduced ? 0 : .17 } }}
      exit={{ opacity: 0, pointerEvents: 'none', transition: { duration: reduced ? 0 : .1 } }}>
      <strong>{current.title}</strong><p>{current.body}</p>
      {!current.run && <button className="nc-small" disabled={!ready} onClick={advance}>继续</button>}
    </motion.aside>}
  </AnimatePresence></ViewportPortal>;
}
