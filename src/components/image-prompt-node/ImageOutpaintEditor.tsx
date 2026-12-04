import { createPortal } from 'react-dom';
import { BackgroundRemovalScan } from './BackgroundRemovalScan';
import { ImageInspectorElement } from './ImageInspectorContext';
import { useContext, useEffect, useId, useLayoutEffect, useRef, useState, type PointerEvent, type ReactNode, type RefObject } from 'react';
import { imageFrameHandles } from '../../nodes/imageCrop';
import { resizeMargins, zeroMargins, type Margins, type OutpaintHandle } from '../../nodes/imageOutpaintGeometry';
import type { FileAsset } from '../../nodes/types';
import { ImagePromptGenerateControl } from './ImagePromptGenerateControl';
import { useImageEditorMode } from './useImageEditorMode';
import './image-outpaint.css';

export function ImageOutpaintEditor({ scanCanvas, finishingScan, source, size, saving, error, advancedOptions, onSubmit, onCancel, onError }: {
  source: FileAsset; size: { width: number; height: number }; saving: boolean; error: string;
  advancedOptions: ReactNode;
  scanCanvas: RefObject<HTMLCanvasElement>; finishingScan: boolean;
  onSubmit: (prompt: string, margins: Margins, quantity: number) => void;
  onCancel: (restoreFocus?: boolean) => void; onError: () => void;
}) {
  const root = useRef<HTMLDivElement>(null);
  useImageEditorMode(root);
  const inspector = useContext(ImageInspectorElement);
  const pattern = useId();
  const [margins, setMargins] = useState(zeroMargins);
  const [prompt, setPrompt] = useState('');
  const [quantity, setQuantity] = useState(1);
  const drag = useRef<{ pointer: number; handle: OutpaintHandle; start: Margins; x: number; y: number }>();
  const actions = useRef({ saving, onCancel });
  actions.current = { saving, onCancel };
  const expanded = Object.values(margins).some(value => value > 0);

  useLayoutEffect(() => {
    const mount = root.current?.parentElement;
    if (!mount) return;
    for (const [side, length] of Object.entries(margins)) mount.style.setProperty(`--outpaint-${side}`, `${length}px`);
    return () => { for (const side of Object.keys(zeroMargins)) mount.style.removeProperty(`--outpaint-${side}`); };
  }, [margins]);

  useEffect(() => {
    const editor = root.current!;
    editor.focus({ preventScroll: true });
    function key(event: KeyboardEvent) {
      if (document.querySelector('[role="menu"]:not([data-state="closed"]), dialog[open], .generation-option-menu')) return;
      if (event.key === 'Escape') {
        event.preventDefault(); event.stopImmediatePropagation();
        actions.current.onCancel();
      } else if (event.code === 'Space' && !drag.current && !(event.target instanceof Element && event.target.closest('textarea, input, [contenteditable], .image-inspector'))) {
        editor.setAttribute('data-panning', 'true');
        event.preventDefault();
      }
    }
    function outside(event: globalThis.PointerEvent) {
      if (event.button !== 0 || drag.current || editor.hasAttribute('data-panning') || actions.current.saving) return;
      if (!(event.target instanceof Element) || editor.contains(event.target)
        || event.target.closest('.image-inspector, .canvas-navigation, .generation-option-menu, [role=menu]')
        || editor.closest('.react-flow__node')?.contains(event.target)) return;
      actions.current.onCancel(false);
    }
    function resetPan() { editor.removeAttribute('data-panning'); }
    function keyUp(event: KeyboardEvent) { if (event.code === 'Space') resetPan(); }
    window.addEventListener('keydown', key, true);
    window.addEventListener('keyup', keyUp, true);
    window.addEventListener('blur', resetPan);
    window.addEventListener('pointerdown', outside, true);
    return () => {
      window.removeEventListener('keydown', key, true);
      window.removeEventListener('keyup', keyUp, true);
      window.removeEventListener('blur', resetPan);
      window.removeEventListener('pointerdown', outside, true);
    };
  }, []);

  function pointerPosition(event: PointerEvent) {
    const bounds = root.current!.getBoundingClientRect();
    return { x: (event.clientX - bounds.left) * size.width / bounds.width, y: (event.clientY - bounds.top) * size.height / bounds.height };
  }
  function start(event: PointerEvent<HTMLButtonElement>, handle: OutpaintHandle) {
    if (drag.current || saving || event.button !== 0 || !root.current) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = { pointer: event.pointerId, handle, start: margins, ...pointerPosition(event) };
  }
  function update(event: PointerEvent) {
    const g = drag.current;
    if (!g || g.pointer !== event.pointerId) return;
    const point = pointerPosition(event);
    setMargins(resizeMargins(g.start, g.handle, point.x - g.x, point.y - g.y));
  }
  function finish(event: PointerEvent, cancel = false) {
    const g = drag.current;
    if (!g || g.pointer !== event.pointerId) return;
    if (cancel) setMargins(g.start);
    else update(event);
    drag.current = undefined;
  }
  return <div ref={root} className="image-outpaint-editor image-edit-mode nodrag" role="group" aria-label="扩图" tabIndex={-1}
    aria-busy={saving} onDoubleClick={event => event.stopPropagation()}
    onPointerDown={event => { if (event.button === 0) event.stopPropagation(); }}
    onKeyDown={event => { if (event.code !== 'Space' || event.target instanceof HTMLTextAreaElement) event.stopPropagation(); }}>
    {inspector && createPortal(advancedOptions, inspector)}
    <div className="image-outpaint-frame">
      <svg className="image-outpaint-fill" aria-hidden="true">
        <defs><pattern id={pattern} width="60" height="30" patternUnits="userSpaceOnUse">
          <path d="M9 7.5h12m-6 -6v12M39 22.5h12m-6 -6v12" />
        </pattern></defs>
        <rect width="100%" height="100%" fill={`url(#${pattern})`} />
      </svg>
      <img src={source.url} alt={source.name} draggable={false} onError={onError}
        style={{ left: margins.left, top: margins.top, ...size }} />
      {imageFrameHandles.map(({ id, label, x, y }) => <button key={id} type="button" className="image-outpaint-handle nopan"
        aria-label={`扩图${label}手柄`} data-handle={id} style={{ left: `${x * 100}%`, top: `${y * 100}%` }} disabled={saving}
        onPointerDown={event => start(event, id)} onPointerMove={update} onPointerUp={event => finish(event)}
        onPointerCancel={event => finish(event, true)} onLostPointerCapture={event => finish(event, true)}
        onKeyDown={event => {
          if (!event.key.startsWith('Arrow')) return;
          event.preventDefault();
          const step = event.shiftKey ? 10 : 1;
          const dx = event.key === 'ArrowLeft' ? -step : event.key === 'ArrowRight' ? step : 0;
          const dy = event.key === 'ArrowUp' ? -step : event.key === 'ArrowDown' ? step : 0;
          setMargins(current => resizeMargins(current, id, dx, dy));
        }} />)}
      {expanded && <form className="image-outpaint-prompt image-inpaint-prompt image-node-actions nodrag nopan nowheel"
        onSubmit={event => { event.preventDefault(); if (!saving) onSubmit(prompt.trim(), margins, quantity); }}>
        <div className="image-inpaint-text"><textarea aria-label="扩图提示词" placeholder="想补充什么？留空将自动延展画面" rows={1}
          value={prompt} maxLength={32000} disabled={saving} onChange={event => setPrompt(event.target.value)}
          onKeyDown={event => {
            if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
              event.preventDefault(); event.currentTarget.form?.requestSubmit();
            }
          }} /></div>
        <ImagePromptGenerateControl quantity={quantity} onQuantityChange={setQuantity} canChangeQuantity={!saving}
          canSend={!saving} sendType="submit" sendLabel={error ? '重试分析' : '生成扩图'} />
        {error && <p className="image-inpaint-error" role="alert">{error}</p>}
      </form>}
    </div>
    {saving && <BackgroundRemovalScan canvasRef={scanCanvas} finishing={finishingScan} />}
  </div>;
}
