import { LoaderCircle, SquareStack } from 'lucide-react';
import { ImagePromptIcon } from './ImagePromptIcon';

export function ImagePromptGenerateControl({
  quantity, onQuantityChange, canChangeQuantity, canSend, canExpand = canSend, running = false,
  sendLabel, onSend, sendType = 'button', quantityRange = { min: 1, max: 20 }, batchCount, quantityLabels,
}: {
  quantity: number;
  onQuantityChange: (quantity: number) => void;
  canChangeQuantity: boolean;
  canSend: boolean;
  canExpand?: boolean;
  running?: boolean;
  sendLabel: string;
  onSend?: () => void;
  sendType?: 'button' | 'submit';
  quantityRange?: { min: number; max: number };
  batchCount?: number;
  quantityLabels?: { decrease: string; value: string; increase: string };
}) {
  const { min, max } = quantityRange;
  function setQuantity(value: number) {
    onQuantityChange(Math.max(min, Math.min(max, Math.trunc(value) || min)));
  }

  if (running) {
    return <button type="button" className="image-node-generating" aria-label={sendLabel} disabled>
      <LoaderCircle size={20} strokeWidth={2.5} aria-hidden="true" />
    </button>;
  }

  if (batchCount !== undefined) {
    return <div className={`image-node-generate-group is-batch${canSend ? '' : ' is-disabled'}`}>
      <button className="image-node-generate is-batch" type={sendType} aria-label={`${sendLabel} (${batchCount}x)`} disabled={!canSend} onClick={onSend}>
        <SquareStack size={16} aria-hidden="true" />
        <span>Run {batchCount}x</span>
      </button>
    </div>;
  }

  return <div className={`image-node-generate-group${quantity > 1 ? ' is-expanded' : ''}${canExpand ? ' can-expand' : ''}${canSend ? '' : ' is-disabled'}`}>
    <div className="image-node-quantity">
      <button type="button" aria-label={quantityLabels?.decrease ?? "Decrease quantity"} disabled={!canChangeQuantity || quantity <= min} onClick={() => setQuantity(quantity - 1)}><ImagePromptIcon name="minus" /></button>
      <input aria-label={quantityLabels?.value ?? "Quantity"} role="spinbutton" aria-valuemin={min} aria-valuemax={max} aria-valuenow={quantity}
        inputMode="numeric" value={quantity} disabled={!canChangeQuantity}
        onChange={event => setQuantity(Number(event.currentTarget.value))}
        onKeyDown={event => { if (sendType === 'submit' && event.key === 'Enter') event.preventDefault(); }} />
      <button type="button" aria-label={quantityLabels?.increase ?? "Increase quantity"} disabled={!canChangeQuantity || quantity >= max} onClick={() => setQuantity(quantity + 1)}><ImagePromptIcon name="plus" /></button>
    </div>
    <button className="image-node-generate" type={sendType} aria-label={sendLabel} disabled={!canSend} onClick={onSend}><ImagePromptIcon name="generate" /></button>
  </div>;
}
