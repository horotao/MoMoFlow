import { Handle, Position } from '@xyflow/react';
import { AlignLeft, Check, Image } from 'lucide-react';
import type { HTMLAttributes, ReactNode, Ref } from 'react';
import { InputPortRing } from '../../../components/image-prompt-node/InputPortRing';

const icons = { text: AlignLeft, image: Image };

type RowProps = HTMLAttributes<HTMLDivElement> & {
  media: keyof typeof icons;
  rowRef?: Ref<HTMLDivElement>;
  empty?: boolean;
  checked?: boolean;
  waiting?: boolean;
  thumbnail?: ReactNode;
  labelTitle?: string;
};

export function ActionInputRow({
  media, rowRef, empty, checked, waiting, thumbnail, labelTitle, children, className, ...props
}: RowProps) {
  const Icon = icons[media];
  return <div ref={rowRef} className={className ? 'action-file ' + className : 'action-file'}
    data-empty={empty || undefined} {...props}>
    {!waiting && (thumbnail ?? <div className="action-source-icon" aria-hidden="true"><Icon /></div>)}
    <span title={labelTitle}>{children}</span>
    {checked && <Check />}
  </div>;
}

export function ActionInputPort({ media, portRef, label, name, handle, connected, enabled }: {
  media: keyof typeof icons; portRef: Ref<HTMLButtonElement>; label: string; name: string;
  handle: string; connected: boolean; enabled: boolean;
}) {
  const Icon = icons[media];
  return <button ref={portRef} type="button" className="image-node-input" data-connection-port={media}
    data-connected={connected} aria-label={name} disabled={!enabled}>
    <span className="image-node-port-label"><Icon />{label}</span>
    <InputPortRing />
    <Handle type="target" position={Position.Left} id={handle} isConnectable={enabled} />
  </button>;
}
