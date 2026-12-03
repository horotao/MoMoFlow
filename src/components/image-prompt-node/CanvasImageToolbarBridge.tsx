import { useState } from 'react';
import { CanvasNodeToolbarBridge } from './CanvasNodeToolbarBridge';
import { ImagePromptToolbar, type ImagePromptToolbarProps } from './ImagePromptToolbar';
import { defaultPinnedImageModelIds, type ImagePromptModelId } from './imagePromptModels';

type Props = {
  hovered: boolean;
  selected: boolean;
  toolbar: ImagePromptToolbarProps;
};

export function CanvasImageToolbarBridge({ hovered, selected, toolbar }: Props) {
  const editing = toolbar.cropActive || toolbar.drawActive || toolbar.inpaintActive || toolbar.outpaintActive || toolbar.removeBackgroundActive;
  // Pinned models belong to the node and survive a toolbar unmount.
  const [pinned, setPinned] = useState<ImagePromptModelId[]>(() => [...defaultPinnedImageModelIds]);

  return <CanvasNodeToolbarBridge hovered={hovered} selected={selected} editing={editing} hidden={toolbar.hidden}>
    <ImagePromptToolbar {...toolbar} pinnedModels={pinned} onPinnedModelsChange={setPinned} />
  </CanvasNodeToolbarBridge>;
}
