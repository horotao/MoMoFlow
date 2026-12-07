import { useToolbarSurface } from '../toolbarSurface';
import * as DropdownMenu from '@radix-ui/react-dropdown-menu';
import { GridViewIcon } from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import { Pencil } from 'lucide-react';
import { useRef, useState } from 'react';
import { ImagePromptIcon, type ImagePromptIconName } from './ImagePromptIcon';
import { ImageGridPicker } from './ImageGridPicker';
import { NodeToolbarTooltip } from '../NodeToolbarTooltip';
import { ScrollArea } from '../ui/scroll-area';
import type { ImageGridMode, ImageGridSize } from '../../nodes/imageGridSplit';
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

export function ImageToolsMenu({ onCrop, onDraw, onRemoveBackground, onInpaint, onOutpaint, onSplitGrid, active, disabled = false }: {
  onCrop?: () => void;
  onDraw?: () => void;
  onRemoveBackground?: () => void;
  onInpaint?: () => void;
  onOutpaint?: () => void;
  onSplitGrid?: (size: ImageGridSize, mode: ImageGridMode) => void;
  active?: 'outpaint' | 'crop' | 'draw' | 'inpaint' | 'remove-background';
  disabled?: boolean;
}) {
  const surface = useToolbarSurface();
  const [open, setOpen] = useState(false);
  const [keyboard, setKeyboard] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const skipTriggerFocus = useRef(false);
  const tools: ToolEntry[] = [
    { id: 'crop', icon: 'metadata-crop', label: '裁剪', action: active && active !== 'crop' ? undefined : onCrop },
    { id: 'draw', icon: 'draw', label: '绘制', action: active && active !== 'draw' ? undefined : onDraw },
    { id: 'upscale', icon: 'metadata-upscale', label: '放大图片' },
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
  return <DropdownMenu.Root modal={false} open={open} onOpenChange={setOpen}>
    <NodeToolbarTooltip label={mode.label}><DropdownMenu.Trigger asChild><button ref={trigger} type="button" className="image-node-toolbar-label image-node-tools-label" aria-label={mode.label}
      onPointerDown={() => setKeyboard(false)} onKeyDown={() => setKeyboard(true)}>
      <ToolIcon icon={mode.icon} size={16} />{mode.label}<ImagePromptIcon name="chevron" />
    </button></DropdownMenu.Trigger></NodeToolbarTooltip>
    <DropdownMenu.Portal><DropdownMenu.Content data-toolbar-surface={surface} className="image-node-tools-menu nodrag nopan nowheel" align="start" sideOffset={9} updatePositionStrategy="always"
      data-keyboard={keyboard} onPointerDown={event => event.stopPropagation()} onWheel={event => event.stopPropagation()} onKeyDown={event => { setKeyboard(true); event.stopPropagation(); }}
      onEscapeKeyDown={event => event.stopPropagation()} onCloseAutoFocus={event => { if (active || skipTriggerFocus.current) event.preventDefault(); skipTriggerFocus.current = false; }}>
      <ScrollArea className="image-tools-menu-scroll-area" viewportClassName="image-tools-menu-scroll fluid-scroll-fade">
        {tools.map(({ id, icon, label, action }) => <DropdownMenu.Item key={id} disabled={disabled || !action} onSelect={() => {
          skipTriggerFocus.current = true;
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
      </ScrollArea>
    </DropdownMenu.Content></DropdownMenu.Portal>
  </DropdownMenu.Root>;
}
