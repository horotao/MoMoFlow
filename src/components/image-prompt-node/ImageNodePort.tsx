import { forwardRef, type ComponentPropsWithoutRef, type ReactNode } from 'react';
import { InputPortRing } from './InputPortRing';
import { OutputPortIcon } from './OutputPortIcon';

type PortProps = ComponentPropsWithoutRef<'button'> & { label?: ReactNode };

export const ImageNodeInputPort = forwardRef<HTMLButtonElement, PortProps>(function ImageNodeInputPort(
  { label, children, ...props }, ref
) {
  return <button type="button" className="image-node-input" ref={ref} {...props}>
    <span className="image-node-port-label">{label}</span><InputPortRing />{children}
  </button>;
});

export const ImageNodeOutputPort = forwardRef<HTMLButtonElement, PortProps>(function ImageNodeOutputPort(
  { label, children, ...props }, ref
) {
  return <button type="button" className="image-node-output" data-connection-port="output" ref={ref} {...props}>
    <span className="image-node-output-visual">
      {label == null ? <OutputPortIcon /> : (
        <span className="image-node-port-label"><OutputPortIcon showPlus={false} />{label}</span>
      )}
    </span>{children}
  </button>;
});
