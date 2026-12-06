import { useLayoutEffect, useRef } from 'react';
import type { FileAsset } from '../../types';
import { useActionImage } from './image';

export function ImagePreview<T>({
  readPixels = false,
  label,
  draw,
  asset,
  settings,
  report,
}: {
  asset: FileAsset;
  readPixels?: boolean;
  label: string;
  draw: (image: HTMLImageElement, settings: T, out: CanvasRenderingContext2D) => void;
  settings: T;
  report: (message: string) => void;
}) {
  const image = useActionImage(asset, report);
  const frame = useRef<HTMLCanvasElement>(null);
  useLayoutEffect(() => {
    if (!image) return;
    const id = requestAnimationFrame(() => {
      try {
        const out = frame.current?.getContext('2d', { willReadFrequently: readPixels });
        if (!out) throw Error();
        draw(image, settings, out);
        report('');
      } catch {
        // A failed redraw must not leave the previous effect on screen.
        if (frame.current) frame.current.width = 0;
        report('无法生成' + label + '预览');
      }
    });
    return () => cancelAnimationFrame(id);
  }, [image, settings, report, draw, label, readPixels]);

  if (!image) return null;
  const ratio = image.naturalWidth / image.naturalHeight;
  return (
    <div className="action-art" style={{ aspectRatio: ratio, width: 'min(100%, ' + ratio * 100 + 'cqh)' }}>
      <canvas ref={frame} aria-label={label + '预览'} />
    </div>
  );
}
