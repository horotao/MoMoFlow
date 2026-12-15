import { useLayoutEffect, useRef, type ReactNode } from 'react';
import { bindScrollMotion } from './imagePromptWheel';
import { animateResult } from './textResultScroll';

// Stay inside the existing scroll area so streaming, history and editing all
// retain the same scroll position, event handlers and selection.
export function TextResultBody({ children, disabled }: { children: ReactNode; disabled: boolean }) {
  const host = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const container = host.current;
    const area = container?.parentElement;
    if (!area || !container || disabled) return;
    const source = container.firstElementChild as HTMLElement;
    return bindScrollMotion(area, () => animateResult(area, source));
  }, [disabled]);
  return <div ref={host} className="text-result-host"><div>{children}</div></div>;
}
