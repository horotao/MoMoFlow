import { useEffect, useState } from 'react';
import { assetBlob } from '../../fileMedia';
import type { FileAsset } from '../../types';
import { surface } from './surface';

export async function readImage(asset: FileAsset, signal: AbortSignal) {
  const url = URL.createObjectURL(await assetBlob(asset, signal));
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    signal.throwIfAborted();
    return image;
  } finally {
    URL.revokeObjectURL(url);
  }
}
export async function renderPng<T>(
  asset: FileAsset,
  settings: T,
  draw: (image: HTMLImageElement, settings: T, out: CanvasRenderingContext2D) => void,
  signal: AbortSignal
) {
  const image = await readImage(asset, signal);
  const width = image.naturalWidth,
    height = image.naturalHeight;
  const out = surface(width, height);
  draw(image, settings, out);
  const blob = await new Promise<Blob>((resolve, reject) =>
    out.canvas.toBlob((b) => (b ? resolve(b) : reject(Error('PNG 编码失败'))), 'image/png')
  );
  signal.throwIfAborted();
  return { blob, width, height };
}

export function useActionImage(asset: FileAsset, report: (message: string) => void) {
  const [image, setImage] = useState<HTMLImageElement>();
  useEffect(() => {
    const abort = new AbortController();
    void readImage(asset, abort.signal)
      .then(setImage)
      .catch(() => {
        if (!abort.signal.aborted) report('无法读取输入图片');
      });
    return () => abort.abort();
  }, [asset, report]);
  return image;
}
