import type { Settings } from './settings';
import { enhanceHighlights } from './bokehHighlights.ts';

type Pixels = Uint8ClampedArray;
const clamp = (v: number, max: number) => Math.min(max, Math.max(0, v));

// Add a row of horizontal window sums. Keep premultiplied channels at full
// precision until the entire kernel has been accumulated.
function addRow(row: Float64Array, src: Pixels, start: number, extent: number, weight: number) {
  const w = row.length / 4;
  let r = 0,
    g = 0,
    b = 0,
    a = 0;
  for (let x = -extent; x <= extent; x++) {
    const i = start + 4 * clamp(x, w - 1),
      alpha = src[i + 3];
    r += src[i] * alpha;
    g += src[i + 1] * alpha;
    b += src[i + 2] * alpha;
    a += alpha;
  }
  for (let x = 0; x < w; x++) {
    const i = x * 4;
    row[i] += weight * r;
    row[i + 1] += weight * g;
    row[i + 2] += weight * b;
    row[i + 3] += weight * a;
    const left = start + 4 * Math.max(0, x - extent),
      right = start + 4 * Math.min(w - 1, x + extent + 1);
    const la = src[left + 3],
      ra = src[right + 3];
    r += src[right] * ra - src[left] * la;
    g += src[right + 1] * ra - src[left + 1] * la;
    b += src[right + 2] * ra - src[left + 2] * la;
    a += ra - la;
  }
}

function writeRow(row: Float64Array, out: Pixels, y: number, area: number) {
  for (let i = 0; i < row.length; i += 4) {
    const j = y * row.length + i,
      alpha = row[i + 3];
    if (!alpha) continue;
    out[j] = row[i] / alpha;
    out[j + 1] = row[i + 1] / alpha;
    out[j + 2] = row[i + 2] / alpha;
    out[j + 3] = alpha / area;
  }
}

// The square window only gains and loses one scanline per step.
function box(src: Pixels, out: Pixels, w: number, h: number, radius: number) {
  const row = new Float64Array(w * 4);
  const add = (y: number, sign: number) => addRow(row, src, clamp(y, h - 1) * row.length, radius, sign);
  for (let y = -radius; y <= radius; y++) add(y, 1);
  for (let y = 0; y < h; y++) {
    writeRow(row, out, y, (2 * radius + 1) ** 2);
    add(y - radius, -1);
    add(y + radius + 1, 1);
  }
}

// Each horizontal slice of the aperture is symmetric. Represent partial pixel
// coverage by adding nested spans, so even a tiny iris retains its shape.
function aperture(radius: number, shape: Settings['bokehShape']) {
  const sides = shape === 'pentagon' ? 5 : shape === 'hexagon' ? 6 : 0;
  const normals = Array.from({ length: sides }, (_, k) => {
    const angle = ((2 * k + 1) * Math.PI) / sides - Math.PI / 2;
    return [Math.cos(angle), Math.sin(angle)];
  });
  const limit = sides ? radius * Math.cos(Math.PI / sides) : radius;
  // Normalized distance to the same iris for diffuse light and bright sources.
  const distance = (x: number, y: number) => {
    if (!sides) return Math.hypot(x, y) / radius;
    let projection = 0;
    for (const [nx, ny] of normals) projection = Math.max(projection, nx * x + ny * y);
    return projection / limit;
  };
  const n = radius <= 8 ? 8 : 1;
  const spans = [];
  let area = 0;
  for (let dy = -radius; dy <= radius; dy++) {
    let previous = 0;
    for (let x = radius; x >= 0; x--) {
      let coverage = 0;
      for (let i = 0; i < n; i++)
        for (let j = 0; j < n; j++)
          if (distance(x + (i + 0.5) / n - 0.5, dy + (j + 0.5) / n - 0.5) <= 1 + 1e-9) coverage++;
      const weight = (coverage - previous) / (n * n);
      if (weight > 0) {
        spans.push({ dy, x, weight });
        area += (2 * x + 1) * weight;
      }
      previous = coverage;
      if (coverage === n * n) break;
    }
  }
  return { spans, area, distance };
}

// Sum complete rows of the iris using sliding windows. This avoids holes in
// bright highlights at large radii and needs only one extra scanline.
function bokeh(
  src: Pixels,
  out: Pixels,
  w: number,
  h: number,
  radius: number,
  shape: Settings['bokehShape']
) {
  const { spans, area, distance } = aperture(radius, shape);
  const row = new Float64Array(w * 4);
  for (let y = 0; y < h; y++) {
    row.fill(0);
    for (const { dy, x: extent, weight } of spans) {
      const start = clamp(y - dy, h - 1) * w * 4;
      addRow(row, src, start, extent, weight);
    }
    writeRow(row, out, y, area);
  }
  enhanceHighlights(src, out, w, h, radius, area, distance);
}

function neighborhood(radius: number) {
  const offsets = [[0, 0]];
  if (radius <= 8) {
    for (let y = -radius; y <= radius; y++)
      for (let x = -radius; x <= radius; x++)
        if ((x || y) && x * x + y * y <= radius * radius) offsets.push([x, y]);
  } else {
    // Bound work for large photos. Mirrored pairs avoid shifting an edge.
    const count = 96;
    for (let i = 1; i <= count; i++) {
      const angle = i * Math.PI * (3 - Math.sqrt(5)),
        distance = radius * Math.sqrt(i / count);
      const x = Math.round(distance * Math.cos(angle)),
        y = Math.round(distance * Math.sin(angle));
      offsets.push([x, y], [-x, -y]);
    }
  }
  return offsets.map(([x, y]) => ({ x, y, spatial: Math.exp(-(x * x + y * y) / (radius * radius)) }));
}

function bilateral(src: Pixels, out: Pixels, w: number, h: number, radius: number, threshold: number) {
  const samples = neighborhood(radius);
  const range = new Float32Array(3 * 255 ** 2 + 1);
  for (let d = 0; d < range.length; d++) range[d] = Math.exp(-d / (2 * threshold ** 2));
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = 4 * (y * w + x);
      let r = 0,
        g = 0,
        b = 0,
        a = 0,
        total = 0;
      for (const sample of samples) {
        const j = 4 * (clamp(y + sample.y, h - 1) * w + clamp(x + sample.x, w - 1));
        const d = (src[j] - src[i]) ** 2 + (src[j + 1] - src[i + 1]) ** 2 + (src[j + 2] - src[i + 2]) ** 2;
        const weight = sample.spatial * range[d],
          alpha = weight * src[j + 3];
        r += alpha * src[j];
        g += alpha * src[j + 1];
        b += alpha * src[j + 2];
        a += alpha;
        total += weight;
      }
      out[i] = r / (a || 1);
      out[i + 1] = g / (a || 1);
      out[i + 2] = b / (a || 1);
      out[i + 3] = a / total;
    }
}

export function independentFilter(src: Pixels, w: number, h: number, radius: number, s: Settings) {
  const out = new Uint8ClampedArray(src.length);
  if (s.blurType === 'box') {
    box(src, out, w, h, radius);
  } else if (s.blurType === 'bilateral') bilateral(src, out, w, h, radius, s.edgeThreshold);
  else bokeh(src, out, w, h, radius, s.bokehShape);
  return out;
}
