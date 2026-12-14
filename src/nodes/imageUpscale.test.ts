import assert from 'node:assert/strict';
import test, { type TestContext } from 'node:test';
import { assetResources } from './assetResources.ts';
import { upscaleProblem } from './imageUpscale.ts';
import { nanoBanana3ExtCredits } from './nanoBanana.ts';
import { requestImageUpscale } from './nanoBananaClient.ts';

test('EXT upscale enforces strict 8K area, upload limits and geometry without changing the source', () => {
  const small = { width: 2048, height: 1024 };
  assert.match(upscaleProblem(small, '8K')!, /2,097,152/);
  assert.equal(upscaleProblem({ ...small, width: 2049 }, '8K'), undefined);
  assert.equal(upscaleProblem({ width: 4096, height: 512 }, '4K'), undefined);
  assert.match(upscaleProblem({ width: 4096, height: 511 }, '4K')!, /1:8/);
  assert.match(upscaleProblem({ width: 15, height: 30 }, '2K')!, /16/);
  assert.match(upscaleProblem({ width: 16385, height: 2049 }, '8K')!, /16384/);
  assert.match(upscaleProblem({ width: 8000, height: 5001 }, '8K')!, /4000/);
  assert.match(upscaleProblem({ ...small, mimeType: 'image/svg+xml' }, '2K')!, /PNG/);
  assert.match(upscaleProblem({ ...small, size: 30 * 1024 ** 2 + 1 }, '2K')!, /30 MiB/);
  assert.equal(upscaleProblem({ ...small, size: 30 * 1024 ** 2 }, '2K'), undefined);
  assert.match(upscaleProblem({ width: 2048, height: 2048 }, '2K')!, /已达到/);
  assert.match(upscaleProblem({ width: 4096, height: 4096 }, '4K')!, /已达到/);
  assert.deepEqual(['2K', '4K', '8K'].map(key => nanoBanana3ExtCredits[key]), [.14, .18, .2]);
});

function mockGlobal(context: TestContext, name: string, value: unknown) {
  const original = Object.getOwnPropertyDescriptor(globalThis, name);
  Object.defineProperty(globalThis, name, { configurable: true, value });
  context.after(() => {
    if (original) Object.defineProperty(globalThis, name, original);
    else Reflect.deleteProperty(globalThis, name);
  });
}

test('client checks decoded dimensions before uploading or submitting a billable upscale', async context => {
  const close = context.mock.fn();
  mockGlobal(context, 'createImageBitmap', async () => ({ width: 2048, height: 1024, close }));
  const fetch = context.mock.method(globalThis, 'fetch', async (url: string) => {
    assert.equal(url, 'blob:source');
    return new Response(new Blob(['source'], { type: 'image/png' }));
  });
  await assert.rejects(requestImageUpscale('blob:source', '8K', new AbortController().signal), /2,097,152/);
  await assert.rejects(requestImageUpscale('blob:source', '4K', AbortSignal.abort()), { name: 'AbortError' });
  assert.equal(fetch.mock.callCount(), 1);
  assert.equal(close.mock.callCount(), 1);
});

test('upscale sends one image without a prompt and preserves actual output dimensions and charges', async context => {
  context.mock.timers.enable({ apis: ['setTimeout'] });
  mockGlobal(context, 'FileReader', class {
    result = 'data:image/png;base64,YQ==';
    onload?: () => void;
    readAsDataURL() { this.onload?.(); }
  });
  mockGlobal(context, 'createImageBitmap', async (blob: Blob) => {
    const side = blob.size === 1 ? 512 : 2048;
    return { width: side, height: side, close() {} };
  });
  context.mock.method(assetResources, 'create', () => 'blob:result');
  const requests: string[] = [];
  context.mock.method(globalThis, 'fetch', async (url: string, init: RequestInit) => {
    requests.push(url);
    if (url === 'blob:source') return new Response('a', { headers: { 'Content-Type': 'image/png' } });
    if (url === '/api/nano-banana') {
      assert.deepEqual(JSON.parse(String(init.body)), {
        model: 'nano-banana-3-ext', generationType: 'upscale', imageSize: '4K', outputFormat: 'png',
        images: ['data:image/png;base64,YQ=='],
      });
      return Response.json({ taskId: 'upscale' });
    }
    if (url === '/api/apimart/task') {
      assert.deepEqual(JSON.parse(String(init.body)), { taskId: 'upscale', outputFormat: 'png' });
      return Response.json({ status: 'completed', imageUrl: 'https://cdn.example/photo', taskCredits: .171 });
    }
    assert.equal(init.credentials, 'omit');
    return new Response(new Blob(['upscaled'], { type: 'image/png' }));
  });
  const pending = requestImageUpscale('blob:source', '4K', new AbortController().signal);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(requests[1], '/api/nano-banana');
  context.mock.timers.tick(4000);
  const result = await pending;
  assert.deepEqual(requests, ['blob:source', '/api/nano-banana', '/api/apimart/task', 'https://cdn.example/photo']);
  assert.deepEqual([result.width, result.height, result.taskCredits, result.url], [2048, 2048, .171, 'blob:result']);
});
