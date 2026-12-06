import { useLayoutEffect, useRef } from 'react';
import type { FileAsset } from '../../types';
import { useActionImage } from '../shared/image';
import { drawTint } from './render';
import type { Tint } from './settings';

export function TintPreview({
  asset,
  settings,
  report,
}: {
  asset: FileAsset;
  settings: Tint;
  report: (message: string) => void;
}) {
  const image = useActionImage(asset, report);
  const frame = useRef<HTMLCanvasElement>(null);
  useLayoutEffect(() => {
    if (!image) return;
    const id = requestAnimationFrame(() => {
      try {
        const out = frame.current?.getContext('2d', { willReadFrequently: true });
        if (!out) throw Error();
        drawTint(image, settings, out);
        report('');
      } catch {
        report('无法生成颜色着色预览');
      }
    });
    return () => cancelAnimationFrame(id);
  }, [image, settings, report]);

  if (!image) return null;
  const ratio = image.naturalWidth / image.naturalHeight;
  return (
    <div className="action-art" style={{ aspectRatio: ratio, width: 'min(100%, ' + ratio * 100 + 'cqh)' }}>
      <canvas ref={frame} aria-label="颜色着色预览" />
    </div>
  );
}
