import * as Menu from '@radix-ui/react-dropdown-menu';
import { NodeToolbar, Position, useReactFlow, useStore } from '@xyflow/react';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { imageModelName } from '../../nodes/imageMetadata';
import { upscaleProblem, upscaleResolutions, type UpscaleResolution } from '../../nodes/imageUpscale';
import { creditLabel } from '../../nodes/mediaCredits';
import { nanoBanana3ExtCredits, nanoBanana3ExtModel } from '../../nodes/nanoBanana';
import { isCanvasImageNode, type AppNode, type FileAsset } from '../../nodes/types';
import { ImagePromptIcon } from './ImagePromptIcon';
import { ImagePromptModelBrand } from './ImagePromptModelMenu';
import './image-upscale.css';

export function ImageUpscaleToolbar({ nodeId, asset, initialSize, onClose, onStart }: {
  nodeId: string;
  asset: FileAsset;
  initialSize?: UpscaleResolution;
  onClose: () => void;
  onStart: (resolution: UpscaleResolution, dimensions: { width: number; height: number }) => void;
}) {
  const flow = useReactFlow<AppNode>();
  const bar = useRef<HTMLDivElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const resolution = useRef<HTMLButtonElement>(null);
  const [dimensions, setDimensions] = useState<{ width: number; height: number }>();
  const [failed, setFailed] = useState(false);
  const [choice, setChoice] = useState(initialSize);
  // The history strip lives in canvas coordinates. The toolbar stays at screen size.
  const historyHeight = useStore(state => {
    const node = state.nodeLookup.get(nodeId)?.internals.userNode as AppNode | undefined;
    return node && isCanvasImageNode(node) && (node.data.results?.length ?? 0) > 1 ? 72 * state.transform[2] : 0;
  });

  useLayoutEffect(() => {
    const element = bar.current;
    const root = element?.closest<HTMLElement>('.react-flow');
    if (!element || !root) return;
    const rect = element.parentElement!.getBoundingClientRect();
    const canvas = root.getBoundingClientRect();
    const inspector = root.querySelector('.image-inspector')?.getBoundingClientRect();
    const right = (inspector?.left ?? canvas.right) - 12;
    const dx = Math.max(canvas.left + 12 - rect.left, Math.min(0, right - rect.right));
    const dy = Math.min(0, canvas.bottom - 64 - rect.bottom);
    if (dx || dy) {
      const viewport = flow.getViewport();
      void flow.setViewport({ ...viewport, x: viewport.x + dx, y: viewport.y + dy }, {
        duration: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 200, interpolate: 'linear',
      });
    }
  }, [flow, nodeId]);

  useEffect(() => {
    const trigger = document.activeElement;
    const focus = requestAnimationFrame(() => resolution.current?.focus({ preventScroll: true }));
    const outside = (event: PointerEvent) => {
      const target = event.target;
      if (!(target instanceof Element) || bar.current?.contains(target) || menu.current?.contains(target)) return;
      if (target.closest('.canvas-navigation')) return;
      if (target.closest<HTMLElement>('.react-flow__node')?.dataset.id === nodeId && !target.closest('button, textarea, input, [contenteditable]')) return;
      onClose();
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || menu.current || event.isComposing) return;
      event.preventDefault();
      event.stopPropagation();
      onClose();
      if (trigger instanceof HTMLElement && trigger.isConnected) trigger.focus({ preventScroll: true });
    };
    document.addEventListener('pointerdown', outside, true);
    document.addEventListener('keydown', escape, true);
    return () => {
      cancelAnimationFrame(focus);
      document.removeEventListener('pointerdown', outside, true);
      document.removeEventListener('keydown', escape, true);
    };
  }, [nodeId, onClose]);

  const options = upscaleResolutions.map(tier => ({
    tier, reason: dimensions ? upscaleProblem({ ...asset, ...dimensions }, tier) : '正在读取原图…',
  }));
  const selected = options.find(option => option.tier === choice && !option.reason) ?? options.find(option => !option.reason);
  const problem = failed ? '无法读取原图，请检查图片。' : !selected ? options[0].reason : undefined;

  return <NodeToolbar nodeId={nodeId} position={Position.Bottom} offset={12 + historyHeight} isVisible
    className="image-upscale-anchor nodrag nopan nowheel nokey" style={{ zIndex: 11 }}>
    <div ref={bar} className="image-upscale" role="toolbar" aria-label="放大图片参数"
      onPointerDown={event => event.stopPropagation()} onDoubleClick={event => event.stopPropagation()}
      onClick={event => event.stopPropagation()} onKeyDown={event => event.stopPropagation()}>
      <img hidden src={asset.url} alt="" onError={() => setFailed(true)}
        onLoad={({ currentTarget }) => setDimensions({ width: currentTarget.naturalWidth, height: currentTarget.naturalHeight })} />
      <span className="image-upscale-model" title={imageModelName(nanoBanana3ExtModel)}>
        <ImagePromptModelBrand brand="google" />Nano Banana 3 <span>EXT</span>
      </span>
      <span className="image-upscale-divider" />
      <Menu.Root modal={false}>
        <Menu.Trigger ref={resolution} className="image-upscale-resolution" aria-label="目标分辨率">
          {selected?.tier ?? '—'}<ImagePromptIcon name="chevron" />
        </Menu.Trigger>
        <Menu.Portal>
          <Menu.Content ref={menu} className="image-upscale-menu nodrag nopan nowheel nokey" data-toolbar-surface="glass"
            aria-label="目标分辨率" sideOffset={15} collisionPadding={10} updatePositionStrategy="always"
            onPointerDown={event => event.stopPropagation()} onWheel={event => event.stopPropagation()}
            onKeyDown={event => event.stopPropagation()} onEscapeKeyDown={event => event.stopPropagation()}>
            <Menu.RadioGroup value={selected?.tier}>
              {options.map(({ tier, reason }) => <Menu.RadioItem key={tier} value={tier} disabled={Boolean(reason)}
                onSelect={() => setChoice(tier)}>
                {tier}
                <Menu.ItemIndicator className="image-upscale-check"><ImagePromptIcon name="check" /></Menu.ItemIndicator>
              </Menu.RadioItem>)}
            </Menu.RadioGroup>
          </Menu.Content>
        </Menu.Portal>
      </Menu.Root>
      <span className="image-upscale-divider" />
      <span className="image-upscale-cost" role="status" aria-label="预计用量">
        {selected && !failed ? creditLabel(nanoBanana3ExtCredits[selected.tier]) : '—'}
      </span>
      <button type="button" className="image-upscale-start" disabled={!selected || failed} aria-description={problem}
        onClick={() => dimensions && selected && onStart(selected.tier, dimensions)}>开始放大</button>
    </div>
  </NodeToolbar>;
}
