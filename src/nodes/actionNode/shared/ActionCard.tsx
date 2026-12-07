import { Handle, Position, useReactFlow } from '@xyflow/react';
import { ArrowRight, LoaderCircle, MousePointerClick, X, type LucideIcon } from 'lucide-react';
import { useLayoutEffect, useRef, type ReactNode, type RefObject } from 'react';
import { ImageNodeTitle } from '../../../components/image-prompt-node/ImageNodeTitle';
import { canvasRunSelectionEvent } from '../../selectionGeneration';
import type { AppNode } from '../../types';
import type { useActionPreview } from './focus';
import { cardGeometry } from './geometry';

export function ActionCard({
  node, interaction, icon, label, count, connected, previewLabel, showHint = true,
  inputs, run, ports, sourceHandle, children, extras,
}: {
  node: RefObject<HTMLElement>; interaction: ReturnType<typeof useActionPreview>;
  icon: LucideIcon; label: string; count: number; connected: boolean; previewLabel?: string; showHint?: boolean;
  inputs: ReactNode; run: ReactNode; ports: ReactNode;
  sourceHandle: string; children: ReactNode; extras?: ReactNode;
}) {
  const { id, selected, locked, single, active, ready, preview, open, close } = interaction;
  return <section style={cardGeometry} ref={node}
    className={'image-node action-node' + (selected ? ' is-selected' : '') + (locked ? ' is-locked' : '')}
    data-editing={active || undefined}>
    <ActionHeading id={id} icon={icon} label={label} count={count} single={single} locked={locked} />
    {active && <button className="action-close nodrag nopan" type="button" onClick={close}><X />关闭<kbd>esc</kbd></button>}
    <div className="action-card" data-unconnected={!connected || undefined}>
      <div className={'action-preview' + (active ? ' nodrag nopan nowheel' : '')} ref={preview}
        tabIndex={ready && !locked ? 0 : -1} aria-label={previewLabel}
        onDoubleClick={event => { event.stopPropagation(); open(); }}
        onKeyDown={event => { if (event.key === 'Enter' && !active) { event.stopPropagation(); open(); } }}>
        {children}
        {ready && showHint && !active && !locked && <div className="action-hint">
          <span><MousePointerClick /></span><span>双击进行交互</span>
        </div>}
      </div>
      <div className="action-inputs">输入{inputs}</div>
      {run}
    </div>
    <div className="image-node-ports"><div className="image-node-inputs">{ports}</div></div>
    <Handle type="source" position={Position.Right} id={sourceHandle} isConnectable={false} className="action-result-anchor" />
    {extras}
  </section>;
}

function ActionHeading({ id, icon: Icon, label, single, locked, count }: {
  id: string; icon: LucideIcon; label: string; single: boolean; locked: boolean; count: number;
}) {
  const { updateNodeData } = useReactFlow<AppNode>();
  return <header className="image-node-heading">
    <h1>
      <Icon className="action-icon" />
      <ImageNodeTitle title={label} editable={single} locked={locked}
        onChange={label => updateNodeData(id, { label })} />
    </h1>
    <span className="image-node-model"><span>{count} 项参数</span></span>
  </header>;
}

export function ActionRun({ id, action, title, busy, disabled, run, fill, media }: {
  id: string; action: string; title?: string; busy: boolean; disabled: boolean;
  run: () => void; fill: RefObject<HTMLDivElement>; media: string;
}) {
  const button = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => {
    function retry(event: Event) {
      const ids = (event as CustomEvent<string[] | undefined>).detail;
      if (ids?.length === 1 && ids[0] === id) button.current?.click();
    }
    window.addEventListener(canvasRunSelectionEvent, retry);
    return () => window.removeEventListener(canvasRunSelectionEvent, retry);
  }, [id]);
  return <>
    <footer>
      <button type="button" ref={button} className="action-run nodrag nopan"
        aria-label={'运行' + action} title={title || '运行' + action} aria-busy={busy}
        disabled={disabled || busy} onClick={run}>
        {busy ? <LoaderCircle className="action-spinner" /> : <ArrowRight />}
      </button>
    </footer>
    <div className="action-progress" role={busy ? 'progressbar' : undefined}
      aria-label={busy ? '正在处理' + action + media : undefined}>
      <div ref={fill} />
    </div>
  </>;
}
