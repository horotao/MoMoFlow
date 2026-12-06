import type { Effect } from './settings';

// UV origin is bottom left. Keep the source dimensions even in a small preview:
// the grid, scanlines, Sobel spacing and bloom taps all depend on actual pixels.
export const vertex = `
attribute vec2 position;
varying vec2 uv;
void main() {
  uv = position * 0.5 + 0.5;
  gl_Position = vec4(position, 0., 1.);
}`;

const effects: Record<Effect, string> = {
  chromatic: `
    vec2 delta = (uv - 0.5) * (amount.x / size);
    return vec3(sampleAt(uv + delta).r, base.g, sampleAt(uv - delta).b);`,
  glitch: `
    float band = floor(uv.y * 40.);
    float noise = fract(sin(band) * 43758.5453123);
    vec2 p = uv + vec2((2. * noise - 1.) * 0.1 * amount.x, 0.);
    vec2 split = vec2(0.01 * amount.x, 0.);
    return vec3(sampleAt(p + split).r, sampleAt(p).g, sampleAt(p - split).b);`,
  edges: `
    vec2 t = (1. / size) * amount.x;
    float bl = gray(uv - t);
    float b  = gray(uv - vec2(0., t.y));
    float br = gray(uv + vec2(t.x, -t.y));
    float l  = gray(uv - vec2(t.x, 0.));
    float r  = gray(uv + vec2(t.x, 0.));
    float tl = gray(uv + vec2(-t.x, t.y));
    float a  = gray(uv + vec2(0., t.y));
    float tr = gray(uv + t);
    float dx = -bl - 2.*l - tl + br + 2.*r + tr;
    float dy = -bl - 2.*b - br + tl + 2.*a + tr;
    return vec3(min(length(vec2(dx, dy)), 1.));`,
  crt: `
    float line = 0.5 * sin(uv.y * size.y * 3.14159) + 0.5;
    vec3 c = base * mix(1., line, 0.3 * amount.x);
    // Negate the radius to keep the descending vignette with ordered smoothstep edges.
    float falloff = smoothstep(-0.8, -0.4, -length(uv - 0.5));
    c *= mix(1., falloff, 0.5 * amount.x);
    float col = mod(floor(uv.x * size.x), 3.);
    return c * vec3(col == 0. ? 1.06 : 0.98, col == 1. ? 1.06 : 0.98, col == 2. ? 1.06 : 0.98);`,
  ripple: `
    vec2 radial = uv - 0.5;
    float wave = sin(length(radial) * amount.x * tau) * amount.y;
    return sampleAt(uv + normalize(radial + vec2(0.00001)) * wave);`,
  kaleidoscope: `
    vec2 p = uv - 0.5;
    float sector = tau / amount.x;
    // Odd widths can put a fragment exactly on the vertical axis.
    float polar = p.x == 0. ? sign(p.y) * (tau * 0.25) : atan(p.y, p.x);
    float angle = abs(mod(polar, sector) - sector * 0.5);
    vec2 ray = vec2(cos(angle), sin(angle));
    return sampleAt(clamp(0.5 + length(p) * ray, 0., 1.));`,
  bloom: `
    vec3 light = vec3(0.);
    for (int x = -2; x <= 2; ++x) {
      for (int y = -2; y <= 2; ++y) {
        vec3 c = sampleAt(uv + vec2(float(x), float(y)) * (1. / size) * 2.);
        light += c * step(amount.x, dot(c, luma));
      }
    }
    return base + (light / 25.) * amount.y;`,
  pixelate: `
    vec2 cell = amount.x / size;
    return sampleAt((floor(uv / cell) + 0.5) * cell);`,
};

export function fragment(effect: Effect) {
  return `
precision highp float;
varying vec2 uv;
uniform sampler2D source;
uniform vec2 size, amount;
uniform float intensity;
const float tau = 6.2831853;
const vec3 luma = vec3(0.299, 0.587, 0.114);
vec3 sampleAt(vec2 p) { return texture2D(source, p).rgb; }
float gray(vec2 p) { return dot(sampleAt(p), luma); }
vec3 shade(vec3 base) {
  ${effects[effect]}
}
void main() {
  vec4 original = texture2D(source, uv);
  gl_FragColor = vec4(mix(original.rgb, shade(original.rgb), intensity), original.a);
}`;
}
