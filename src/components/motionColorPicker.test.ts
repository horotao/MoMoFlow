import assert from 'node:assert/strict';
import test from 'node:test';
import { formatHex, hslToHsv, hsvaToRgba, hsvToHsl, normalizeOpaqueHex, parseHex, rgbaToHsva } from '../lib/color.ts';

test('parseHex and formatHex handle 3, 4, 6 and 8 digit hex values', () => {
  assert.deepEqual(parseHex('#f0a'), { r: 255, g: 0, b: 170, a: 1 });
  assert.deepEqual(parseHex('3478f6'), { r: 52, g: 120, b: 246, a: 1 });
  const withAlpha = parseHex('#3478f680');
  assert.ok(withAlpha);
  assert.equal(withAlpha.r, 52);
  assert.equal(withAlpha.g, 120);
  assert.equal(withAlpha.b, 246);
  assert.equal(formatHex(withAlpha), '#3478f680');
  assert.equal(formatHex({ r: 52, g: 120, b: 246, a: 1 }), '#3478f6');
  assert.equal(parseHex('zzzzzz'), null);
});

test('normalizeOpaqueHex outputs uppercase 6-digit hex and strips alpha', () => {
  assert.equal(normalizeOpaqueHex('#f0a'), '#FF00AA');
  assert.equal(normalizeOpaqueHex(' 3478f680 '), '#3478F6');
  assert.equal(normalizeOpaqueHex('#ef4444'), '#EF4444');
  assert.equal(normalizeOpaqueHex('#f0a8'), '#FF00AA');
  assert.equal(normalizeOpaqueHex('not-a-color'), null);
});

test('hsvaToRgba and rgbaToHsva round-trip colors and preserve hue on black', () => {
  const original = { r: 239, g: 68, b: 68, a: 1 };
  const hsva = rgbaToHsva(original);
  const back = hsvaToRgba(hsva);
  assert.deepEqual(back, original);

  const black = rgbaToHsva({ r: 0, g: 0, b: 0, a: 1 }, { h: 215, s: 80, v: 90, a: 1 });
  assert.equal(black.h, 215);
  assert.equal(black.v, 0);
});

test('hsvToHsl and hslToHsv round-trip saturation and lightness', () => {
  const hsv = { h: 218, s: 79, v: 96, a: 1 };
  const hsl = hsvToHsl(hsv);
  const back = hslToHsv(hsl.h, hsl.s, hsl.l, hsv, 1);
  assert.ok(Math.abs(back.h - hsv.h) < 0.01);
  assert.ok(Math.abs(back.s - hsv.s) < 0.01);
  assert.ok(Math.abs(back.v - hsv.v) < 0.01);
});
