import assert from 'node:assert/strict';
import test, { type TestContext } from 'node:test';
import { createLivePreview } from './livePreview.ts';
import { surface } from '../shared/surface.ts';
import { defaults, type Settings } from './settings.ts';

function setup(t: TestContext) {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const workers: WorkerStub[] = [];
  class WorkerStub {
    requests: { settings: Settings; image?: ImageData; scale: number }[] = [];
    terminated = false;
    onmessage?: (event: { data: object }) => void;
    constructor() {
      workers.push(this);
    }
    postMessage(request: WorkerStub['requests'][number]) {
      this.requests.push(request);
    }
    finish() {
      this.onmessage?.({ data: {} });
    }
    terminate() {
      this.terminated = true;
    }
  }
  const document = {
    createElement: () => ({
      getContext() {
        return {
          canvas: this,
          drawImage() {},
          putImageData() {},
          getImageData: () => ({ data: new Uint8ClampedArray(4) }),
        };
      },
    }),
  };
  for (const [name, value] of Object.entries({ window: globalThis, Worker: WorkerStub, document })) {
    const previous = Object.getOwnPropertyDescriptor(globalThis, name);
    Object.defineProperty(globalThis, name, { value, configurable: true });
    t.after(() => {
      if (previous) Object.defineProperty(globalThis, name, previous);
      else Reflect.deleteProperty(globalThis, name);
    });
  }
  const frames: number[] = [];
  const source = { ctx: surface(1024, 512), scale: 0.5, originalWidth: 2048 };
  const preview = createLivePreview(
    source,
    (canvas) => frames.push(canvas.width),
    () => assert.fail('preview failed')
  );
  return { ...preview, frames, workers };
}

test('continuous input shows completed frames, skips superseded requests and transfers the source once', (t) => {
  const { update, frames, workers } = setup(t);
  for (const radius of [4, 12, 20]) update({ ...defaults, radius });
  const [worker] = workers;
  assert.equal(workers.length, 1);
  assert.equal(worker.requests.length, 1);
  worker.finish();
  assert.deepEqual(frames, [1024]);
  assert.deepEqual(
    worker.requests.map((r) => r.settings.radius),
    [4, 20]
  );
  assert.ok(worker.requests[0].image);
  assert.equal(worker.requests[1].image, undefined);
  worker.finish();
  update({ ...defaults, radius: 35 });
  assert.equal(worker.requests[2].settings.radius, 35);
  worker.finish();
  t.mock.timers.tick(1600);
  assert.ok(worker.terminated);
});

test('switching filters, clearing the radius and unmounting reject late frames', (t) => {
  const { update, dispose, frames, workers } = setup(t);
  update(defaults);
  update({ ...defaults, blurType: 'box' });
  workers[0].finish();
  update({ ...defaults, radius: 0 });
  workers[1].finish();
  update(defaults);
  dispose();
  workers[2].finish();
  assert.deepEqual(frames, [1024]);
  assert.ok(workers.every((w) => w.terminated));
});

test('a newer slider value cancels refinement and only the latest full preview replaces the scaled frame', async (t) => {
  const { update, frames, workers } = setup(t);
  update({ ...defaults, blurType: 'bokeh' });
  const [live] = workers;
  assert.equal(live.requests[0].scale, 0.125);
  live.finish();
  t.mock.timers.tick(100);
  update({ ...defaults, blurType: 'bokeh', radius: 72 });
  live.finish();
  await new Promise(resolve => setImmediate(resolve));
  assert.ok(workers[1].terminated);
  workers[1].finish();
  t.mock.timers.tick(100);
  assert.equal(workers[2].requests[0].settings.radius, 72);
  assert.equal(workers[2].requests[0].scale, 0.5);
  workers[2].finish();
  await new Promise((resolve) => setImmediate(resolve));
  live.finish();
  assert.deepEqual(frames, [256, 256, 1024]);
});
