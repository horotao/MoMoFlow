import test from 'node:test';
import assert from 'node:assert/strict';
import { enteringLine, exitingLine, promptBands, wheelRemainder } from './imagePromptMotion.ts';

const line = 24;
const bandsAt = (top: number) => promptBands(top, 312, 688, 600, line);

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

test('focusing a scrolled 16:9 image keeps the clipped first line hidden while the caret is restored', () => {
  const atBottom = (top?: number) => promptBands(184, 312, 496, 408, line,
    top === undefined ? undefined : { top, bottom: top + 18 });
  const resting = atBottom();
  assert.equal(resting.topEnd, 264);
  assert.deepEqual(atBottom(3), resting); // Browser focus temporarily puts the caret at the start.
  assert.deepEqual(atBottom(387), resting); // The editor restores the last line.
  assert.equal(atBottom(219).topEnd, 216); // Editing a visible line leaves the rows above it intact.
});

test('the native selection only displaces motion where it intersects a visible edge', () => {
  const select = (top: number, bottom: number) => promptBands(48, 312, 688, 600, line, { top, bottom });
  const resting = bandsAt(48);
  assert.deepEqual(select(363, 381), resting);
  assert.deepEqual(select(147, 213), resting);
  assert.deepEqual(select(75, 117), { ...resting, topEnd: 72 });
  assert.deepEqual(select(267, 309), { ...resting, bottomStart: 312 });
  assert.deepEqual(select(3, 597), { ...resting, topEnd: resting.first, bottomStart: resting.bottomEnd });
});

test('incoming lines brighten and return to normal width as their paragraph enters', () => {
  const start = bandsAt(0);
  assert.equal(start.bottomStart, 168);
  assert.equal(start.bottomEnd, 312);
  let previous = enteringLine(start, 288, 240, line);
  assert.ok(previous.opacity < enteringLine(start, 288, 0, line).opacity);
  assert.ok(previous.scale > 1 && previous.scale <= 1.02);
  for (let top = 1; top <= 124; top++) {
    const next = enteringLine(bandsAt(top), 288, 240, line);
    assert.ok(next.opacity >= previous.opacity);
    assert.ok(next.scale <= previous.scale);
    previous = next;
  }
  assert.deepEqual(previous, { scale: 1, opacity: 1 });
});

test('the last line stays clear with the image actions both visible and hidden', () => {
  for (const bands of [bandsAt(376), promptBands(376, 352, 728, 600, line)]) {
    assert.equal(bands.bottomStart, 600);
    assert.equal(bands.bottomEnd, 600);
    assert.deepEqual(enteringLine(bands, 576, 528, line), { scale: 1, opacity: 1 });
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
