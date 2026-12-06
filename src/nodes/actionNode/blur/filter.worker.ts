import { filterImage } from './filter';
import type { Settings } from './settings';

type Request = { image?: ImageData; settings: Settings; scale: number; keepSource?: boolean };
let cached: ImageData | undefined;

self.onmessage = ({ data }: MessageEvent<Request>) => {
  const { settings, scale } = data;
  if (data.keepSource && data.image) cached = data.image;
  const image = data.image ?? cached;
  if (!image) throw new Error('缺少模糊源图');
  const result = filterImage(image, settings, scale, !!cached);
  self.postMessage(result, { transfer: [result.data.buffer] });
};
