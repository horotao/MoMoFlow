import { useStore } from '@xyflow/react';
import { useEffect, useRef, useState } from 'react';

import { ImagePromptToolbar, type ImagePromptToolbarProps } from './ImagePromptToolbar';
import { defaultPinnedImageModelIds, type ImagePromptModelId } from './imagePromptModels';

type Props = {
  hovered: boolean;
  selected: boolean;
  toolbar: ImagePromptToolbarProps;
};

export function CanvasImageToolbarBridge({ hovered, selected, toolbar }: Props) {
  const bridge = useRef<HTMLDivElement>(null);
  const [focused, setFocused] = useState(false);
  const [retained, setRetained] = useState(false);
  const hoverVisible = useStore(state => hovered && Math.round(state.transform[2] * 100) > 14);
  const editing = toolbar.cropActive || toolbar.drawActive || toolbar.inpaintActive || toolbar.outpaintActive || toolbar.removeBackgroundActive;
  const active = Boolean(hoverVisible || selected || focused || editing);
  // Pinned models belong to the node and survive a toolbar unmount.
  const [pinned, setPinned] = useState<ImagePromptModelId[]>(() => [...defaultPinnedImageModelIds]);

  useEffect(() => {
    // Tab first reaches React Flow's node wrapper, outside the image section.
    const node = bridge.current?.closest<HTMLElement>('.react-flow__node');
    if (!node) return;
    const focus = () => {
      const target = document.activeElement;
      setFocused(target === node ? node.matches(':focus-visible') : node.contains(target));
    };
    const blur = (event: FocusEvent) => {
      const next = event.relatedTarget;
      if (!(next instanceof Node) || !node.contains(next)) setFocused(false);
    };
    focus();
    node.addEventListener('focusin', focus);
    node.addEventListener('focusout', blur);
    return () => {
      node.removeEventListener('focusin', focus);
      node.removeEventListener('focusout', blur);
    };
  }, []);

  useEffect(() => {
    if (active) { setRetained(true); return; }
    const element = bridge.current;
    if (!retained || !element) return;
    // Portalled menus keep their trigger expanded even when focus leaves the node.
    // Allow the existing 150ms exit transition to finish after the last menu closes.
    let timer: number | undefined;
    const scheduleRelease = () => {
      window.clearTimeout(timer);
      if (!element.querySelector('[aria-expanded="true"]')) {
        timer = window.setTimeout(() => setRetained(false), 150);
      }
    };
    const observer = new MutationObserver(scheduleRelease);
    observer.observe(element, { subtree: true, attributes: true, attributeFilter: ['aria-expanded'], childList: true });
    scheduleRelease();
    return () => { observer.disconnect(); window.clearTimeout(timer); };
  }, [active, retained]);

  return <div ref={bridge} className="image-node-toolbar-bridge canvas-image-toolbar-bridge"
    data-active={active || undefined}>
    {!toolbar.hidden && (active || retained) && <ImagePromptToolbar {...toolbar} pinnedModels={pinned} onPinnedModelsChange={setPinned} />}
  </div>;
}
