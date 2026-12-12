import { createPortal } from 'react-dom';
import * as Tooltip from '@radix-ui/react-tooltip';
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { ChevronLeft, ChevronRight, Info, X } from 'lucide-react';

import { guide, mediaRoot, type Slot } from './model';

export function Hint({ text, children }: { text: string; children: ReactNode }) {
  return (
    <Tooltip.Provider delayDuration={350}>
      <Tooltip.Root>
        <Tooltip.Trigger asChild>{children}</Tooltip.Trigger>
        <Tooltip.Portal>
          <Tooltip.Content className="tb-tooltip" sideOffset={6} collisionPadding={8}>
            {text}
          </Tooltip.Content>
        </Tooltip.Portal>
      </Tooltip.Root>
    </Tooltip.Provider>
  );
}
export function Tip({ text, label }: { text: string; label?: string }) {
  return (
    <Hint text={text}>
      <button className="tb-tip" aria-label={label || text}>
        <Info size={12} />
      </button>
    </Hint>
  );
}
export function Toggle({
  label,
  value,
  onChange,
  disabled = false,
}: {
  label: string;
  value: boolean;
  onChange: () => void;
  disabled?: boolean;
}) {
  const control = (
    <button role="switch" aria-label={label} aria-checked={value} disabled={disabled} onClick={onChange} />
  );
  return disabled ? (
    <Hint text="此输入为必填项。">
      <span className="tb-required" tabIndex={0}>
        {control}
      </span>
    </Hint>
  ) : (
    control
  );
}
export function Description({
  value,
  onChange,
  side,
  headerCount = false,
}: {
  value: string;
  onChange: (v: string) => void;
  side?: string;
  headerCount?: boolean;
}) {
  const placeholder = side ? '介绍一下这个' + side + '（可选）' : '说明此技法可以生成什么，以及如何使用。';
  const nearLimit = value.length >= 180;
  return (
    <label className={headerCount ? 'tb-desc-field' : undefined}>
      {headerCount ? (
        <span className="tb-field-head">
          <span className="tb-field-title">描述</span>
          <small className="tb-count-inline" data-near-limit={nearLimit ? 'true' : undefined}>
            {value.length} / 200
          </small>
        </span>
      ) : (
        '描述'
      )}
      <span className="tb-description">
        <textarea
          aria-label={side ? placeholder : '描述'}
          value={value}
          placeholder={placeholder}
          onChange={(e) => {
            if (e.target.value.length <= 200) onChange(e.target.value);
          }}
        />
        {!headerCount && <small>{value.length} / 200</small>}
      </span>
    </label>
  );
}
export function Media({ kind, value, alt = '生成结果预设' }: { kind: Slot['kind']; value: string; alt?: string }) {
  if (kind === 'text' || kind === '3d') return <span>{kind === 'text' ? value : '3D'}</span>;
  if (kind === 'video') return <video muted playsInline src={value} />;
  if (kind === 'audio') return <audio controls src={value} />;
  return <img src={value} alt={alt} />;
}
export function Upload({
  kind,
  onFiles,
  children,
  label,
  multiple = false,
}: {
  kind: Slot['kind'];
  onFiles: (files: File[]) => void;
  children: ReactNode;
  label: string;
  multiple?: boolean;
}) {
  const ref = useRef<HTMLInputElement>(null);
  return (
    <>
      <input
        ref={ref}
        hidden
        type="file"
        multiple={multiple}
        accept={kind === '3d' ? '.glb,.gltf' : kind + '/*'}
        onChange={(e) => {
          const files = Array.from(e.target.files ?? []);
          if (files.length) onFiles(files);
          e.target.value = '';
        }}
      />
      <button className="tb-upload" aria-label={label} onClick={() => ref.current?.click()}>
        {children}
      </button>
    </>
  );
}
export function Modal({
  children,
  close,
  label,
  alert = false,
}: {
  children: ReactNode;
  close: () => void;
  label: string;
  alert?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [opened, setOpened] = useState(false);
  useLayoutEffect(() => {
    const d = ref.current!;
    d.showModal();
    setOpened(true);
    return () => d.close();
  }, []);
  return createPortal(
    <dialog
      ref={ref}
      className="tb-dialog nodrag nopan nowheel"
      role={alert ? 'alertdialog' : undefined}
      aria-label={label}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === 'Escape' && !e.nativeEvent.isComposing) {
          e.preventDefault();
          close();
        }
      }}
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) close();
      }}
    >
      {opened && children}
    </dialog>,
    document.body
  );
}
const slides = [
  ['Card%201%20wide.mp4', '将工作流封装为技法', '将多步创作流程合并为一步。'],
  ['Scene-2%20(1).mp4', '保存到当前画布', '设置输入和输出，将工作流保存为可复用的技法。'],
  ['Scene-3-v2.mp4', '在画布上复用', '保存后的技法可以像普通节点一样移动和复制。'],
];
export function Intro({ close }: { close: () => void }) {
  const [index, set] = useState(0);
  const [, title, body] = slides[index];
  const start = useRef<number | null>(null);
  return (
    <Modal close={close} label="技法构建器介绍">
      <div
        className="tb-intro"
        onKeyDown={(e) => {
          if (e.key === 'ArrowLeft') set(Math.max(0, index - 1));
          if (e.key === 'ArrowRight') set(Math.min(slides.length - 1, index + 1));
        }}
      >
        <div className="tb-film">
          <section
            className="tb-slides"
            onPointerDown={(e) => {
              if (e.button !== 0) return;
              start.current = e.clientX;
              e.currentTarget.setPointerCapture(e.pointerId);
            }}
            onPointerCancel={() => {
              start.current = null;
            }}
            onPointerUp={(e) => {
              if (start.current === null) return;
              const dx = e.clientX - start.current;
              start.current = null;
              if (Math.abs(dx) > 40) set(Math.max(0, Math.min(slides.length - 1, index - Math.sign(dx))));
            }}
            style={{ transform: 'translateX(-' + index * 100 + '%)' }}
          >
            {slides.map(([name], i) => (
              <section key={name} aria-hidden={i !== index}>
                <Demo name={name} playing={i === index} />
              </section>
            ))}
          </section>
          <button aria-label="关闭" onClick={close}>
            <X />
          </button>
          <button aria-label="上一页" disabled={!index} onClick={() => set(index - 1)}>
            <ChevronLeft />
          </button>
          <button aria-label="下一页" disabled={index === slides.length - 1} onClick={() => set(index + 1)}>
            <ChevronRight />
          </button>
          <div>
            {slides.map(([key], i) => (
              <button
                key={key}
                aria-label={'第 ' + (i + 1) + ' 页'}
                aria-pressed={index === i}
                onClick={() => set(i)}
              />
            ))}
          </div>
        </div>
        <h2>{title}</h2>
        <p>
          {body}{' '}
          <a href={guide} target="_blank" rel="noreferrer">
            了解更多
          </a>
        </p>
        <div className="tb-row">
          <button className="tb-secondary" onClick={index ? () => set(index - 1) : close}>
            返回
          </button>
          <button className="tb-white" onClick={close}>
            开始构建
          </button>
        </div>
      </div>
    </Modal>
  );
}
export function Demo({ name, playing = true }: { name: string; playing?: boolean }) {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const video = ref.current;
    if (!video) return;
    if (playing) {
      void video.play().catch(() => {});
    } else video.pause();
  }, [name, playing]);
  const [failed, set] = useState('');
  return failed === name ? (
    <a tabIndex={playing ? 0 : -1} className="tb-demo" href={guide} target="_blank" rel="noreferrer">
      了解更多
    </a>
  ) : (
    <video
      className="tb-demo"
      key={name}
      src={mediaRoot + name}
      ref={ref}
      preload={playing ? 'auto' : 'metadata'}
      autoPlay={playing}
      muted
      loop
      playsInline
      onError={() => set(name)}
    />
  );
}
