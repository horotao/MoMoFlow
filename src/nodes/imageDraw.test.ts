import assert from 'node:assert/strict';
import test from 'node:test';
import { brushPathData, clampDrawPoint, drawShapesOnContext, normalizeDrawRect, type DrawShape } from './imageDraw.ts';

test('clampDrawPoint keeps coordinates inside view bounds', () => {
  assert.deepEqual(clampDrawPoint({ x: -12, y: 405.126 }, { width: 384, height: 384 }), { x: 0, y: 384 });
  assert.deepEqual(clampDrawPoint({ x: 100.234, y: 50.678 }, { width: 384, height: 384 }), { x: 100.23, y: 50.68 });
});

test('normalizeDrawRect handles reverse drags and clamps to image bounds', () => {
  assert.deepEqual(
    normalizeDrawRect({ x: 200, y: 180 }, { x: 40, y: 20 }, { width: 384, height: 384 }),
    { x: 40, y: 20, width: 160, height: 160 },
  );
  assert.deepEqual(
    normalizeDrawRect({ x: 350, y: 350 }, { x: 420, y: -10 }, { width: 384, height: 384 }),
    { x: 350, y: 0, width: 34, height: 350 },
  );
});

test('brushPathData formats single dots and polylines', () => {
  assert.equal(brushPathData([]), '');
  assert.equal(brushPathData([{ x: 10, y: 20 }]), 'M10 20h.01');
  assert.equal(brushPathData([{ x: 10, y: 20 }, { x: 15.5, y: 30 }]), 'M10 20L15.5 30');
});

test('drawShapesOnContext scales brush strokes and rectangles to target dimensions', () => {
  const calls: string[] = [];
  const mock = {
    strokeStyle: '',
    lineWidth: 0,
    lineCap: 'butt',
    lineJoin: 'miter',
    save() { calls.push('save'); },
    restore() { calls.push('restore'); },
    beginPath() { calls.push('beginPath'); },
    moveTo(x: number, y: number) { calls.push(`moveTo:${x},${y}`); },
    lineTo(x: number, y: number) { calls.push(`lineTo:${x},${y}`); },
    stroke() { calls.push(`stroke:${mock.strokeStyle}:${mock.lineWidth}`); },
    strokeRect(x: number, y: number, w: number, h: number) {
      calls.push(`strokeRect:${x},${y},${w},${h}:${mock.strokeStyle}:${mock.lineWidth}`);
    },
  };
  const context = mock as unknown as CanvasRenderingContext2D;

  const shapes: DrawShape[] = [
    { kind: 'brush', color: '#ef4444', strokeWidth: 4, points: [{ x: 10, y: 20 }, { x: 30, y: 40 }] },
    { kind: 'rect', color: '#3b82f6', strokeWidth: 4, x: 50, y: 60, width: 100, height: 80 },
  ];

  drawShapesOnContext(context, shapes, { width: 200, height: 200 }, { width: 400, height: 400 });

  assert.deepEqual(calls, [
    'save',
    'beginPath',
    'moveTo:20,40',
    'lineTo:60,80',
    'stroke:#ef4444:8',
    'restore',
    'save',
    'strokeRect:100,120,200,160:#3b82f6:8',
    'restore',
  ]);
});
