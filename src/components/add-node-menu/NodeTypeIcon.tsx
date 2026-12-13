import { Blend, Box, Combine, Droplet, Group, Joystick, Layers, Palette, Scissors, Upload, type LucideIcon } from 'lucide-react';
import type { AddNodeType } from './addNodeEntries';
import { ToolIcon } from './ToolTile';

type IconType = Exclude<AddNodeType, 'batch' | 'router'> | 'technique' | 'canvas-group';

const icons = new Map(Object.entries({
  text: new URL('../image-prompt-node/assets/text.svg', import.meta.url).href,
  image: new URL('./assets/image.svg', import.meta.url).href,
  video: new URL('./assets/video.svg', import.meta.url).href,
  audio: new URL('./assets/audio.svg', import.meta.url).href,
  'concat-text': Combine,
  'split-text': Scissors,
  'overlay-image': Layers,
  'image-filter': Blend,
  'shader-effect': Blend,
  'color-tint': Palette,
  'color-grade': Palette,
  blur: Droplet,
  export: Upload,
  technique: Joystick,
  'canvas-group': Group,
} satisfies Record<IconType, string | LucideIcon>));

export function NodeTypeIcon({ type, size = 14 }: { type: string; size?: number }) {
  if (type === 'batch' || type === 'router') return <ToolIcon tool={type} size={size} />;
  const Icon = icons.get(type) ?? Box;
  if (typeof Icon !== 'string') return <Icon size={size} aria-hidden="true" />;
  return <span aria-hidden="true" className="pointer-events-none inline-block shrink-0 bg-current"
    style={{ width: size, height: size, mask: `url("${Icon}") no-repeat center / contain` }} />;
}
