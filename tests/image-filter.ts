import { drawFilter, filterSizeError } from '../src/nodes/actionNode/imageFilter/render';
import { filterSettings, type Filter } from '../src/nodes/actionNode/imageFilter/settings';
import { renderPng } from '../src/nodes/actionNode/shared/image';
import { surface } from '../src/nodes/actionNode/shared/surface';

// RGB samples from FLORA's browser action on the opaque pattern below.
const samples: Record<Filter, number[][]> = {
  grayscale: [
    [165, 165, 165],
    [73, 73, 73],
    [182, 182, 182],
  ],
  sepia: [
    [226, 201, 157],
    [101, 90, 70],
    [239, 213, 166],
  ],
  invert: [
    [133, 80, 27],
    [225, 172, 119],
    [87, 34, 237],
  ],
  bw: [
    [255, 255, 255],
    [0, 0, 0],
    [255, 255, 255],
  ],
  posterize: [
    [96, 160, 224],
    [0, 64, 128],
    [160, 192, 0],
  ],
  solarize: [
    [122, 80, 27],
    [30, 83, 119],
    [87, 34, 18],
  ],
  duotone: [
    [174, 146, 125],
    [92, 74, 84],
    [189, 159, 133],
  ],
  clarendon: [
    [102, 192, 255],
    [0, 73, 170],
    [172, 255, 0],
  ],
  moon: [
    [174, 174, 174],
    [59, 59, 59],
    [196, 196, 196],
  ],
  nashville: [
    [142, 180, 203],
    [50, 88, 111],
    [188, 226, 45],
  ],
  noir: [
    [187, 187, 187],
    [53, 53, 53],
    [205, 205, 205],
  ],
  fade: [
    [139, 177, 216],
    [61, 99, 138],
    [175, 213, 66],
  ],
  vignette: [
    [70, 100, 131],
    [17, 47, 78],
    [107, 141, 11],
  ],
  colorpop: [
    [165, 165, 165],
    [73, 73, 73],
    [182, 182, 182],
  ],
  crossprocess: [
    [133, 183, 220],
    [37, 81, 137],
    [181, 233, 31],
  ],
  halftone: [
    [255, 255, 255],
    [253, 253, 253],
    [255, 255, 255],
  ],
};
const width = 137,
  height = 91;
const pixels = (ctx: CanvasRenderingContext2D) => ctx.getImageData(0, 0, width, height).data;
async function decode(canvas: HTMLCanvasElement) {
  const image = new Image();
  image.src = canvas.toDataURL();
  await image.decode();
  return image;
}

async function run() {
  // At 45 degrees the rotated 16 px square fits one 23 px cell.
  const tiny = { width: 16, height: 16 };
  const grid = filterSettings({ filter: 'halftone', dotSize: 23, dotAngle: 45 });
  if (filterSizeError(grid, tiny) || !filterSizeError({ ...grid, dotAngle: 0 }, tiny))
    throw Error('rotated grid boundary');
  const oversized = { ...grid, dotSize: 40 };
  if (!filterSizeError(oversized, tiny).includes('调小网点')
    || filterSizeError({ ...oversized, intensity: 0 }, tiny)
    || filterSizeError({ ...oversized, filter: 'bw' }, tiny))
    throw Error('oversized grid validation');

  const input = surface(width, height),
    out = surface(width, height);
  const frame = input.createImageData(width, height);
  for (let i = 0; i < frame.data.length; i++)
    frame.data[i] = i % 4 === 3 ? 255 : (i * 53 + Math.floor(i / 67) * 31) % 256;
  input.putImageData(frame, 0, 0);
  const opaque = await decode(input.canvas);
  input.clearRect(0, 0, 10, 10);
  input.fillStyle = 'rgba(80,160,240,0.5)';
  input.fillRect(10, 0, 10, 10);
  const image = await decode(input.canvas);
  const asset = { id: 'source', name: 'source.png', kind: 'image', url: image.src } as const;
  const original = pixels(input);
  for (const filter of Object.keys(samples) as Filter[]) {
    drawFilter(opaque, filterSettings({ filter }), out);
    const actual = pixels(out);
    samples[filter].forEach((rgb, index) => {
      const offset = [112, 1250, 6312][index] * 4;
      const tolerance = filter === 'halftone' ? 3 : 0;
      if (rgb.some((v, c) => Math.abs(actual[offset + c] - v) > tolerance))
        throw Error(filter + ' reference ' + index);
    });
    drawFilter(image, filterSettings({ filter, intensity: 0 }), out);
    if (pixels(out).some((v, i) => Math.abs(v - original[i]) > 1)) throw Error(filter + ' zero intensity');
    const settings = filterSettings({ filter, intensity: 0.45, dotAngle: 23, dotSize: 7 });
    drawFilter(image, settings, out);
    const preview = pixels(out);
    if (preview.some((v, i) => i % 4 === 3 && v !== original[i])) throw Error(filter + ' alpha');
    const result = await renderPng(asset, settings, drawFilter, new AbortController().signal);
    const bitmap = await createImageBitmap(result.blob);
    try {
      if (result.blob.type !== 'image/png' || bitmap.width !== width || bitmap.height !== height)
        throw Error(filter + ' dimensions');
      out.clearRect(0, 0, width, height);
      out.drawImage(bitmap, 0, 0);
      if (pixels(out).some((v, i) => Math.abs(v - preview[i]) > (i % 4 === 3 ? 0 : 1)))
        throw Error(filter + ' PNG mismatch');
    } finally {
      bitmap.close();
    }
  }
  // Complete cells only, including the unprinted strip at the right edge.
  input.fillStyle = '#000';
  input.fillRect(0, 0, width, height);
  drawFilter(
    await decode(input.canvas),
    filterSettings({ filter: 'halftone', dotAngle: 0, dotColor: '#ff0000', dotBg: '#0000ff' }),
    out
  );
  const dots = pixels(out);
  if (dots[(5 * width + 5) * 4] !== 255 || dots[(5 * width + 136) * 4 + 2] !== 255)
    throw Error('dot or background');
}
const status = document.querySelector('pre')!;
void run().then(
  () => {
    status.textContent = 'PASS · 16 presets, alpha, zero intensity, PNG parity and dot grid';
  },
  (error) => {
    status.textContent = 'FAIL · ' + error;
  }
);
