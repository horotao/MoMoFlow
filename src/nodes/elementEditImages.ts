export type ElementBoxAction = 'extract' | 'remove';
export type ElementBoxEdit = { label: string; source: number[]; target?: number[]; action?: ElementBoxAction; color?: string };

async function encode(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve,reject)=>canvas.toBlob(blob=>blob ? resolve(blob) : reject(new Error('无法编码图片。')), 'image/jpeg', .95));
}

export async function elementEditImages(original: Blob, edits: ElementBoxEdit[], signal: AbortSignal) {
  const bitmap = await createImageBitmap(original);
  const canvas = document.createElement('canvas');
  try {
    signal.throwIfAborted();
    const scale = Math.min(1,2048/Math.max(bitmap.width, bitmap.height));
    canvas.width = Math.max(1,Math.round(bitmap.width*scale)); canvas.height = Math.max(1,Math.round(bitmap.height*scale));
    const ctx=canvas.getContext('2d'); if (!ctx) throw new Error('无法读取图片。');
    ctx.fillStyle='white'; ctx.fillRect(0,0,canvas.width,canvas.height); ctx.drawImage(bitmap,0,0,canvas.width,canvas.height);
  } finally { bitmap.close(); }
  // This canvas is a disposable copy of the asset. Encode it before drawing.
  const clean = await encode(canvas);
  if (!edits.length) return [clean];
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('无法生成选框参考图。');
  const { width, height } = canvas;
  const font = Math.max(10, Math.round(Math.min(width, height) * .022));
  ctx.font = `bold ${font}px Arial`;
  ctx.lineWidth = Math.max(2, font / 4);
  function mark([top, left, bottom, right]: number[], color: string, label: string) {
    if (!ctx) return;
    const x = left * width / 1000, y = top * height / 1000;
    ctx.strokeStyle = color;
    ctx.strokeRect(x, y, (right-left)*width/1000, (bottom-top)*height/1000);
    const w = ctx.measureText(label).width + font*.7, h = font*1.4;
    const lx = Math.max(0, Math.min(x, width-w)), ly = y >= h ? y-h : y;
    ctx.fillStyle = color;
    ctx.fillRect(lx, ly, w, h);
    ctx.fillStyle = '#141414';
    ctx.fillText(label, lx+font*.35, ly+font);
  }
  edits.forEach(({source,target}, index) => {
    const suffix = edits.length > 1 ? ' '+(index+1) : '';
    mark(source, '#ff75b9', 'SOURCE'+suffix);
    if (target) mark(target, '#41f9bb', 'TARGET'+suffix);
  });
  return [clean, await encode(canvas)];
}
