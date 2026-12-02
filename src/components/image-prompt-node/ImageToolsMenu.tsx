import * as DropdownMenu from '@radix-ui/react-dropdown-menu';
import { Pencil } from 'lucide-react';
import { useRef, useState } from 'react';
import { ImagePromptIcon, type ImagePromptIconName } from './ImagePromptIcon';
import { NodeToolbarTooltip } from '../NodeToolbarTooltip';
import { ScrollArea } from '../ui/scroll-area';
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

export function ImageToolsMenu({ onCrop, onDraw, onRemoveBackground, onInpaint, onOutpaint, active, disabled = false }: {
  onCrop?: () => void;
  onDraw?: () => void;
  onRemoveBackground?: () => void;
  onInpaint?: () => void;
  onOutpaint?: () => void;
  active?: 'outpaint' | 'crop' | 'draw' | 'inpaint' | 'remove-background';
  disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [keyboard, setKeyboard] = useState(false);
  const startingEdit = useRef(false);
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
    <NodeToolbarTooltip label={mode.label}><DropdownMenu.Trigger asChild><button type="button" className="image-node-toolbar-label image-node-tools-label" aria-label={mode.label}
      onPointerDown={() => setKeyboard(false)} onKeyDown={() => setKeyboard(true)}>
      <ToolIcon icon={mode.icon} size={16} />{mode.label}<ImagePromptIcon name="chevron" />
    </button></DropdownMenu.Trigger></NodeToolbarTooltip>
    <DropdownMenu.Portal><DropdownMenu.Content className="image-node-tools-menu nodrag nopan nowheel" align="start" sideOffset={9} updatePositionStrategy="always"
      data-keyboard={keyboard} onPointerDown={event => event.stopPropagation()} onWheel={event => event.stopPropagation()} onKeyDown={event => { setKeyboard(true); event.stopPropagation(); }}
      onEscapeKeyDown={event => event.stopPropagation()} onCloseAutoFocus={event => { if (active || startingEdit.current) event.preventDefault(); startingEdit.current = false; }}>
      <ScrollArea className="image-tools-menu-scroll-area" viewportClassName="image-tools-menu-scroll fluid-scroll-fade">
        {tools.map(({ id, icon, label, action }) => <DropdownMenu.Item key={id} disabled={disabled || !action} onSelect={() => {
          startingEdit.current = true;
          setOpen(false);
          action?.();
        }}>
          <span className="image-tools-icon"><ToolIcon icon={icon} size={14} /></span>{label}
        </DropdownMenu.Item>)}
      </ScrollArea>
    </DropdownMenu.Content></DropdownMenu.Portal>
  </DropdownMenu.Root>;
}
