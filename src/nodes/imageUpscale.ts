import { nanoBananaInputFormats } from './nanoBanana.ts';

export const upscaleResolutions = ['2K', '4K', '8K'] as const;
export type UpscaleResolution = typeof upscaleResolutions[number];
export const upscaleUploadMiB = 30;
const tierPixels = { '2K': 2048 ** 2, '4K': 4096 ** 2, '8K': 8192 ** 2 };

type Source = { width: number; height: number; size?: number; mimeType?: string };
export type UpscaleRequest = Pick<Source, 'width' | 'height'> & {
  sourceNodeId: string; sourceId: string; url: string; imageSize: UpscaleResolution;
};

// EXT checks the source *area*, including for panoramic images. Our upload
// endpoint has tighter limits than the upscaler itself (40 MP and 30 MiB).
export function upscaleProblem({ width, height, size, mimeType }: Source, resolution: UpscaleResolution) {
  if (!upscaleResolutions.includes(resolution)) return '请选择 2K、4K 或 8K。';
  if (mimeType && !nanoBananaInputFormats.includes(mimeType)) return '请使用 PNG、JPEG 或 WebP 图片。';
  if (size !== undefined && (!size || size > upscaleUploadMiB * 1024 ** 2)) return '请使用不超过 30 MiB 的图片。';
  const short = Math.min(width, height), long = Math.max(width, height);
  if (!Number.isInteger(short) || !Number.isInteger(long) || short < 16 || long > 16384) {
    return '图片每条边需在 16 到 16384 像素之间。';
  }
  if (long > short * 8) return '图片宽高比需在 1:8 到 8:1 之间。';
  const pixels = width * height;
  if (pixels > 40000000) return '上传图片不能超过 4000 万像素。';
  if (pixels >= tierPixels[resolution]) return '原图已达到或超过该分辨率。';
  if (resolution === '8K' && pixels <= 2097152) return '直接放大到 8K 需要原图超过 2,097,152 像素。';
}
