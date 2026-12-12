import { Film, Music, Box, ImagePlus, Joystick, ListPlus } from 'lucide-react';
import { inputPort, outputPort } from '../../nodes/techniquePorts';
import { ImageNodeInputPort, ImageNodeOutputPort } from '../image-prompt-node/ImageNodePort';
import { ImagePromptGenerateControl } from '../image-prompt-node/ImagePromptGenerateControl';
import { useMagneticPorts } from '../image-prompt-node/useMagneticPorts';
import { kindName, type Slot } from './model';
import './live.css';
import './techniqueNode.css';

export function PortIcon({ kind }: { kind: Slot['kind'] }) {
  const Icon = { image: ImagePlus, text: ListPlus, video: Film, audio: Music, '3d': Box }[kind];
  return <Icon />;
}

export function OutputLabel({ slot }: { slot: Slot }) {
  return (
    <>
      <span className="tb-output-name">{slot.name}</span>
      {slot.kind === '3d' ? <Box size={10} aria-hidden="true" /> : (
        <span className="image-node-port-icon" data-kind={slot.kind} aria-hidden="true" />
      )}
    </>
  );
}

export function TechniqueFace({ inputs, outputs, name }: { inputs: Slot[]; outputs: Slot[]; name: string }) {
  const layoutKey = JSON.stringify([inputs.map(inputPort), outputs.map(outputPort)]);
  const ports = useMagneticPorts(false, false, false, false, layoutKey);
  const outputCount = Math.max(1, outputs.length);
  return (
    <div className="tb-live">
      <article
        ref={ports.node}
        className="image-node image-node-card tb-node-preview"
        style={{ minHeight: Math.max(160, outputs.length * 44 - 2) }}
      >
        <header className="image-node-heading">
          <h1>
            <Joystick aria-hidden="true" />
            <span className="image-node-name">
              <span className="image-node-name-text" title={name}>
                {name}
              </span>
            </span>
          </h1>
        </header>
        <section>
          {inputs.some((s) => s.optional) ? '输入' : '必填输入'}
          {inputs.map((slot) => (
            <div key={slot.id} className="tb-socket" data-slot-row data-optional={slot.optional}>
              <button
                type="button"
                className="tb-field nodrag nopan"
                tabIndex={-1}
                aria-label={'添加' + slot.name}
                title={slot.description || slot.placeholder || '保存后可在画布上连接输入'}
              >
                <PortIcon kind={slot.kind} />
                <span className="tb-slot-name">
                  {slot.name}
                  <span className="tb-connect-hint">连接{kindName[slot.kind]}节点</span>
                </span>
                {slot.optional && <small>可选</small>}
              </button>
            </div>
          ))}
        </section>
        <div className="image-node-ports">
          {inputs.map((slot) => (
            <div key={slot.id} className="image-node-inputs tb-input-rail">
              <ImageNodeInputPort
                data-slot-port="input"
                data-connection-port={inputPort(slot)}
                tabIndex={-1}
                aria-label={slot.name + '输入端口'}
                label={
                  <>
                    <PortIcon kind={slot.kind} />
                    {slot.name}
                  </>
                }
              />
            </div>
          ))}
          {outputs.map((slot, index) => (
            <ImageNodeOutputPort
              key={slot.id}
              data-slot-port="output"
              tabIndex={-1}
              aria-label={slot.name + '结果端口'}
              aria-description={kindName[slot.kind]}
              label={<OutputLabel slot={slot} />}
              style={{ top: ((index + 0.5) / outputCount) * 100 + '%' }}
            />
          ))}
        </div>
        <div className="tb-row">
          <div className="image-node-actions nodrag nopan" title="保存后可在画布上运行">
            <ImagePromptGenerateControl
              quantity={1}
              quantityRange={{ min: 1, max: 10 }}
              quantityLabels={{ decrease: '减少运行次数', value: '运行次数', increase: '增加运行次数' }}
              onQuantityChange={() => {}}
              canChangeQuantity={false}
              canSend={false}
              sendLabel="运行技法"
            />
          </div>
        </div>
      </article>
    </div>
  );
}

export function Preview(props: { inputs: Slot[]; outputs: Slot[]; name: string }) {
  return (
    <div className="tb-preview nodrag nopan nowheel" aria-label="节点预览">
      <TechniqueFace {...props} />
    </div>
  );
}
