import { surface } from '../shared/surface';
import type { ScopeMode } from './settings';

const sizes = { histogram: [152, 84], waveform: [152, 96], vectorscope: [112, 112] } as const;
type Band = keyof typeof sizes;
const background = 12;
function sample(src: HTMLCanvasElement, w: number, h: number) {
  const ctx = surface(w, h);
  ctx.drawImage(src, 0, 0, w, h);
  return ctx.getImageData(0, 0, w, h).data;
}
function histogram(ctx: CanvasRenderingContext2D, src: HTMLCanvasElement) {
  const data = sample(src, 200, 200),
    bins = new Uint32Array(768);
  for (let i = 0; i < data.length; i += 4)
    if (data[i + 3]) {
      for (let j = 0; j < 3; j++) bins[j * 256 + data[i + j]]++;
    }
  const peak = Math.max(1, ...bins),
    { width, height } = ctx.canvas;
  ctx.fillStyle = 'rgb(12 12 12)';
  ctx.fillRect(0, 0, width, height);
  ctx.globalCompositeOperation = 'lighter';
  ['#ff5050', '#49eb89', '#548eff'].forEach((color, j) => {
    ctx.beginPath();
    ctx.strokeStyle = color;
    ctx.lineWidth = 2;
    for (let x = 0; x < 256; x++)
      ctx.lineTo((x * (width - 1)) / 255, height - 1 - (bins[j * 256 + x] * (height - 2)) / peak);
    ctx.stroke();
  });
}
function density(ctx: CanvasRenderingContext2D, src: HTMLCanvasElement, vector: boolean) {
  const { width: w, height: h } = ctx.canvas;
  const pixels = vector ? sample(src, 140, 140) : sample(src, w, 96);
  const counts = new Uint32Array(w * h * 4),
    frame = ctx.createImageData(w, h);
  const radius = w / 2 - 2;
  for (let i = 0; i < pixels.length; i += 4) {
    if (!pixels[i + 3]) continue;
    if (vector) {
      const l = 0.299 * pixels[i] + 0.587 * pixels[i + 1] + 0.114 * pixels[i + 2];
      const x = Math.trunc(w / 2 + ((pixels[i + 2] - l) * radius * 1.4) / 255);
      const y = Math.trunc(h / 2 - ((pixels[i] - l) * radius * 1.4) / 255);
      if (x < 0 || y < 0 || x >= w || y >= h) continue;
      const offset = (y * w + x) * 4;
      counts[offset + 3]++;
      for (let c = 0; c < 3; c++) counts[offset + c] += pixels[i + c];
    } else {
      for (let c = 0; c < 3; c++) {
        const y = Math.floor(((255 - pixels[i + c]) * (h - 1)) / 255);
        counts[4 * (y * w + ((i / 4) % w)) + c]++;
      }
    }
  }
  for (let i = 0; i < counts.length; i += 4) {
    const n = counts[i + 3],
      gain = n ? (1 - Math.exp(-0.6 * n)) / n : 0;
    for (let c = 0; c < 3; c++)
      frame.data[i + c] =
        background + (vector ? counts[i + c] * gain : 235 * (1 - Math.exp(-0.55 * counts[i + c])));
    frame.data[i + 3] = 255;
  }
  ctx.putImageData(frame, 0, 0);
  if (vector) {
    ctx.strokeStyle = 'rgba(255,255,255,.35)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(w / 2, h / 2, radius, 0, Math.PI * 2);
    ctx.moveTo(2, h / 2);
    ctx.lineTo(w - 2, h / 2);
    ctx.moveTo(w / 2, 2);
    ctx.lineTo(w / 2, h - 2);
    ctx.stroke();
  }
}
export function paintScope(canvas: HTMLCanvasElement, src: HTMLCanvasElement, mode: ScopeMode) {
  const bands: Band[] = mode === 'all' ? ['histogram', 'waveform', 'vectorscope'] : [mode];
  canvas.width = 2 * Math.max(...bands.map((k) => sizes[k][0]));
  canvas.height = 2 * bands.reduce((h, k) => h + sizes[k][1] + 4, -4);
  const ctx = canvas.getContext('2d')!;
  let y = 0;
  for (const k of bands) {
    const band = surface(sizes[k][0] * 2, sizes[k][1] * 2);
    if (k === 'histogram') histogram(band, src);
    else density(band, src, k === 'vectorscope');
    ctx.drawImage(band.canvas, (canvas.width - band.canvas.width) / 2, y);
    y += band.canvas.height + 8;
  }
}
