import { cloneElement, useContext, useState, type ReactElement, type ReactNode } from 'react';
import * as Tooltip from '@radix-ui/react-tooltip';
import { ToolbarScope } from './toolbarSurface';
import './node-toolbar-tooltip.css';
import './toolbar-surfaces.css';

/** Keep adjacent controls in one delay group, including nested menu triggers. */
export function NodeToolbarTooltipScope({ children }: { children: ReactNode }) {
  const grouped = useContext(ToolbarScope);
  if (grouped) return children;
  return <ToolbarScope.Provider value={true}>
    <Tooltip.Provider delayDuration={300} skipDelayDuration={300} disableHoverableContent>{children}</Tooltip.Provider>
  </ToolbarScope.Provider>;
}

export function NodeToolbarTooltip({ label, children }: {
  label: string;
  children: ReactElement<{ title?: string; disabled?: boolean }>;
}) {
  const [keyboard, setKeyboard] = useState(false);
  const trigger = cloneElement(children, { title: undefined });
  return <NodeToolbarTooltipScope><Tooltip.Root>
    <Tooltip.Trigger asChild onPointerMove={() => setKeyboard(false)}
      onFocus={event => setKeyboard(event.currentTarget.matches(':focus-visible'))}>
      {children.props.disabled ? <span className="node-toolbar-tooltip-trigger">{trigger}</span> : trigger}
    </Tooltip.Trigger>
    <Tooltip.Portal><Tooltip.Content side="top" sideOffset={4} collisionPadding={8} updatePositionStrategy="always"
      data-toolbar-surface="glass" className="node-toolbar-tooltip nodrag nopan nowheel" data-keyboard={keyboard || undefined}
      onEscapeKeyDown={event => event.stopPropagation()}
      onPointerDown={event => event.stopPropagation()} onWheel={event => event.stopPropagation()}>
      {label}
    </Tooltip.Content></Tooltip.Portal>
  </Tooltip.Root></NodeToolbarTooltipScope>;
}
