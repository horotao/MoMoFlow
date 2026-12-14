import { useToolbarSurface } from '../toolbarSurface';
import * as DropdownMenu from '@radix-ui/react-dropdown-menu';
import { GridViewIcon } from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import { Blend, Droplet, Image, Layers, PaintBucket, Palette, Pencil, Search, X, Zap } from 'lucide-react';
import { useRef, useState } from 'react';
import { ImagePromptIcon, type ImagePromptIconName } from './ImagePromptIcon';
import { ImageGridPicker } from './ImageGridPicker';
import { NodeToolbarTooltip } from '../NodeToolbarTooltip';
import { ScrollArea } from '../ui/scroll-area';
import type { ImageGridMode, ImageGridSize } from '../../nodes/imageGridSplit';
import { filterImageActions, moreImageActions, quickImageActions, type ImageActionNodeType } from '../../nodes/imageQuickActions';
import './image-tools-menu.css';

type ToolEntry = {
  id: string;
  icon: ImagePromptIconName | 'draw';
  label: string;
  action?: () => void;
};

function ToolIcon({ icon, size }: { icon: ToolEntry['icon']; size: 14 | 16 }) {
  if (icon === 'draw') {
    return <Pencil size={size} aria-hidden="true" style={size === 16 ? { marginRight: 4 } : undefined} />;
  }
  return <ImagePromptIcon name={icon} />;
}

function ImageActionIcon({ type }: { type: ImageActionNodeType }) {
  if (type === 'color-grade') return <Palette size={14} aria-hidden="true" />;
  if (type === 'color-tint') return <PaintBucket size={14} aria-hidden="true" />;
  if (type === 'overlay-image') return <Layers size={14} aria-hidden="true" />;
  if (type === 'image-filter' || type === 'shader-effect') return <Blend size={14} aria-hidden="true" />;
  return <Droplet size={14} aria-hidden="true" />;
}

function ImageActionRoute({ dual }: { dual: boolean }) {
  return <span className="image-tools-action-route" role="img" aria-label={dual ? '两张图片合成图片' : '图片转图片'}>
    {dual && <Image size={10} aria-hidden="true" />}
    <Image size={10} aria-hidden="true" />→<Image size={10} aria-hidden="true" />
  </span>;
}

function scrollActionDescription(row: HTMLElement) {
  const line = row.querySelector<HTMLElement>('.image-tools-more-description-text');
  if (!line || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const distance = line.scrollWidth - line.clientWidth;
  if (distance <= 0) return;
  const travel = distance / 42 * 1000;
  const duration = 500 + travel + 5000;
  line.getAnimations().forEach(animation => animation.cancel());
  line.animate([
    { transform: 'translateX(0)', offset: 500 / duration },
    { transform: `translateX(-${distance}px)`, offset: (500 + travel) / duration },
    { transform: `translateX(-${distance}px)` },
  ], { duration, iterations: Infinity });
}

function stopActionDescription(row: HTMLElement) {
  row.querySelector('.image-tools-more-description-text')?.getAnimations().forEach(animation => animation.cancel());
}

export function ImageToolsMenu({ onCrop, onDraw, onUpscale, onRemoveBackground, onInpaint, onOutpaint, onSplitGrid, onAddAction, active, disabled = false }: {
  onCrop?: () => void;
  onDraw?: () => void;
  onUpscale?: () => void;
  onRemoveBackground?: () => void;
  onInpaint?: () => void;
  onOutpaint?: () => void;
  onSplitGrid?: (size: ImageGridSize, mode: ImageGridMode) => void;
  onAddAction?: (type: ImageActionNodeType) => void;
  active?: 'outpaint' | 'crop' | 'draw' | 'inpaint' | 'remove-background';
  disabled?: boolean;
}) {
  const surface = useToolbarSurface();
  const [open, setOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [moreQuery, setMoreQuery] = useState('');
  const [keyboard, setKeyboard] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const moreSearch = useRef<HTMLInputElement>(null);
  const skipTriggerFocus = useRef(false);
  const tools: ToolEntry[] = [
    { id: 'crop', icon: 'metadata-crop', label: '裁剪', action: active && active !== 'crop' ? undefined : onCrop },
    { id: 'draw', icon: 'draw', label: '绘制', action: active && active !== 'draw' ? undefined : onDraw },
    { id: 'upscale', icon: 'metadata-upscale', label: '放大图片', action: active ? undefined : onUpscale },
    { id: 'remove-background', icon: 'metadata-remove-background', label: '移除背景', action: active ? undefined : onRemoveBackground },
    { id: 'inpaint', icon: 'metadata-edit', label: '局部重绘', action: active && active !== 'inpaint' ? undefined : onInpaint },
    { id: 'outpaint', icon: 'metadata-extend', label: '扩图', action: active ? undefined : onOutpaint },
  ];
  const mode: Pick<ToolEntry, 'icon' | 'label'> = active === 'outpaint' ? tools[5]
    : active === 'crop' ? tools[0]
    : active === 'draw' ? tools[1]
    : active === 'inpaint' ? tools[4]
    : active === 'remove-background' ? { icon: 'metadata-remove-background', label: '移除背景中' }
    : { icon: 'tools', label: '工具' };
  const actionsDisabled = disabled || Boolean(active) || !onAddAction;
  const filteredMoreActions = filterImageActions(moreImageActions, moreQuery);

  function selectAction(type: ImageActionNodeType) {
    skipTriggerFocus.current = true;
    setMoreOpen(false);
    setMoreQuery('');
    setOpen(false);
    trigger.current?.closest<HTMLElement>('.react-flow')?.focus({ preventScroll: true });
    onAddAction?.(type);
  }

  return <DropdownMenu.Root modal={false} open={open} onOpenChange={next => { setOpen(next); if (!next) { setMoreOpen(false); setMoreQuery(''); } }}>
    <NodeToolbarTooltip label={mode.label}><DropdownMenu.Trigger asChild><button ref={trigger} type="button" className="image-node-toolbar-label image-node-tools-label" aria-label={mode.label}
      onPointerDown={() => setKeyboard(false)} onKeyDown={() => setKeyboard(true)}>
      <ToolIcon icon={mode.icon} size={16} />{mode.label}<ImagePromptIcon name="chevron" />
    </button></DropdownMenu.Trigger></NodeToolbarTooltip>
    <DropdownMenu.Portal><DropdownMenu.Content data-toolbar-surface={surface} className="image-node-tools-menu nodrag nopan nowheel" align="start" sideOffset={9} updatePositionStrategy="always"
      data-keyboard={keyboard} onClick={event => event.stopPropagation()} onPointerDown={event => event.stopPropagation()} onWheel={event => event.stopPropagation()} onKeyDown={event => { setKeyboard(true); event.stopPropagation(); }}
      onEscapeKeyDown={event => event.stopPropagation()} onCloseAutoFocus={event => { if (active || skipTriggerFocus.current) event.preventDefault(); skipTriggerFocus.current = false; }}>
      <ScrollArea className="image-tools-menu-scroll-area" viewportClassName="image-tools-menu-scroll fluid-scroll-fade">
        {tools.map(({ id, icon, label, action }) => <DropdownMenu.Item key={id} disabled={disabled || !action} onSelect={() => {
          skipTriggerFocus.current = true;
          if (id === 'upscale') trigger.current?.focus({ preventScroll: true });
          setOpen(false);
          action?.();
        }}>
          <span className="image-tools-icon"><ToolIcon icon={icon} size={14} /></span>{label}
        </DropdownMenu.Item>)}
        <DropdownMenu.Sub>
          <DropdownMenu.SubTrigger disabled={disabled || Boolean(active) || !onSplitGrid}>
            <span className="image-tools-icon"><HugeiconsIcon icon={GridViewIcon} size={14} aria-hidden="true" /></span>
            切分网格<span className="image-tools-sub-chevron"><ImagePromptIcon name="chevron" /></span>
          </DropdownMenu.SubTrigger>
          <DropdownMenu.Portal>
            <DropdownMenu.SubContent data-toolbar-surface={surface} className="image-grid-menu nodrag nopan nowheel" sideOffset={8} collisionPadding={8}
              onClick={event => event.stopPropagation()}
              onFocus={event => {
                if (event.target === event.currentTarget) event.currentTarget.querySelector<HTMLButtonElement>('[aria-pressed=true]')?.focus();
              }}>
              <ImageGridPicker onSelect={(size, mode) => {
                skipTriggerFocus.current = true;
                setOpen(false);
                trigger.current?.closest<HTMLElement>('.react-flow')?.focus({ preventScroll: true });
                onSplitGrid?.(size, mode);
              }} />
            </DropdownMenu.SubContent>
          </DropdownMenu.Portal>
        </DropdownMenu.Sub>
        <DropdownMenu.Separator className="image-tools-separator" />
        {quickImageActions.map(({ type, label }) => <DropdownMenu.Item key={type} disabled={actionsDisabled} onSelect={() => selectAction(type)}>
          <span className="image-tools-icon"><ImageActionIcon type={type} /></span>{label}
        </DropdownMenu.Item>)}
        <DropdownMenu.Sub open={moreOpen} onOpenChange={next => { setMoreOpen(next); if (!next) setMoreQuery(''); }}>
          <DropdownMenu.SubTrigger disabled={actionsDisabled}>
            <span className="image-tools-icon"><Zap size={14} aria-hidden="true" /></span>
            更多图片动作<span className="image-tools-sub-chevron"><ImagePromptIcon name="chevron" /></span>
          </DropdownMenu.SubTrigger>
          <DropdownMenu.Portal>
            <DropdownMenu.SubContent data-toolbar-surface={surface} className="image-tools-more-menu nodrag nopan nowheel" sideOffset={8} collisionPadding={8}
              onClick={event => event.stopPropagation()} onPointerDown={event => event.stopPropagation()} onWheel={event => event.stopPropagation()}>
              <div className="image-tools-more-search">
                <Search size={14} aria-hidden="true" />
                <input ref={moreSearch} type="text" value={moreQuery} placeholder="搜索动作" aria-label="搜索图片动作"
                  onChange={event => setMoreQuery(event.target.value)}
                  onKeyDown={event => {
                    if (event.key === 'Escape') return;
                    event.stopPropagation();
                    if (event.key === 'ArrowDown') {
                      event.preventDefault();
                      event.currentTarget.closest('.image-tools-more-menu')?.querySelector<HTMLElement>('[role=menuitem]')?.focus();
                    }
                  }} />
                {moreQuery && <button type="button" className="image-tools-more-clear" aria-label="清空搜索"
                  onClick={() => { setMoreQuery(''); moreSearch.current?.focus(); }}>
                  <X size={12} aria-hidden="true" />
                </button>}
              </div>
              <ScrollArea className="image-tools-more-scroll-area" viewportClassName="image-tools-more-scroll fluid-scroll-fade">
                {filteredMoreActions.map(item => <DropdownMenu.Item key={item.type} className="image-tools-more-item"
                  onMouseEnter={event => scrollActionDescription(event.currentTarget)}
                  onMouseLeave={event => stopActionDescription(event.currentTarget)}
                  onSelect={() => selectAction(item.type)}>
                  <span className="image-tools-icon"><ImageActionIcon type={item.type} /></span>
                  <span className="image-tools-more-copy">
                    <span className="image-tools-more-title">{item.label}<ImageActionRoute dual={item.dualInput} /></span>
                    <span className="image-tools-more-description">
                      <span className="image-tools-more-description-text">{item.description}</span>
                    </span>
                  </span>
                </DropdownMenu.Item>)}
                {!filteredMoreActions.length && <div className="image-tools-more-empty" role="status">未找到匹配的动作</div>}
              </ScrollArea>
            </DropdownMenu.SubContent>
          </DropdownMenu.Portal>
        </DropdownMenu.Sub>
      </ScrollArea>
    </DropdownMenu.Content></DropdownMenu.Portal>
  </DropdownMenu.Root>;
}
