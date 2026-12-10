import { dismissEmptyImageElementEditors } from '../image-prompt-node/ImageElementEditorContext';
import { Check, ChevronDown, ChevronRight, Eraser, Move, Palette, Scissors } from 'lucide-react';
import { AnimatePresence } from 'motion/react';
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import type { Node as ProseNode } from '@tiptap/pm/model';
import { EditorState, Plugin, TextSelection } from '@tiptap/pm/state';
import { Decoration, DecorationSet, EditorView, type NodeView } from '@tiptap/pm/view';
import { baseKeymap } from '@tiptap/pm/commands';
import { history, redo, undo } from '@tiptap/pm/history';
import { keymap } from '@tiptap/pm/keymap';
import { normalizeOpaqueHex } from '../../lib/color';
import { defaultDrawColor } from '../../nodes/imageDraw';
import { ColorPickerPanel } from '../image-prompt-node/DrawColorPicker';
import { useAnchorPositionObserver } from '../image-prompt-node/useAnchorPositionObserver';
import { ScrollArea } from '../ui/scroll-area';
import {
  createElementEditDoc,
  docElementRefIds,
  ELEMENT_EDIT_MAX_LENGTH,
  ELEMENT_REF_SYNC_META,
  elementEditSchema,
  elementRefChipLabel,
  hasAnyTypedText,
  normalizeEditLineEndings,
  parseElementRefColor,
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
const COLOR_SUBMENU_WIDTH = 248;
const COLOR_SUBMENU_FALLBACK_HEIGHT = 286;

type ElementEditReference = {
  moving: boolean;
  action?: ElementQuickAction;
  color?: string;
  id: number;
  label: string;
  reopen: () => void;
  remove: () => void;
  setAction: (action: ElementQuickAction) => void;
  setColor: (color?: string) => void;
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
    onOpenColor: (id: number, anchor: HTMLButtonElement) => void;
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

  const colorBtn = document.createElement('button');
  colorBtn.type = 'button';
  colorBtn.className = 'element-move-ref-color';
  colorBtn.setAttribute('aria-haspopup', 'dialog');
  colorBtn.setAttribute('aria-expanded', 'false');
  colorBtn.dataset.state = 'closed';
  const colorDot = document.createElement('span');
  colorDot.className = 'element-move-ref-color-dot';
  colorDot.setAttribute('aria-hidden', 'true');
  const colorHexSpan = document.createElement('span');
  colorHexSpan.className = 'element-move-ref-color-hex';
  colorBtn.append(colorDot, colorHexSpan);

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
    const color = parseElementRefColor(node.attrs.color);
    const { busy } = getLatest();
    dom.dataset.elementRefId = String(id);
    dom.dataset.elementRefAction = action ?? (moving ? 'move' : color ? 'recolor' : '');
    if (color && !action) dom.dataset.hasColor = 'true';
    else delete dom.dataset.hasColor;
    mainBtn.title = action === 'extract' ? `已标记提取“${label}”`
      : action === 'remove' ? `已标记移除“${label}”`
      : moving && color ? `调整移动“${label}”并改色为 ${color}`
      : moving ? `调整移动“${label}”`
      : color ? `已标记将“${label}”改色为 ${color}`
      : `选中元素“${label}”`;
    menuBtn.setAttribute('aria-label', `“${label}”的操作选项`);
    labelSpan.textContent = elementRefChipLabel({ label, moving, action, color });
    mainBtn.disabled = busy;
    colorBtn.disabled = busy;
    menuBtn.disabled = busy;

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

    if (color && !action) {
      colorDot.style.backgroundColor = color;
      colorHexSpan.textContent = color;
      colorBtn.title = `调整“${label}”的颜色 ${color}`;
      colorBtn.setAttribute('aria-label', `调整“${label}”的颜色 ${color}`);
      if (!colorBtn.parentNode) dom.insertBefore(colorBtn, menuBtn);
    } else if (colorBtn.parentNode) {
      colorBtn.remove();
    }
  };

  mainBtn.addEventListener('click', event => {
    event.preventDefault();
    event.stopPropagation();
    const { busy, references } = getLatest();
    if (busy) return;
    references.find(item => item.id === Number(node.attrs.id))?.reopen();
  });

  colorBtn.addEventListener('pointerdown', event => {
    event.preventDefault();
    event.stopPropagation();
  });

  colorBtn.addEventListener('click', event => {
    event.preventDefault();
    event.stopPropagation();
    const { busy, scanning, onOpenColor } = getLatest();
    if (busy || scanning) return;
    onOpenColor(Number(node.attrs.id), menuBtn);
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
        if (state.doc.childCount > 0) return DecorationSet.empty;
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

type MenuPosition = { left: number; top: number; minWidth: number; above: boolean };
type SubColorPosition = { left: number; top: number; transformOrigin: string };

function measureSubColorPosition(
  menuEl: HTMLElement | null,
  itemEl: HTMLElement | null,
  menuPosition: MenuPosition,
  panelWidth: number,
  panelHeight: number,
): SubColorPosition | null {
  if (!menuEl || !itemEl || !menuEl.isConnected || !itemEl.isConnected) return null;
  const menuWidth = menuEl.offsetWidth;
  const menuHeight = menuEl.offsetHeight;
  const itemHeight = itemEl.offsetHeight;
  if (menuWidth === 0 || menuHeight === 0 || itemHeight === 0) return null;

  const menuLeft = menuPosition.left;
  const menuRight = menuLeft + menuWidth;
  const menuTop = menuPosition.above ? menuPosition.top - menuHeight : menuPosition.top;
  const itemTop = menuTop + itemEl.offsetTop;

  const margin = 8;
  const gap = 6;
  const spaceRight = window.innerWidth - menuRight - gap - margin;
  const spaceLeft = menuLeft - gap - margin;
  const side = spaceRight >= panelWidth || spaceRight >= spaceLeft ? 'right' : 'left';
  const left = side === 'right'
    ? Math.max(margin, Math.min(menuRight + gap, window.innerWidth - panelWidth - margin))
    : Math.max(margin, menuLeft - gap - panelWidth);

  const maxTop = Math.max(margin, window.innerHeight - panelHeight - margin);
  const top = Math.max(margin, Math.min(itemTop - 4, maxTop));
  const originY = Math.max(12, Math.min((itemTop + itemHeight / 2) - top, panelHeight - 12));
  const transformOrigin = side === 'right' ? `0px ${Math.round(originY)}px` : `100% ${Math.round(originY)}px`;

  return { left, top, transformOrigin };
}

function ElementRefColorSubmenu({
  id,
  menuRef,
  itemRef,
  panelRef,
  menuPosition,
  mode,
  value,
  disabled,
  onValueChange,
  onConfirm,
  onClear,
}: {
  id: string;
  menuRef: RefObject<HTMLDivElement>;
  itemRef: RefObject<HTMLButtonElement>;
  panelRef: RefObject<HTMLDivElement>;
  menuPosition: MenuPosition;
  mode: 'assign' | 'edit';
  value: string;
  disabled: boolean;
  onValueChange: (hex: string) => void;
  onConfirm: (hex: string) => void;
  onClear: () => void;
}) {
  const [subPosition, setSubPosition] = useState<SubColorPosition | null>(() =>
    measureSubColorPosition(menuRef.current, itemRef.current, menuPosition, COLOR_SUBMENU_WIDTH, COLOR_SUBMENU_FALLBACK_HEIGHT),
  );

  useLayoutEffect(() => {
    const sync = () => {
      const width = panelRef.current?.offsetWidth || COLOR_SUBMENU_WIDTH;
      const height = panelRef.current?.offsetHeight || COLOR_SUBMENU_FALLBACK_HEIGHT;
      const next = measureSubColorPosition(menuRef.current, itemRef.current, menuPosition, width, height);
      if (!next) return;
      setSubPosition(current =>
        current
        && current.left === next.left
        && current.top === next.top
        && current.transformOrigin === next.transformOrigin
          ? current
          : next,
      );
    };
    sync();
    const observer = new ResizeObserver(sync);
    if (menuRef.current) observer.observe(menuRef.current);
    if (panelRef.current) observer.observe(panelRef.current);
    window.addEventListener('resize', sync);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', sync);
    };
  }, [menuRef, itemRef, panelRef, menuPosition]);

  const popoverStyle = subPosition
    ? { left: subPosition.left, top: subPosition.top, transformOrigin: subPosition.transformOrigin }
    : { left: 0, top: 0, visibility: 'hidden' as const };

  return (
    <ColorPickerPanel
      id={id}
      panelRef={panelRef}
      portal
      appearance="ref-menu"
      showAlpha={false}
      value={value}
      onValueChange={onValueChange}
      disabled={disabled}
      className="element-edit-color-popover"
      style={popoverStyle}
      onClick={e => e.stopPropagation()}
      onDoubleClick={e => e.stopPropagation()}
      onKeyDown={e => e.stopPropagation()}
      onSubmitHex={onConfirm}
      footer={hex => (
        mode === 'edit' ? (
          <>
            <button
              type="button"
              className="element-edit-color-clear"
              disabled={disabled}
              onClick={onClear}
            >
              清除
            </button>
            <button
              type="button"
              className="element-edit-color-confirm"
              disabled={disabled}
              onClick={() => onConfirm(hex)}
            >
              <span>完成</span>
            </button>
          </>
        ) : (
          <button
            type="button"
            className="element-edit-color-confirm"
            disabled={disabled}
            onClick={() => onConfirm(hex)}
          >
            <span>应用</span>
            <span className="element-edit-color-confirm-hex">{hex}</span>
          </button>
        )
      )}
    />
  );
}

function ElementRefActionMenu({
  anchor,
  label,
  moving,
  action,
  color,
  colorOpen,
  colorMode,
  colorValue,
  colorPanelId,
  keyboard,
  disabled,
  onSelect,
  onToggleColorOpen,
  onColorValueChange,
  onColorConfirm,
  onColorClear,
  onClose,
}: {
  anchor: HTMLButtonElement;
  label: string;
  moving: boolean;
  action?: ElementQuickAction;
  color?: string;
  colorOpen: boolean;
  colorMode: 'assign' | 'edit';
  colorValue: string;
  colorPanelId: string;
  keyboard: boolean;
  disabled: boolean;
  onSelect: (action: ElementQuickAction) => void;
  onToggleColorOpen: (open: boolean) => void;
  onColorValueChange: (hex: string) => void;
  onColorConfirm: (hex: string) => void;
  onColorClear: () => void;
  onClose: (restoreFocus?: boolean) => void;
}) {
  const anchorRef = useRef<HTMLButtonElement>(anchor);
  anchorRef.current = anchor;
  const panelRef = useRef<HTMLDivElement>(null);
  const recolorBtnRef = useRef<HTMLButtonElement>(null);
  const colorPanelRef = useRef<HTMLDivElement>(null);
  const [position, setPosition] = useState<MenuPosition | null>(null);
  const colorOpenRef = useRef(colorOpen);
  colorOpenRef.current = colorOpen;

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
      const minWidth = Math.max(Math.ceil(chipRect.width), 112);
      const menuWidth = Math.max(panelRef.current?.offsetWidth || 0, minWidth);
      const menuHeight = panelRef.current?.offsetHeight || 116;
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
    () => [panelRef.current, colorPanelRef.current],
  );

  useEffect(() => {
    if (!keyboard || !position || colorOpen) return;
    panelRef.current?.querySelector<HTMLButtonElement>('[role="menuitemcheckbox"]:not(:disabled), [role="menuitem"]:not(:disabled)')?.focus({ preventScroll: true });
  }, [keyboard, position, colorOpen]);

  useEffect(() => {
    const outside = (event: PointerEvent) => {
      const target = event.target;
      if (!(target instanceof Element)) return;
      if (
        panelRef.current?.contains(target)
        || colorPanelRef.current?.contains(target)
        || target.closest('.element-move-ref-menu')
        || target.closest('.element-move-ref-color')
      ) {
        return;
      }
      onClose(false);
    };
    const keyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.isComposing) return;
      if (event.target instanceof Element && event.target.getAttribute('data-editing-draft') === 'true') return;
      event.preventDefault();
      event.stopPropagation();
      if (colorOpenRef.current) {
        onToggleColorOpen(false);
        recolorBtnRef.current?.focus({ preventScroll: true });
        return;
      }
      onClose(true);
    };
    document.addEventListener('pointerdown', outside, true);
    document.addEventListener('keydown', keyDown, true);
    return () => {
      document.removeEventListener('pointerdown', outside, true);
      document.removeEventListener('keydown', keyDown, true);
    };
  }, [onClose, onToggleColorOpen]);

  const displayLabel = elementRefChipLabel({ label, moving, action, color });

  return createPortal(
    <>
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
          if (e.key === 'ArrowRight' && document.activeElement === recolorBtnRef.current && !disabled) {
            e.preventDefault();
            onToggleColorOpen(true);
            return;
          }
          if (e.key === 'ArrowLeft' && colorOpenRef.current) {
            e.preventDefault();
            onToggleColorOpen(false);
            recolorBtnRef.current?.focus({ preventScroll: true });
            return;
          }
          if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key)) return;
          const items = [...(panelRef.current?.querySelectorAll<HTMLButtonElement>('[role="menuitemcheckbox"]:not(:disabled), [role="menuitem"]:not(:disabled)') ?? [])];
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
            {color && !action && (
              <span className="element-edit-ref-menu-badge">
                <span className="element-move-ref-color-dot" style={{ backgroundColor: color }} aria-hidden="true" />
                <span className="element-move-ref-color-hex">{color}</span>
              </span>
            )}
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
          <button
            ref={recolorBtnRef}
            type="button"
            role="menuitem"
            aria-haspopup="dialog"
            aria-expanded={colorOpen}
            aria-controls={colorOpen ? colorPanelId : undefined}
            data-active={Boolean(color && !action) || undefined}
            data-state={colorOpen ? 'open' : 'closed'}
            className="element-edit-ref-menu-item"
            disabled={disabled}
            onClick={() => onToggleColorOpen(!colorOpen)}
          >
            {color && !action ? (
              <span className="element-edit-ref-menu-swatch" style={{ backgroundColor: color }} aria-hidden="true" />
            ) : (
              <Palette size={13} aria-hidden="true" />
            )}
            <span>改色</span>
            {color && !action && <span className="element-edit-ref-menu-hex">{color}</span>}
            <ChevronRight size={12} className="element-edit-ref-menu-arrow" aria-hidden="true" />
          </button>
        </div>
      </div>
      <AnimatePresence>
        {colorOpen && position && (
          <ElementRefColorSubmenu
            key={colorPanelId}
            id={colorPanelId}
            menuRef={panelRef}
            itemRef={recolorBtnRef}
            panelRef={colorPanelRef}
            menuPosition={position}
            mode={colorMode}
            value={colorValue}
            disabled={disabled}
            onValueChange={onColorValueChange}
            onConfirm={onColorConfirm}
            onClear={onColorClear}
          />
        )}
      </AnimatePresence>
    </>,
    document.body,
  );
}

type OpenRefMenuState = {
  id: number;
  anchor: HTMLButtonElement;
  keyboard: boolean;
  colorOpen: boolean;
  colorMode: 'assign' | 'edit';
  draftColor: string;
};

export function ElementEditPrompt({ text, setText, busy, scanning, ready, canToggleAction, references, submit, onDismiss }: {
  onDismiss: () => void;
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
  useEffect(() => {
    if (busy || scanning) return;
    const canvas = editorHostRef.current?.closest('.react-flow');
    const dismissIfEmpty = () => {
      const view = viewRef.current;
      if (view && !view.composing && view.state.doc.childCount === 0) onDismiss();
    };
    canvas?.addEventListener(dismissEmptyImageElementEditors, dismissIfEmpty);
    return () => canvas?.removeEventListener(dismissEmptyImageElementEditors, dismissIfEmpty);
  }, [busy, scanning, onDismiss]);
  const lastReportedTextRef = useRef(text);
  const lastPickedColorRef = useRef(normalizeOpaqueHex(defaultDrawColor) ?? '#EF4444');
  const colorPickerId = useId();
  const [openRefMenu, setOpenRefMenu] = useState<OpenRefMenuState | null>(null);
  const openRefMenuRef = useRef<OpenRefMenuState | null>(null);
  openRefMenuRef.current = openRefMenu;

  const referencesRef = useRef(references);
  referencesRef.current = references;

  const toggleMenu = useCallback((id: number, anchor: HTMLButtonElement, keyboard: boolean) => {
    setOpenRefMenu(current => {
      if (current?.id === id) return null;
      const targetRef = referencesRef.current.find(item => item.id === id);
      const existingColor = parseElementRefColor(targetRef?.color);
      return {
        id,
        anchor,
        keyboard,
        colorOpen: false,
        colorMode: existingColor ? 'edit' : 'assign',
        draftColor: existingColor ?? lastPickedColorRef.current,
      };
    });
  }, []);

  const openColorFromBadge = useCallback((id: number, anchor: HTMLButtonElement) => {
    setOpenRefMenu(current => {
      if (current?.id === id && current.colorOpen) return null;
      const targetRef = referencesRef.current.find(item => item.id === id);
      const existingColor = parseElementRefColor(targetRef?.color);
      return {
        id,
        anchor,
        keyboard: false,
        colorOpen: true,
        colorMode: existingColor ? 'edit' : 'assign',
        draftColor: existingColor ?? lastPickedColorRef.current,
      };
    });
  }, []);

  const closeMenu = useCallback((restoreFocus = false) => {
    const current = openRefMenuRef.current;
    setOpenRefMenu(null);
    if (restoreFocus && current?.anchor.isConnected) {
      current.anchor.focus({ preventScroll: true });
    }
  }, []);

  const toggleColorSubmenu = useCallback((open: boolean) => {
    setOpenRefMenu(current => {
      if (!current) return null;
      if (!open) return { ...current, colorOpen: false };
      const targetRef = referencesRef.current.find(item => item.id === current.id);
      const existingColor = parseElementRefColor(targetRef?.color);
      return {
        ...current,
        colorOpen: true,
        colorMode: existingColor ? 'edit' : 'assign',
        draftColor: existingColor ?? lastPickedColorRef.current,
      };
    });
  }, []);

  const handleColorValueChange = useCallback((rawHex: string) => {
    const normalized = normalizeOpaqueHex(rawHex);
    if (!normalized) return;
    lastPickedColorRef.current = normalized;
    const current = openRefMenuRef.current;
    if (!current || !current.colorOpen) return;
    if (current.colorMode === 'edit') {
      referencesRef.current.find(item => item.id === current.id)?.setColor(normalized);
    }
    if (current.draftColor !== normalized) {
      setOpenRefMenu({ ...current, draftColor: normalized });
    }
  }, []);

  const handleColorConfirm = useCallback((rawHex: string) => {
    const normalized = normalizeOpaqueHex(rawHex);
    if (!normalized) return;
    lastPickedColorRef.current = normalized;
    const current = openRefMenuRef.current;
    if (current) {
      referencesRef.current.find(item => item.id === current.id)?.setColor(normalized);
    }
    setOpenRefMenu(null);
    viewRef.current?.focus();
  }, []);

  const handleColorClear = useCallback(() => {
    const current = openRefMenuRef.current;
    if (current) {
      referencesRef.current.find(item => item.id === current.id)?.setColor(undefined);
    }
    setOpenRefMenu(null);
    viewRef.current?.focus();
  }, []);

  const latest = useRef({
    text,
    setText,
    busy,
    scanning,
    ready,
    references,
    submit,
    onToggleMenu: toggleMenu,
    onOpenColor: openColorFromBadge,
  });
  latest.current = {
    text,
    setText,
    busy,
    scanning,
    ready,
    references,
    submit,
    onToggleMenu: toggleMenu,
    onOpenColor: openColorFromBadge,
  };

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
        if (event.key === 'Tab' && !event.shiftKey && view.state.doc.childCount === 0) {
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
      setOpenRefMenu(null);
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
      const chipId = Number(chip.dataset.elementRefId);
      const isMenuOpen = Boolean(activeMenuRef && openRefMenu && chipId === openRefMenu.id);
      const isColorOpen = Boolean(isMenuOpen && openRefMenu?.colorOpen);
      const menuTrigger = chip.querySelector<HTMLButtonElement>('.element-move-ref-menu');
      if (menuTrigger) {
        menuTrigger.setAttribute('aria-expanded', String(isMenuOpen));
        menuTrigger.dataset.state = isMenuOpen ? 'open' : 'closed';
      }
      const colorTrigger = chip.querySelector<HTMLButtonElement>('.element-move-ref-color');
      if (colorTrigger) {
        colorTrigger.setAttribute('aria-expanded', String(isColorOpen));
        colorTrigger.dataset.state = isColorOpen ? 'open' : 'closed';
      }
    }
  }, [activeMenuRef, openRefMenu, references]);

  const colorPanelId = `${colorPickerId}-panel`;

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
        color={activeMenuRef.color}
        colorOpen={openRefMenu.colorOpen}
        colorMode={openRefMenu.colorMode}
        colorValue={openRefMenu.colorMode === 'edit' ? (activeMenuRef.color ?? openRefMenu.draftColor) : openRefMenu.draftColor}
        colorPanelId={colorPanelId}
        keyboard={openRefMenu.keyboard}
        disabled={!canToggleAction}
        onSelect={action => activeMenuRef.setAction(action)}
        onToggleColorOpen={toggleColorSubmenu}
        onColorValueChange={handleColorValueChange}
        onColorConfirm={handleColorConfirm}
        onColorClear={handleColorClear}
        onClose={closeMenu}
      />
    )}
  </div>;
}
