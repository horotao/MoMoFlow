import { Check, ChevronDown, Eraser, Move, Scissors } from 'lucide-react';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { Node as ProseNode } from '@tiptap/pm/model';
import { EditorState, Plugin, TextSelection } from '@tiptap/pm/state';
import { Decoration, DecorationSet, EditorView, type NodeView } from '@tiptap/pm/view';
import { baseKeymap } from '@tiptap/pm/commands';
import { history, redo, undo } from '@tiptap/pm/history';
import { keymap } from '@tiptap/pm/keymap';
import { useAnchorPositionObserver } from '../image-prompt-node/useAnchorPositionObserver';
import { ScrollArea } from '../ui/scroll-area';
import {
  createElementEditDoc,
  docElementRefIds,
  ELEMENT_EDIT_MAX_LENGTH,
  ELEMENT_REF_SYNC_META,
  elementEditSchema,
  elementRefText,
  hasAnyTypedText,
  normalizeEditLineEndings,
  serializeElementEditPrompt,
  syncElementRefsTransaction,
} from './elementEditDoc';
import type { ElementQuickAction } from './transform';
import '../image-prompt-node/image-inpaint.css';

const REF_ACTIONS: readonly { id: ElementQuickAction; label: string }[] = [
  { id: 'extract', label: '提取' },
  { id: 'remove', label: '移除' },
];

const SUGGESTION = '把选中的元素改成暖色';
const SVG_NS = 'http://www.w3.org/2000/svg';

type ElementEditReference = {
  moving: boolean;
  action?: ElementQuickAction;
  id: number;
  label: string;
  reopen: () => void;
  remove: () => void;
  setAction: (action: ElementQuickAction) => void;
};

type SvgCircleSpec = readonly [cx: number, cy: number, r: number];

function createSvgIcon(
  size: number,
  paths: readonly string[],
  circles: readonly SvgCircleSpec[] = [],
): SVGSVGElement {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('width', String(size));
  svg.setAttribute('height', String(size));
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '2');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.setAttribute('aria-hidden', 'true');
  for (const [cx, cy, r] of circles) {
    const circle = document.createElementNS(SVG_NS, 'circle');
    circle.setAttribute('cx', String(cx));
    circle.setAttribute('cy', String(cy));
    circle.setAttribute('r', String(r));
    svg.appendChild(circle);
  }
  for (const d of paths) {
    const path = document.createElementNS(SVG_NS, 'path');
    path.setAttribute('d', d);
    svg.appendChild(path);
  }
  return svg;
}

const MOVE_ICON_PATHS = [
  'M12 2v20',
  'm15 19-3 3-3-3',
  'm19 9 3 3-3 3',
  'M2 12h20',
  'm5 9-3 3 3 3',
  'm9 5 3-3 3 3',
] as const;

const SCISSORS_ICON_PATHS = [
  'M8.12 8.12 12 12',
  'M20 4 8.12 15.88',
  'M14.8 14.8 20 20',
] as const;

const SCISSORS_ICON_CIRCLES: readonly SvgCircleSpec[] = [
  [6, 6, 3],
  [6, 18, 3],
];

const ERASER_ICON_PATHS = [
  'M21 21H8a2 2 0 0 1-1.42-.587l-3.994-3.999a2 2 0 0 1 0-2.828l10-10a2 2 0 0 1 2.829 0l5.999 6a2 2 0 0 1 0 2.828L12.834 21',
  'm5.082 11.09 8.828 8.828',
] as const;

const CHEVRON_DOWN_ICON_PATHS = ['m6 9 6 6 6-6'] as const;

const parseRefAction = (value: unknown): ElementQuickAction | undefined =>
  value === 'extract' || value === 'remove' ? value : undefined;

function createElementRefNodeView(
  initialNode: ProseNode,
  getLatest: () => {
    busy: boolean;
    scanning: boolean;
    references: readonly ElementEditReference[];
    onToggleMenu: (id: number, anchor: HTMLButtonElement, keyboard: boolean) => void;
  },
): NodeView {
  let node = initialNode;
  const dom = document.createElement('span');
  dom.className = 'element-move-ref';
  dom.contentEditable = 'false';

  const mainBtn = document.createElement('button');
  mainBtn.type = 'button';
  mainBtn.className = 'element-move-ref-main';

  const moveIcon = createSvgIcon(13, MOVE_ICON_PATHS);
  const scissorsIcon = createSvgIcon(13, SCISSORS_ICON_PATHS, SCISSORS_ICON_CIRCLES);
  const eraserIcon = createSvgIcon(13, ERASER_ICON_PATHS);
  const labelSpan = document.createElement('span');
  mainBtn.appendChild(labelSpan);

  const menuBtn = document.createElement('button');
  menuBtn.type = 'button';
  menuBtn.className = 'element-move-ref-menu';
  menuBtn.setAttribute('aria-haspopup', 'menu');
  menuBtn.setAttribute('aria-expanded', 'false');
  menuBtn.dataset.state = 'closed';
  menuBtn.appendChild(createSvgIcon(12, CHEVRON_DOWN_ICON_PATHS));

  dom.append(mainBtn, menuBtn);

  const render = () => {
    const id = Number(node.attrs.id);
    const label = String(node.attrs.label);
    const moving = Boolean(node.attrs.moving);
    const action = parseRefAction(node.attrs.action);
    dom.dataset.elementRefId = String(id);
    dom.dataset.elementRefAction = action ?? (moving ? 'move' : '');
    mainBtn.title = action === 'extract' ? `已标记提取“${label}”`
      : action === 'remove' ? `已标记移除“${label}”`
      : moving ? `调整移动“${label}”`
      : `选中元素“${label}”`;
    menuBtn.setAttribute('aria-label', `“${label}”的操作选项`);
    labelSpan.textContent = elementRefText({ label, moving, action });
    const activeIcon = action === 'extract' ? scissorsIcon
      : action === 'remove' ? eraserIcon
      : moving ? moveIcon
      : null;
    for (const icon of [moveIcon, scissorsIcon, eraserIcon]) {
      if (icon === activeIcon) {
        if (!icon.parentNode) mainBtn.insertBefore(icon, labelSpan);
      } else if (icon.parentNode) {
        icon.remove();
      }
    }
  };

  mainBtn.addEventListener('click', event => {
    event.preventDefault();
    event.stopPropagation();
    const { busy, references } = getLatest();
    if (busy) return;
    references.find(item => item.id === Number(node.attrs.id))?.reopen();
  });

  menuBtn.addEventListener('pointerdown', event => {
    event.preventDefault();
    event.stopPropagation();
  });

  menuBtn.addEventListener('click', event => {
    event.preventDefault();
    event.stopPropagation();
    const { busy, scanning, onToggleMenu } = getLatest();
    if (busy || scanning) return;
    onToggleMenu(Number(node.attrs.id), menuBtn, event.detail === 0);
  });

  menuBtn.addEventListener('keydown', event => {
    if (event.key !== 'ArrowDown') return;
    event.preventDefault();
    event.stopPropagation();
    const { busy, scanning, onToggleMenu } = getLatest();
    if (busy || scanning) return;
    onToggleMenu(Number(node.attrs.id), menuBtn, true);
  });

  render();

  return {
    dom,
    update(nextNode) {
      if (nextNode.type !== node.type) return false;
      node = nextNode;
      render();
      return true;
    },
    stopEvent(event) {
      return event.target instanceof Element && Boolean(event.target.closest('button'));
    },
    ignoreMutation: () => true,
  };
}

function createPlaceholderPlugin() {
  return new Plugin({
    props: {
      decorations(state) {
        if (hasAnyTypedText(state.doc)) return DecorationSet.empty;
        const widget = Decoration.widget(
          state.doc.content.size,
          () => {
            const span = document.createElement('span');
            span.className = 'element-edit-placeholder image-node-suggestion';
            span.contentEditable = 'false';
            span.setAttribute('aria-hidden', 'true');

            const label = document.createElement('span');
            label.className = 'image-node-suggestion-label';
            label.textContent = `试试「${SUGGESTION}」`;

            const kbd = document.createElement('kbd');
            kbd.textContent = 'tab';

            span.append(label, kbd);
            return span;
          },
          { side: 1, ignoreSelection: true },
        );
        return DecorationSet.create(state.doc, [widget]);
      },
    },
  });
}

function ElementRefActionMenu({
  anchor,
  label,
  moving,
  action,
  keyboard,
  disabled,
  onSelect,
  onClose,
}: {
  anchor: HTMLButtonElement;
  label: string;
  moving: boolean;
  action?: ElementQuickAction;
  keyboard: boolean;
  disabled: boolean;
  onSelect: (action: ElementQuickAction) => void;
  onClose: (restoreFocus?: boolean) => void;
}) {
  const anchorRef = useRef<HTMLButtonElement>(anchor);
  anchorRef.current = anchor;
  const panelRef = useRef<HTMLDivElement>(null);
  const [position, setPosition] = useState<{ left: number; top: number; minWidth: number; above: boolean } | null>(null);

  useAnchorPositionObserver(
    anchorRef,
    () => {
      if (!anchor.isConnected) {
        onClose(false);
        return;
      }
      const chip = anchor.closest<HTMLElement>('.element-move-ref');
      const chipRect = chip?.getBoundingClientRect() ?? anchor.getBoundingClientRect();
      const viewportRect = anchor.closest<HTMLElement>('.element-edit-scroll-viewport')?.getBoundingClientRect();
      if (
        (chipRect.width === 0 && chipRect.height === 0)
        || chipRect.bottom < 0
        || chipRect.top > window.innerHeight
        || chipRect.right < 0
        || chipRect.left > window.innerWidth
        || (viewportRect && (chipRect.bottom <= viewportRect.top + 4 || chipRect.top >= viewportRect.bottom - 4))
      ) {
        onClose(false);
        return;
      }
      const minWidth = Math.max(Math.ceil(chipRect.width), 96);
      const menuWidth = Math.max(panelRef.current?.offsetWidth || 0, minWidth);
      const menuHeight = panelRef.current?.offsetHeight || 88;
      const spaceBelow = window.innerHeight - chipRect.top - 8;
      const above = spaceBelow < menuHeight && chipRect.bottom - 8 > spaceBelow;
      const next = {
        left: Math.max(8, Math.min(chipRect.left, window.innerWidth - menuWidth - 8)),
        top: above ? chipRect.bottom : chipRect.top,
        minWidth,
        above,
      };
      setPosition(current =>
        current
        && current.left === next.left
        && current.top === next.top
        && current.minWidth === next.minWidth
        && current.above === next.above
          ? current
          : next,
      );
    },
    () => [panelRef.current],
  );

  useEffect(() => {
    if (!keyboard || !position) return;
    panelRef.current?.querySelector<HTMLButtonElement>('[role="menuitemcheckbox"]:not(:disabled)')?.focus({ preventScroll: true });
  }, [keyboard, position]);

  useEffect(() => {
    const outside = (event: PointerEvent) => {
      const target = event.target;
      if (!(target instanceof Element)) return;
      if (panelRef.current?.contains(target) || target.closest('.element-move-ref-menu')) return;
      onClose(false);
    };
    const keyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      event.stopPropagation();
      onClose(true);
    };
    document.addEventListener('pointerdown', outside, true);
    document.addEventListener('keydown', keyDown, true);
    return () => {
      document.removeEventListener('pointerdown', outside, true);
      document.removeEventListener('keydown', keyDown, true);
    };
  }, [onClose]);

  const displayLabel = elementRefText({ label, moving, action });

  return createPortal(
    <div
      ref={panelRef}
      role="menu"
      aria-label={`“${label}”的操作选项`}
      aria-orientation="vertical"
      data-side={position?.above ? 'top' : 'bottom'}
      data-keyboard={keyboard || undefined}
      className="element-edit-ref-menu nodrag nopan nowheel"
      style={position ? { left: position.left, top: position.top, minWidth: position.minWidth } : { left: 0, top: 0, visibility: 'hidden' }}
      onPointerDown={e => e.stopPropagation()}
      onClick={e => e.stopPropagation()}
      onDoubleClick={e => e.stopPropagation()}
      onWheel={e => e.stopPropagation()}
      onKeyDown={e => {
        e.stopPropagation();
        if (e.key === 'Tab') {
          onClose(false);
          return;
        }
        if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key)) return;
        const items = [...(panelRef.current?.querySelectorAll<HTMLButtonElement>('[role="menuitemcheckbox"]:not(:disabled)') ?? [])];
        if (!items.length) return;
        e.preventDefault();
        const current = items.indexOf(document.activeElement as HTMLButtonElement);
        const next = e.key === 'Home' ? 0
          : e.key === 'End' ? items.length - 1
          : (current + (e.key === 'ArrowUp' ? -1 : 1) + items.length) % items.length;
        items[next].focus({ preventScroll: true });
      }}
    >
      <button
        type="button"
        className="element-edit-ref-menu-header"
        aria-label={`收起“${label}”的操作选项`}
        onClick={() => onClose(true)}
      >
        <span className="element-edit-ref-menu-label">
          {action === 'extract' ? <Scissors size={13} aria-hidden="true" />
            : action === 'remove' ? <Eraser size={13} aria-hidden="true" />
            : moving ? <Move size={13} aria-hidden="true" /> : null}
          <span>{displayLabel}</span>
        </span>
        <span className="element-edit-ref-menu-chevron" aria-hidden="true">
          <ChevronDown size={12} />
        </span>
      </button>
      <div className="element-edit-ref-menu-divider" aria-hidden="true" />
      <div className="element-edit-ref-menu-list">
        {REF_ACTIONS.map(item => {
          const checked = action === item.id;
          return (
            <button
              key={item.id}
              type="button"
              role="menuitemcheckbox"
              aria-checked={checked}
              data-active={checked || undefined}
              className="element-edit-ref-menu-item"
              disabled={disabled}
              onClick={() => {
                onSelect(item.id);
                onClose(false);
              }}
            >
              {item.id === 'extract' ? <Scissors size={13} aria-hidden="true" /> : <Eraser size={13} aria-hidden="true" />}
              <span>{item.label}</span>
              {checked && <Check size={12} className="element-edit-ref-menu-check" aria-hidden="true" />}
            </button>
          );
        })}
      </div>
    </div>,
    document.body,
  );
}

export function ElementEditPrompt({ text, setText, busy, scanning, ready, canToggleAction, references, submit }: {
  text: string;
  setText: (v: string) => void;
  references: ElementEditReference[];
  busy: boolean;
  scanning: boolean;
  ready: boolean;
  canToggleAction: boolean;
  submit: () => void;
}) {
  const editorHostRef = useRef<HTMLDivElement>(null);
  const viewRef = useRef<EditorView>();
  const lastReportedTextRef = useRef(text);
  const [openRefMenu, setOpenRefMenu] = useState<{ id: number; anchor: HTMLButtonElement; keyboard: boolean } | null>(null);

  const toggleMenu = useCallback((id: number, anchor: HTMLButtonElement, keyboard: boolean) => {
    setOpenRefMenu(current => (current?.id === id ? null : { id, anchor, keyboard }));
  }, []);

  const closeMenu = useCallback((restoreFocus = false) => {
    setOpenRefMenu(current => {
      if (restoreFocus && current?.anchor.isConnected) {
        current.anchor.focus({ preventScroll: true });
      }
      return null;
    });
  }, []);

  const latest = useRef({ text, setText, busy, scanning, ready, references, submit, onToggleMenu: toggleMenu });
  latest.current = { text, setText, busy, scanning, ready, references, submit, onToggleMenu: toggleMenu };

  useLayoutEffect(() => {
    const doc = createElementEditDoc(latest.current.references, latest.current.text);
    const editor = new EditorView(editorHostRef.current!, {
      state: EditorState.create({
        schema: elementEditSchema,
        doc,
        selection: TextSelection.atEnd(doc),
        plugins: [
          history(),
          keymap({
            'Mod-z': undo,
            'Shift-Mod-z': redo,
            'Mod-y': redo,
            ...baseKeymap,
          }),
          createPlaceholderPlugin(),
        ],
      }),
      attributes: {
        class: 'element-edit-editor nodrag nopan nowheel',
        role: 'textbox',
        'aria-label': '图片修改要求',
        'aria-multiline': 'true',
      },
      editable: () => !latest.current.busy,
      nodeViews: {
        elementRef: node => createElementRefNodeView(node, () => latest.current),
      },
      dispatchTransaction(tr) {
        const prevState = editor.state;
        const nextState = prevState.apply(tr);
        const isSync = Boolean(tr.getMeta(ELEMENT_REF_SYNC_META));

        if (tr.docChanged && !isSync && nextState.doc.textContent.length > ELEMENT_EDIT_MAX_LENGTH) {
          return;
        }

        editor.updateState(nextState);

        if (tr.docChanged) {
          if (!isSync) {
            const prevIds = docElementRefIds(prevState.doc);
            const nextIds = docElementRefIds(nextState.doc);
            for (const id of prevIds) {
              if (!nextIds.has(id)) {
                latest.current.references.find(item => item.id === id)?.remove();
              }
            }
          }
          const serialized = serializeElementEditPrompt(nextState.doc);
          if (serialized !== lastReportedTextRef.current) {
            lastReportedTextRef.current = serialized;
            latest.current.setText(serialized);
          }
        }
      },
      handleKeyDown(view, event) {
        if (event.isComposing || view.composing || latest.current.busy) return false;
        if (event.key === 'Tab' && !event.shiftKey && !hasAnyTypedText(view.state.doc)) {
          event.preventDefault();
          const insertPos = view.state.doc.content.size;
          const tr = view.state.tr.insertText(SUGGESTION, insertPos).scrollIntoView();
          view.dispatch(tr);
          return true;
        }
        if (event.key === 'Enter' && !event.metaKey && !event.ctrlKey && !event.altKey) {
          event.preventDefault();
          if (event.shiftKey) {
            view.dispatch(view.state.tr.insertText('\n').scrollIntoView());
          } else if (latest.current.ready) {
            latest.current.submit();
          }
          return true;
        }
        return false;
      },
      handlePaste(view, event) {
        if (latest.current.busy) return true;
        const raw = normalizeEditLineEndings(event.clipboardData?.getData('text/plain') ?? '');
        if (!raw) return true;
        const selectedLen = view.state.doc.textBetween(view.state.selection.from, view.state.selection.to, '\n', '').length;
        const remaining = ELEMENT_EDIT_MAX_LENGTH - (view.state.doc.textContent.length - selectedLen);
        if (remaining <= 0) return true;
        view.dispatch(view.state.tr.insertText(raw.slice(0, remaining)).scrollIntoView());
        return true;
      },
      handleDOMEvents: {
        mousedown(view, event) {
          if (event.button !== 0 || event.shiftKey || !view.editable || view.composing) return false;
          const { doc } = view.state;
          if (!doc.childCount || hasAnyTypedText(doc)) return false;
          const lastRef = view.nodeDOM(doc.content.size - 1);
          if (!(lastRef instanceof HTMLElement)) return false;
          const rect = lastRef.getBoundingClientRect();
          if (event.clientY < rect.top || (event.clientY <= rect.bottom && event.clientX < rect.right)) return false;

          // Chrome can place the caret before an atomic chip when its non-editable hint is clicked.
          event.preventDefault();
          view.dispatch(view.state.tr.setSelection(TextSelection.atEnd(doc)));
          view.focus();
          return true;
        },
        compositionstart: view => {
          view.dom.classList.add('is-composing');
          return false;
        },
        compositionend: view => {
          view.dom.classList.remove('is-composing');
          queueMicrotask(() => {
            if (!viewRef.current) return;
            const tr = syncElementRefsTransaction(view.state, latest.current.references);
            if (tr) view.dispatch(tr);
          });
          return false;
        },
      },
    });

    viewRef.current = editor;
    return () => {
      editor.destroy();
      viewRef.current = undefined;
    };
  }, []);

  useLayoutEffect(() => {
    const editor = viewRef.current;
    if (!editor) return;

    editor.setProps({ editable: () => !busy });
    editor.dom.classList.toggle('is-busy', busy);
    for (const btn of editor.dom.querySelectorAll<HTMLButtonElement>('.element-move-ref button')) {
      btn.disabled = busy;
    }

    if (editor.composing) return;

    if (text === '' && lastReportedTextRef.current !== '') {
      lastReportedTextRef.current = '';
      const doc = createElementEditDoc(references, '');
      editor.updateState(EditorState.create({
        schema: elementEditSchema,
        doc,
        selection: TextSelection.atEnd(doc),
        plugins: editor.state.plugins,
      }));
      return;
    }

    const tr = syncElementRefsTransaction(editor.state, references);
    if (tr) editor.dispatch(tr);
  }, [references, text, busy]);

  const activeMenuRef = !busy && !scanning && openRefMenu
    ? references.find(item => item.id === openRefMenu.id)
    : undefined;

  useEffect(() => {
    if (openRefMenu && !activeMenuRef) setOpenRefMenu(null);
  }, [openRefMenu, activeMenuRef]);

  useLayoutEffect(() => {
    const editor = viewRef.current;
    if (!editor) return;
    for (const chip of editor.dom.querySelectorAll<HTMLElement>('.element-move-ref')) {
      const isOpen = Boolean(activeMenuRef && openRefMenu && Number(chip.dataset.elementRefId) === openRefMenu.id);
      const trigger = chip.querySelector<HTMLButtonElement>('.element-move-ref-menu');
      if (trigger) {
        trigger.setAttribute('aria-expanded', String(isOpen));
        trigger.dataset.state = isOpen ? 'open' : 'closed';
      }
    }
  }, [activeMenuRef, openRefMenu, references]);

  return <div className="element-edit-dock nodrag nopan nowheel"
    onPointerDown={e => e.stopPropagation()} onClick={e => e.stopPropagation()}
    onDoubleClick={e => e.stopPropagation()} onWheel={e => e.stopPropagation()}
    onKeyDown={e => e.stopPropagation()}>
    <form className="image-inpaint-prompt image-node-actions"
      onMouseDown={e => {
        if (!(e.target as Element).closest('button, .ProseMirror, [data-slot="scroll-area-scrollbar"]')) {
          e.preventDefault();
          viewRef.current?.focus();
        }
      }}
      onSubmit={e => { e.preventDefault(); if (ready) submit(); }}>
      <ScrollArea className="element-edit-scroll-area" viewportClassName="element-edit-scroll-viewport fluid-scroll-fade">
        <div ref={editorHostRef} className="element-edit-editor-host" />
      </ScrollArea>
      <div className="element-edit-prompt-actions">
        <button type="submit" className="element-edit-submit" disabled={!ready}>
          生成
        </button>
      </div>
    </form>
    {openRefMenu && activeMenuRef && (
      <ElementRefActionMenu
        key={openRefMenu.id}
        anchor={openRefMenu.anchor}
        label={activeMenuRef.label}
        moving={activeMenuRef.moving}
        action={activeMenuRef.action}
        keyboard={openRefMenu.keyboard}
        disabled={!canToggleAction}
        onSelect={action => activeMenuRef.setAction(action)}
        onClose={closeMenu}
      />
    )}
  </div>;
}
