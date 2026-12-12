import * as Tooltip from '@radix-ui/react-tooltip';
import { useEffect, useRef, useState, type ReactElement } from 'react';
import type { CanvasTechnique } from '../../nodes/technique';
import { useReducedMotion } from 'motion/react';
import { swapBackgroundId } from '../../nodes/swapBackgroundExample';
import { normalMapId } from '../technique/normalMap';
import swapPoster from './assets/swap-background/poster.jpg';
import swapPreview from './assets/swap-background/preview.mp4';
import reference from './assets/character-lock/reference.webp';
import headBack from './assets/character-lock/head-back.webp';
import headProfile from './assets/character-lock/head-profile.webp';
import headThreeQuarter from './assets/character-lock/head-three-quarter.webp';
import bodyBack from './assets/character-lock/body-back.webp';
import bodyProfile from './assets/character-lock/body-profile.webp';
import bodyThreeQuarter from './assets/character-lock/body-three-quarter.webp';

const angles = [headBack, headProfile, headThreeQuarter, bodyBack, bodyProfile, bodyThreeQuarter];

function SwapDemo({ cover }: { cover: string }) {
  const reduced = useReducedMotion();
  const [failed, setFailed] = useState(false);
  return (
    <div className="flora-technique-demo flora-swap-demo" aria-hidden="true">
      {reduced || failed ? <img src={cover} alt="" draggable={false} /> : (
        <video
          muted autoPlay playsInline loop disablePictureInPicture
          poster={swapPoster}
          src={swapPreview}
          onError={() => setFailed(true)}
        />
      )}
    </div>
  );
}

function CharacterLockDemo() {
  return (
    <div className="flora-technique-demo" aria-hidden="true">
      <img className="flora-technique-reference" src={reference} alt="" draggable={false} />
      <div className="flora-technique-angles">
        {angles.map((src) => <img key={src} src={src} alt="" draggable={false} />)}
      </div>
    </div>
  );
}

function previewPlacement(trigger: HTMLButtonElement | null) {
  const row = trigger?.getBoundingClientRect();
  const menu = trigger?.closest('[role="dialog"]')?.getBoundingClientRect();
  // Radix flips to the left automatically. Only stack when neither side fits.
  if (!row || !menu || Math.max(row.left, window.innerWidth - row.right) >= 256 + 12 + 8) {
    return { side: 'right', sideOffset: 12 } as const;
  }
  return menu.top > window.innerHeight - menu.bottom
    ? { side: 'top', sideOffset: row.top - menu.top + 8 } as const
    : { side: 'bottom', sideOffset: menu.bottom - row.bottom + 8 } as const;
}

export function TechniquePreview({ children, item }: { children: ReactElement; item: CanvasTechnique }) {
  const swap = item.id === swapBackgroundId;
  const normals = item.id === normalMapId;
  const trigger = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const [placement, setPlacement] = useState(() => previewPlacement(null));
  const timer = useRef<number>();
  const cancelClose = () => window.clearTimeout(timer.current);
  useEffect(() => {
    if (!open) return;
    const dismiss = () => setOpen(false);
    window.addEventListener('resize', dismiss);
    return () => {
      cancelClose();
      window.removeEventListener('resize', dismiss);
    };
  }, [open]);

  // Allow crossing the gap, but also close if the pointer stops just outside the row.
  function changeOpen(next: boolean) {
    cancelClose();
    if (next) {
      setPlacement(previewPlacement(trigger.current));
      setOpen(true);
    } else timer.current = window.setTimeout(() => setOpen(false), 120);
  }

  return (
    <Tooltip.Provider delayDuration={150} disableHoverableContent>
      <Tooltip.Root open={open} onOpenChange={changeOpen}>
        <Tooltip.Trigger asChild ref={trigger} onPointerEnter={cancelClose}>{children}</Tooltip.Trigger>
        <Tooltip.Portal>
          <Tooltip.Content
            className="flora-technique-preview"
            {...placement}
            align="start"
            collisionPadding={8}
            onPointerEnter={cancelClose}
            onPointerLeave={() => changeOpen(false)}
          >
            {normals ? (
              <div className="flora-technique-demo flora-normal-demo" aria-hidden="true">
                <img src={item.data.inputs[0]?.presets[0]} alt="" draggable={false} />
                <img src={item.data.cover} alt="" draggable={false} />
              </div>
            ) : swap ? <SwapDemo cover={item.data.cover} /> : <CharacterLockDemo />}
            <div className="flora-technique-caption">
              <strong>{item.data.name}</strong>
              <span>{swap || normals ? item.data.description : '同一角色，6 个不同角度'}</span>
            </div>
          </Tooltip.Content>
        </Tooltip.Portal>
      </Tooltip.Root>
    </Tooltip.Provider>
  );
}
