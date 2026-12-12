import { useEffect, useRef, useState } from 'react';

export function useNodeToolbarHover() {
  const [toolbarHovered, setToolbarHovered] = useState(false);
  const hideTimer = useRef<ReturnType<typeof setTimeout>>();
  useEffect(() => () => clearTimeout(hideTimer.current), []);

  function enterToolbarHover() {
    if (!window.matchMedia('(hover: hover) and (pointer: fine)').matches) return;
    clearTimeout(hideTimer.current);
    setToolbarHovered(true);
  }

  function leaveToolbarHover() {
    clearTimeout(hideTimer.current);
    // Allow a brief pointer crossing between the node and its floating toolbar.
    hideTimer.current = setTimeout(() => setToolbarHovered(false), 75);
  }

  return { toolbarHovered, enterToolbarHover, leaveToolbarHover };
}
