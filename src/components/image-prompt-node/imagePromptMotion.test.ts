import test from 'node:test';
import assert from 'node:assert/strict';
import { enteringOpacity, exitingLine, motionEdges, promptBands, wheelRemainder } from './imagePromptMotion.ts';

const line = 24;
const bandsAt = (top: number) => promptBands(top, 312, 688, 600, line);

test('prompts and formatted results use 50% entry fade independently of paragraph dimming', () => {
  for (const h of [24, 32, 40]) {
    const result = motionEdges(48, 312, 688, 600, h);
    const prompt = promptBands(48, 312, 688, 600, h);
    const y = result.edge - h / 2;
    for (const bands of [prompt, result]) {
      assert.equal(enteringOpacity(bands, y, 0, h), .5);
      assert.ok(Math.abs(enteringOpacity(bands, y, y, h) - .33) < 1e-8);
      assert.deepEqual(exitingLine(bands, 0), { scale: .95, blur: 1.55, opacity: 0 });
    }
  }
});

test('the short prompt above a text result separates both edges and clears its last line smoothly', () => {
  const short = (top: number) => promptBands(top, 144, 480, 480, line);
  for (let top = 0; top <= 336; top++) {
    const { first, topEnd, bottomStart, bottomEnd } = short(top);
    assert.ok(first <= topEnd && topEnd <= bottomStart && bottomStart <= bottomEnd);
  }
  assert.equal(short(324).bottomStrength, .5);
  assert.equal(short(336).bottomStrength, 0);
  assert.equal(short(336).bottomStart, 480);
});

test('the first line regains full opacity before the top overlay disappears', () => {
  const top = bandsAt(0);
  assert.equal(top.topEnd, 0);
  assert.deepEqual(exitingLine(top, 12), { scale: 1, blur: 0, opacity: 1 });
  const lastPixel = exitingLine(bandsAt(1), 11);
  assert.ok(lastPixel.opacity > .999 && lastPixel.scale > .999 && lastPixel.blur < .04);
  const scrolled = bandsAt(36);
  assert.deepEqual(exitingLine(scrolled, 0), { scale: .95, blur: 1.55, opacity: 0 });
  assert.deepEqual(exitingLine(scrolled, 74), { scale: 1, blur: 0, opacity: 1 });
});

test('a scrolled 16:9 image preview includes the partially visible first line and clears the last', () => {
  const bands = promptBands(184, 312, 496, 408, line);
  assert.equal(bands.first, 168);
  assert.equal(bands.topEnd, 264);
  assert.equal(bands.bottomStart, 408);
});

test('incoming lines brighten smoothly as their paragraph enters', () => {
  const start = bandsAt(0);
  assert.equal(start.bottomStart, 168);
  assert.equal(start.bottomEnd, 312);
  let previous = enteringOpacity(start, 288, 240, line);
  assert.ok(previous < enteringOpacity(start, 288, 0, line));
  for (let top = 1; top <= 124; top++) {
    const next = enteringOpacity(bandsAt(top), 288, 240, line);
    assert.ok(next >= previous);
    previous = next;
  }
  assert.equal(previous, 1);
});

test('the last line stays clear with the image actions both visible and hidden', () => {
  for (const bands of [bandsAt(376), promptBands(376, 352, 728, 600, line)]) {
    assert.equal(bands.bottomStart, 600);
    assert.equal(bands.bottomEnd, 600);
    assert.equal(enteringOpacity(bands, 576, 528, line), 1);
  }
  const shortViewport = promptBands(30, 144, 608, 600, line);
  assert.ok(shortViewport.topEnd <= shortViewport.bottomStart);
});

test('each wheel notch eases to its target in 400ms without overshooting', () => {
  assert.equal(wheelRemainder(-1), 1);
  assert.equal(wheelRemainder(0), 1);
  assert.equal(wheelRemainder(200), .3125);
  assert.equal(wheelRemainder(400), 0);
  assert.equal(wheelRemainder(401), 0);
});
