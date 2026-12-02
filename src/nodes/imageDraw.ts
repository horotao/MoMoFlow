import { assetResources } from './assetResources.ts';
import type { FileAsset } from './types';

export type DrawTool = 'brush' | 'rect';
export type DrawPoint = { x: number; y: number };
export type DrawBrushShape = { kind: 'brush'; color: string; strokeWidth: number; points: DrawPoint[] };
export type DrawRectShape = { kind: 'rect'; color: string; strokeWidth: number; x: number; y: number; width: number; height: number };
export type DrawShape = DrawBrushShape | DrawRectShape;

export const drawPaletteColors = [
  { id: 'red', label: '红色', value: '#ef4444' },
  { id: 'orange', label: '橙色', value: '#f97316' },
  { id: 'yellow', label: '黄色', value: '#facc15' },
  { id: 'green', label: '绿色', value: '#22c55e' },
  { id: 'blue', label: '蓝色', value: '#3b82f6' },
  { id: 'purple', label: '紫色', value: '#a855f7' },
  { id: 'white', label: '白色', value: '#ffffff' },
  { id: 'black', label: '黑色', value: '#111110' },
] as const;

export const defaultDrawColor = drawPaletteColors[0].value;
export const defaultDrawStrokeWidth = 4;

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
const roundCoord = (value: number) => Math.round(value * 100) / 100;

export function clampDrawPoint(point: DrawPoint, size: { width: number; height: number }): DrawPoint {
  return {
    x: roundCoord(clamp(point.x, 0, size.width)),
    y: roundCoord(clamp(point.y, 0, size.height)),
  };
}

export function normalizeDrawRect(start: DrawPoint, end: DrawPoint, size: { width: number; height: number }) {
  const a = clampDrawPoint(start, size);
  const b = clampDrawPoint(end, size);
  const x = Math.min(a.x, b.x);
  const y = Math.min(a.y, b.y);
  return {
    x: roundCoord(x),
    y: roundCoord(y),
    width: roundCoord(Math.abs(b.x - a.x)),
    height: roundCoord(Math.abs(b.y - a.y)),
  };
}

export function brushPathData(points: readonly DrawPoint[]): string {
  if (!points.length) return '';
  const [first, ...rest] = points;
  if (!rest.length) return `M${first.x} ${first.y}h.01`;
  return `M${first.x} ${first.y}${rest.map(({ x, y }) => `L${x} ${y}`).join('')}`;
}

export function drawShapesOnContext(
  context: CanvasRenderingContext2D,
  shapes: readonly DrawShape[],
  viewSize: { width: number; height: number },
  targetSize: { width: number; height: number },
) {
  const scaleX = targetSize.width / viewSize.width;
  const scaleY = targetSize.height / viewSize.height;
  const strokeScale = (scaleX + scaleY) / 2;

  for (const shape of shapes) {
    context.save();
    context.strokeStyle = shape.color;
    context.lineWidth = Math.max(1, shape.strokeWidth * strokeScale);
    if (shape.kind === 'brush') {
      if (!shape.points.length) {
        context.restore();
        continue;
      }
      context.lineCap = 'round';
      context.lineJoin = 'round';
      context.beginPath();
      const [first, ...rest] = shape.points;
      context.moveTo(first.x * scaleX, first.y * scaleY);
      if (!rest.length) {
        context.lineTo(first.x * scaleX + 0.01, first.y * scaleY);
      } else {
        for (const point of rest) context.lineTo(point.x * scaleX, point.y * scaleY);
      }
      context.stroke();
    } else if (shape.width > 0 && shape.height > 0) {
      context.lineJoin = 'miter';
      context.strokeRect(
        shape.x * scaleX,
        shape.y * scaleY,
        shape.width * scaleX,
        shape.height * scaleY,
      );
    }
    context.restore();
  }
}

export async function renderDrawnImageAsset(
  source: FileAsset,
  shapes: readonly DrawShape[],
  viewSize: { width: number; height: number },
): Promise<FileAsset> {
  const release = assetResources.retain([source.url]);
  try {
    const response = await fetch(source.url);
    if (!response.ok) throw new Error('无法读取原图，请重试。');
    const bitmap = await createImageBitmap(await response.blob());
    try {
      const canvas = document.createElement('canvas');
      canvas.width = bitmap.width;
      canvas.height = bitmap.height;
      const context = canvas.getContext('2d');
      if (!context) throw new Error('无法保存绘制图片，请重试。');
      context.drawImage(bitmap, 0, 0, bitmap.width, bitmap.height);
      drawShapesOnContext(context, shapes, viewSize, { width: bitmap.width, height: bitmap.height });
      const blob = await new Promise<Blob>((resolve, reject) => {
        canvas.toBlob(value => value ? resolve(value) : reject(new Error('无法保存绘制图片。')), 'image/png');
      });
      const contentHash = [...new Uint8Array(await crypto.subtle.digest('SHA-256', await blob.arrayBuffer()))]
        .map(value => value.toString(16).padStart(2, '0'))
        .join('');
      const baseName = source.name.replace(/\.[^.]+$/, '') || 'image';
      return {
        id: crypto.randomUUID(),
        kind: 'image',
        name: `${baseName}-draw.png`,
        url: assetResources.create(blob),
        mimeType: 'image/png',
        size: blob.size,
        width: bitmap.width,
        height: bitmap.height,
        createdAt: Date.now(),
        contentHash,
      };
    } finally {
      bitmap.close();
    }
  } finally {
    release();
  }
}
