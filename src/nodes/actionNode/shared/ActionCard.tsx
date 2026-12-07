import { useReactFlow } from '@xyflow/react';
import { ArrowRight, LoaderCircle, type LucideIcon } from 'lucide-react';
import { useLayoutEffect, useRef, type RefObject } from 'react';
import { ImageNodeTitle } from '../../../components/image-prompt-node/ImageNodeTitle';
import { canvasRunSelectionEvent } from '../../selectionGeneration';
import type { AppNode } from '../../types';

export function ActionHeading({ id, icon: Icon, label, single, locked, count }: {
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
