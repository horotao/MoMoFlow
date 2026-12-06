// A clipped lamp has lost most of its scene brightness in an 8-bit image.
// Estimate a compact light from its bright core, keeping the diffuse blur
// underneath for the surrounding glow and for broad surfaces such as sky.
const highlight = {
  floor: 185,
  peak: 250,
  gain: 85,
  maxWeight: 4,
  darkSurround: 48,
  brightSurround: 120,
  rolloff: 0.68,
  feather: 0.26,
};
type Pixels = Uint8ClampedArray;
type Light = { x: number; y: number; r: number; g: number; b: number; weight: number };
function smooth(low: number, high: number, v: number) {
  const t = Math.min(1, Math.max(0, (v - low) / (high - low)));
  return t * t * (3 - 2 * t);
}
function brightness(r: number, g: number, b: number) {
  return 0.75 * Math.max(r, g, b) + (0.25 * (r + g + b)) / 3;
}

// Sample the diffuse image outside the iris. A bright patch surrounded by
// snow or sky should fade into its surroundings without a hard polygon.
function surround(src: Pixels, w: number, h: number, x: number, y: number, radius: number) {
  let sum = 0;
  const samples = 16;
  for (let k = 0; k < samples; k++) {
    const angle = (2 * Math.PI * k) / samples;
    const u = Math.min(w - 1, Math.max(0, Math.round(x + 1.6 * radius * Math.cos(angle))));
    const v = Math.min(h - 1, Math.max(0, Math.round(y + 1.6 * radius * Math.sin(angle))));
    const i = 4 * (v * w + u);
    sum += (brightness(src[i], src[i + 1], src[i + 2]) * src[i + 3]) / 255;
  }
  return sum / samples;
}

function lights(src: Pixels, blurred: Pixels, w: number, h: number, radius: number, area: number) {
  const mask = new Uint8Array(w * h);
  // Compare each core with the nearby highlight mass. This keeps small
  // reflections beside a much brighter lamp from producing a second disc.
  const cell = Math.max(4, radius),
    cols = Math.ceil(w / cell),
    rows = Math.ceil(h / cell);
  const energy = new Float64Array(cols * rows);
  for (let p = 0; p < mask.length; p++) {
    const i = p * 4;
    mask[p] = Math.round(
      src[i + 3] * smooth(highlight.floor, highlight.peak, brightness(src[i], src[i + 1], src[i + 2]))
    );
    if (mask[p]) energy[Math.floor(p / (w * cell)) * cols + Math.floor((p % w) / cell)] += mask[p];
  }
  function nearby(x: number, y: number) {
    const u = (x + 0.5) / cell - 0.5,
      v = (y + 0.5) / cell - 0.5;
    let sum = 0;
    for (let j = Math.max(0, Math.ceil(v - 2)); j <= Math.min(rows - 1, v + 2); j++)
      for (let i = Math.max(0, Math.ceil(u - 2)); i <= Math.min(cols - 1, u + 2); i++)
        sum +=
          energy[j * cols + i] * (1 - smooth(1, 2, Math.abs(u - i))) * (1 - smooth(1, 2, Math.abs(v - j)));
    return sum;
  }
  const result: Light[] = [];
  const stack: number[] = [];
  for (let seed = 0; seed < mask.length; seed++) {
    if (!mask[seed]) continue;
    // Flood the eight-connected core. Clear a pixel on discovery so a large
    // white region still needs just one visit per pixel.
    let peak = 0,
      mass = 0,
      sx = 0,
      sy = 0,
      r = 0,
      g = 0,
      b = 0;
    let minX = w,
      minY = h,
      maxX = 0,
      maxY = 0;
    const visit = (p: number) => {
      const m = mask[p],
        x = p % w,
        y = Math.floor(p / w);
      mask[p] = 0;
      stack.push(p);
      peak = Math.max(peak, src[4 * p], src[4 * p + 1], src[4 * p + 2]);
      mass += m;
      sx += m * x;
      sy += m * y;
      r += m * src[4 * p];
      g += m * src[4 * p + 1];
      b += m * src[4 * p + 2];
      minX = Math.min(x, minX);
      maxX = Math.max(x, maxX);
      minY = Math.min(y, minY);
      maxY = Math.max(y, maxY);
    };
    visit(seed);
    while (stack.length) {
      const p = stack.pop()!,
        x = p % w,
        y = Math.floor(p / w);
      for (let v = Math.max(0, y - 1); v <= Math.min(h - 1, y + 1); v++)
        for (let u = Math.max(0, x - 1); u <= Math.min(w - 1, x + 1); u++) {
          const q = v * w + u;
          if (mask[q]) visit(q);
        }
    }
    const extent = Math.max(maxX - minX + 1, maxY - minY + 1);
    const compact = 1 - smooth(0.6, 2.4, extent / radius);
    if (!compact) continue;
    const x = Math.round(sx / mass),
      y = Math.round(sy / mass),
      i = 4 * (y * w + x);
    r /= mass;
    g /= mass;
    b /= mass;
    const contrast = brightness(r, g, b) - brightness(blurred[i], blurred[i + 1], blurred[i + 2]);
    const isolation = smooth(0.006, 0.12, mass / Math.max(mass, nearby(x, y)));
    const fullness = smooth(0.025, 0.26, mass / (255 * extent * extent));
    const darkness =
      1 - smooth(highlight.darkSurround, highlight.brightSurround, surround(blurred, w, h, x, y, radius));
    const strength =
      compact * fullness * isolation * darkness ** 2 * smooth(232, 252, peak) * smooth(32, 155, contrast);
    const weight =
      strength * Math.min(highlight.maxWeight, ((highlight.gain * mass) / (255 * area)) ** highlight.rolloff);
    if (weight > 0) result.push({ x, y, r, g, b, weight });
  }
  return result.sort((a, b) => a.y - b.y);
}

export function enhanceHighlights(
  src: Pixels,
  out: Pixels,
  w: number,
  h: number,
  radius: number,
  area: number,
  distance: (x: number, y: number) => number
) {
  const sources = lights(src, out, w, h, radius, area);
  if (!sources.length) return;
  // Sample the iris once. A soft inner rim avoids a hard cut at its edge.
  const side = 2 * radius + 1,
    iris = new Float32Array(side * side);
  for (let y = -radius; y <= radius; y++)
    for (let x = -radius; x <= radius; x++) {
      const d = distance(x, y);
      iris[(y + radius) * side + x + radius] =
        (1 - smooth(1 - highlight.feather, 1.04 + 0.5 / radius, d)) * (1 - 0.12 * d * d);
    }
  // Mix overlapping lights together before applying the soft highlight
  // shoulder. The original convolution owns alpha, including at cutouts.
  const row = new Float64Array(w * 4);
  let first = 0;
  for (let y = 0; y < h; y++) {
    while (first < sources.length && sources[first].y + radius < y) first++;
    if (first === sources.length) break;
    if (sources[first].y - radius > y) continue;
    row.fill(0);
    for (let k = first; k < sources.length && sources[k].y - radius <= y; k++) {
      const light = sources[k],
        offset = (y - light.y + radius) * side + radius - light.x;
      for (let x = Math.max(0, light.x - radius); x <= Math.min(w - 1, light.x + radius); x++) {
        const weight = light.weight * iris[offset + x],
          i = x * 4;
        row[i] += weight * light.r;
        row[i + 1] += weight * light.g;
        row[i + 2] += weight * light.b;
        row[i + 3] += weight;
      }
    }
    for (let i = 0; i < row.length; i += 4) {
      const j = y * row.length + i,
        weight = row[i + 3];
      if (!weight || !out[j + 3]) continue;
      if (brightness(row[i], row[i + 1], row[i + 2]) <= weight * brightness(out[j], out[j + 1], out[j + 2]))
        continue;
      for (let c = 0; c < 3; c++) out[j + c] = (out[j + c] + row[i + c]) / (1 + weight);
    }
  }
}
