import { createPortal } from 'react-dom';
import * as Tooltip from '@radix-ui/react-tooltip';
import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEventHandler, type ReactNode } from 'react';
import { ChevronLeft, ChevronRight, Info, X } from 'lucide-react';
import { useReducedMotion } from 'motion/react';
import inputFilm from './assets/select-input.mp4';
import inputStill from './assets/select-input.jpg';
import outputFilm from './assets/select-output.mp4';
import outputStill from './assets/select-output.jpg';
import introFilm from './assets/workflow-intro.mp4';
import introStill from './assets/workflow-intro.jpg';
import reuseFilm from './assets/workflow-reuse.mp4';
import reuseStill from './assets/workflow-reuse.jpg';

import type { Slot } from './model';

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
  onKeyDown,
}: {
  children: ReactNode;
  close: () => void;
  label: string;
  alert?: boolean;
  onKeyDown?: KeyboardEventHandler<HTMLDialogElement>;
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
        } else onKeyDown?.(e);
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

const introSlides = [
  {
    title: '将工作流封装为技法',
    body: '将多步创作流程合并为一步。',
    description: '将商品摄影工作流收拢为技法，再换一组模特照和商品图生成新的广告成片。',
    film: introFilm,
    still: introStill,
  },
  {
    title: '在画布上复用技法',
    body: '把保存的技法作为一个节点添加到画布，接入新素材即可运行。',
    description: '将商品图和模特照连到商品摄影技法节点，点击运行，生成四格广告成片。',
    film: reuseFilm,
    still: reuseStill,
  },
];

function GuideFilm({
  slide,
  active,
  className,
}: {
  slide: { film: string; still: string; description: string };
  active: boolean;
  className?: string;
}) {
  const ref = useRef<HTMLVideoElement>(null);
  const reduced = useReducedMotion();
  const [failed, setFailed] = useState(false);
  const { film, still, description } = slide;
  useEffect(() => {
    const video = ref.current;
    if (!video) return;
    if (!active) {
      video.pause();
      return;
    }
    video.currentTime = 0;
    // Native looping normally seeks without an ended event. Recover if the
    // browser stops at the last frame or suspends playback in another tab.
    const resume = () => {
      if (document.hidden || !video.isConnected || video.error) return;
      if (video.ended || video.currentTime >= video.duration) video.currentTime = 0;
      if (video.paused) void video.play().catch(() => {});
    };
    resume();
    video.addEventListener('ended', resume);
    video.addEventListener('pause', resume);
    document.addEventListener('visibilitychange', resume);
    window.addEventListener('pageshow', resume);
    return () => {
      video.removeEventListener('ended', resume);
      video.removeEventListener('pause', resume);
      document.removeEventListener('visibilitychange', resume);
      window.removeEventListener('pageshow', resume);
    };
  }, [active, reduced, failed]);
  if (reduced || failed) return <img className={className} src={still} alt={description} />;
  return (
    <video
      ref={ref}
      className={className}
      src={film}
      aria-label={description}
      autoPlay={active}
      preload={active ? 'auto' : 'metadata'}
      muted
      loop
      playsInline
      disablePictureInPicture
      onError={() => setFailed(true)}
    />
  );
}

export function Intro({ close }: { close: () => void }) {
  const [index, setIndex] = useState(0);
  const startX = useRef<number | null>(null);
  const last = introSlides.length - 1;
  const step = (offset: number) => setIndex((i) => Math.min(last, Math.max(0, i + offset)));
  return (
    <Modal close={close} label="技法构建器介绍" onKeyDown={(e) => {
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
      e.preventDefault();
      step(e.key === 'ArrowLeft' ? -1 : 1);
    }}>
      <div className="tb-intro">
        <div className="tb-film">
          <div
            className="tb-slides"
            style={{ transform: `translateX(${-100 * index}%)` }}
            onPointerDown={(e) => {
              if (e.button !== 0 || !e.isPrimary) return;
              startX.current = e.clientX;
              e.currentTarget.setPointerCapture(e.pointerId);
            }}
            onPointerUp={(e) => {
              if (startX.current === null || !e.isPrimary) return;
              const delta = e.clientX - startX.current;
              startX.current = null;
              if (Math.abs(delta) > 40) step(-Math.sign(delta));
            }}
            onPointerCancel={() => { startX.current = null; }}
          >
            {introSlides.map((slide, i) => (
              <div key={slide.film} aria-hidden={index !== i}>
                <GuideFilm slide={slide} active={index === i} />
              </div>
            ))}
          </div>
          <button className="tb-film-close" aria-label="关闭" onClick={close}>
            <X />
          </button>
          <button className="tb-film-prev" aria-label="上一页" disabled={index === 0} onClick={() => step(-1)}>
            <ChevronLeft />
          </button>
          <button className="tb-film-next" aria-label="下一页" disabled={index === last} onClick={() => step(1)}>
            <ChevronRight />
          </button>
          <div className="tb-film-dots">
            {introSlides.map((slide, i) => (
              <button key={slide.film} aria-label={`第 ${i + 1} 页`} aria-pressed={index === i} onClick={() => setIndex(i)} />
            ))}
          </div>
        </div>
        <div aria-live="polite" aria-atomic="true">
          <h2>{introSlides[index].title}</h2>
          <p>{introSlides[index].body}</p>
        </div>
        <div className="tb-row">
          <button className="tb-secondary" onClick={index ? () => step(-1) : close}>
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

const selectionDemos = {
  input: {
    film: inputFilm,
    still: inputStill,
    description: '依次点击西装和模特照节点，将两张图片添加为输入。',
  },
  output: {
    film: outputFilm,
    still: outputStill,
    description: '点击右下角的正面视频节点，将这段视频添加为输出。',
  },
};

export function Demo({ side, active }: { side: 'input' | 'output'; active: boolean }) {
  return <GuideFilm key={side} className="tb-demo" slide={selectionDemos[side]} active={active} />;
}
