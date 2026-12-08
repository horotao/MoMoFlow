import { type CSSProperties, useCallback, useEffect, useRef, useState } from 'react';
import { HugeiconsIcon } from '@hugeicons/react';
import { GraduationCapIcon } from '@hugeicons/core-free-icons';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { Check, ChevronLeft, GraduationCap, X } from 'lucide-react';
import { advance, initial, lessons, photo, readProgress, resume, type Lesson, type Progress } from './lessons';
import { restoreCompletedLessons } from './lessonGraph';
import './nodecademy.css';

const storageKey = 'momoflow.nodecademy.v1';
function load() {
  let saved: Record<string, Progress> = {};
  try { saved = JSON.parse(localStorage.getItem(storageKey) ?? '{}') ?? {}; } catch { /* Storage is optional. */ }
  return Object.fromEntries(lessons.map(course => [course.id, readProgress(course, saved[course.id])]));
}
const cap = <HugeiconsIcon icon={GraduationCapIcon} size={19} strokeWidth={1.6} aria-hidden="true" />;
function bars({ count, current }: { count: number; current: number }) {
  return <div className="nc-bars" aria-hidden="true">{Array.from({ length: count }, (_, i) =>
    <span key={i} data-state={i < current ? 'done' : i === current ? 'current' : undefined} />)}</div>;
}

function updateCatalogEdges(list: HTMLDivElement) {
  const remaining = list.scrollHeight - list.clientHeight - list.scrollTop;
  list.toggleAttribute('data-scrolled', list.scrollTop > 0);
  list.style.setProperty('--nc-fade', remaining > 1 ? Math.min(56, remaining) + 'px' : '0px');
}

export function useNodecademy() {
  const catalogObserver = useRef<ResizeObserver | null>(null);
  const observeCatalog = useCallback((list: HTMLDivElement | null) => {
    catalogObserver.current?.disconnect();
    catalogObserver.current = null;
    if (!list) return;
    const observer = new ResizeObserver(() => updateCatalogEdges(list));
    observer.observe(list);
    for (const child of list.children) observer.observe(child);
    catalogObserver.current = observer;
  }, []);
  const [records, setRecords] = useState(load);
  const [open, setOpen] = useState(false);
  const [course, setCourse] = useState<Lesson>();
  const [playing, setPlaying] = useState(false);
  const [focus, setFocus] = useState(0);
  const trigger = useRef<HTMLButtonElement>(null);
  const reduced = useReducedMotion();
  const progress = course ? records[course.id] : initial;
  const finished = playing && progress.finished;
  const completed = lessons.filter(item => records[item.id].done).length;
  const next = lessons.find(item => !records[item.id].done);
  const view = !course ? 'list' : !playing ? 'detail' : finished ? 'complete' : 'steps';
  const reset = useCallback(() => { setCourse(undefined); setPlaying(false); }, []);
  function update(value: Progress) {
    if (!course) return;
    const changed = { ...records, [course.id]: value };
    setRecords(changed);
    try { localStorage.setItem(storageKey, JSON.stringify(changed)); } catch { /* Keep session progress. */ }
    setFocus(i => i + 1);
  }
  const close = useCallback(() => {
    setOpen(false);
    reset();
    requestAnimationFrame(() => trigger.current?.focus({ preventScroll: true }));
  }, [reset]);
  useEffect(() => {
    function shortcut(event: KeyboardEvent) {
      if (event.repeat || event.metaKey || event.ctrlKey || event.altKey || !event.shiftKey || event.code !== 'Digit6'
        || (event.target instanceof Element && event.target.closest('input,textarea,[contenteditable=true]')) || document.querySelector('dialog[open]')) return;
      event.preventDefault();
      if (open) close(); else setOpen(true);
    }
    window.addEventListener('keydown', shortcut, true);
    return () => window.removeEventListener('keydown', shortcut, true);
  }, [open, close]);

  const button = <button type="button" className="nc-entry" ref={trigger} aria-label="Nodecademy" aria-pressed={open}
    aria-keyshortcuts="Shift+6" title="Nodecademy  ⇧6" onClick={() => open ? close() : setOpen(true)}>
    <GraduationCap size={20} aria-hidden="true" />
  </button>;
  const back = <button className="nc-back" onClick={reset}><ChevronLeft size={14} />全部课程</button>;
  const transition = { duration: reduced ? 0 : .2 };
  return {
    restore: (nodes: Parameters<typeof restoreCompletedLessons>[0]) => restoreCompletedLessons(nodes, records),
    session: playing && course ? { course, progress, focus, advance: () => update(advance(course, progress)) } : null,
    button,
    content: <>
      <AnimatePresence>{open && <motion.aside role="dialog" aria-label="Nodecademy" className="nc-panel"
        initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={transition}>
        <motion.div layout="size" className="nc-shell" transition={transition}>
          <motion.div key={view} className={'nc-page nc-' + view} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={transition}>
            {!course ? <>
              <div className="nc-scroll nc-catalog" ref={observeCatalog} onScroll={event => updateCatalogEdges(event.currentTarget)}>
                <header><span className="nc-ring" style={{ background: 'conic-gradient(#46a758 ' + completed / lessons.length * 360 + 'deg, var(--nc-line) 0)' }}><span>{cap}</span></span>
                  <div><h3>Nodecademy</h3>已完成 {completed} / {lessons.length} 节课程</div></header>
                <p>从生成第一张图片到用动作节点调色，跟着课程边做边学，逐个掌握节点的用法。</p>
                {lessons.map(item => {
                  const state = records[item.id];
                  return <button className="nc-card" key={item.id} data-next={item === next}
                    style={{ '--nc-cover-image': `url("${photo(item.cover)}")` } as CSSProperties} onClick={() => setCourse(item)}>
                    <span className="nc-cover" data-cover={item.cover}><img src={photo(item.cover)} alt="" />
                      {(state.done || item === next) && <span>{state.done ? <><Check size={12} />已完成</> : '下一课'}</span>}</span>
                    <span className="nc-caption"><strong>{item.title}</strong><span className="nc-description">{item.description}</span>
                      {state.done ? bars({ count: item.steps.length, current: item.steps.length }) : <span className="nc-primary">{state.reached ? '继续' : '开始'}</span>}
                    </span>
                  </button>;
                })}
              </div>
            </> : view === 'steps' ? <div className="nc-scroll">
              {back}
              <h3>{course.title}<small>{progress.step + 1} / {course.steps.length}</small></h3>
              {bars({ count: course.steps.length, current: progress.step })}
              <p>跟随画布上的引导完成操作。每个节点旁都有对应的步骤说明。</p>
              {course.steps.map((step, i) => <button key={step.title} className="nc-step" disabled={i > progress.reached}
                aria-current={i === progress.step ? 'step' : undefined} onClick={() => update({ ...progress, step: i })}>
                <span>{i < progress.step && <Check size={11} strokeWidth={2.5} />}</span>{step.title}
              </button>)}
            </div> : <>
              <div className="nc-scroll">
                {back}
                {!finished && <h3>{course.title}</h3>}
                <img className="nc-poster" src={photo(course.cover)} alt={course.title} />
                {finished ? <><h3>课程完成</h3><p>{course.summary}{course.steps.some(step => step.run) && '再次运行将使用当前模型，可能产生费用。'}</p><button className="nc-small" onClick={reset}>返回课程列表</button></>
                  : <><p>在这节课中，你将学会</p><ul>{course.goals.map(goal => <li key={goal}>{goal}</li>)}</ul></>}
              </div>
              {!finished && <button className="nc-primary" onClick={() => {
                const saved = resume(progress);
                update({ ...saved, session: saved.session ?? crypto.randomUUID() });
                setPlaying(true);
              }}>{resume(progress).reached ? '继续' : '开始'}</button>}
            </>}
          </motion.div>
          <button className="nc-close" aria-label="关闭 Nodecademy" onClick={close}><X size={14} /></button>
        </motion.div>
      </motion.aside>}</AnimatePresence>
    </>,
  };
}
