import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { Readable } from 'node:stream';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { createApimartMiddleware } from './apimart.ts';
import { buildNanoBananaRequest } from './nanoBanana.ts';
import { defaultNanoBananaSettings, nanoBananaAspectRatios } from '../src/nodes/nanoBanana.ts';

const input = { ...defaultNanoBananaSettings, prompt: ' Test ', images: [] };
const png = 'data:image/png;base64,aGVsbG8=';

test('Nano Banana uses the pinned model and documented ratios and tiers, without an upstream output_format', () => {
  for (const aspectRatio of nanoBananaAspectRatios) {
    assert.deepEqual(buildNanoBananaRequest({ ...input, aspectRatio, imageSize: '4K', outputFormat: 'jpeg' }), {
      images: [], body: { model: 'gemini-nano-banana-2.1', prompt: 'Test', size: aspectRatio, resolution: '4K', n: 1 },
    });
  }
  for (const change of [{ prompt: '' }, { imageSize: '0.5K' }, { images: Array(15).fill(png) }, { images: ['data:image/gif;base64,aGVsbG8='] }, { images: ['https://127.0.0.1/image.png'] }]) {
    assert.throws(() => buildNanoBananaRequest({ ...input, ...change }));
  }
  assert.throws(() => buildNanoBananaRequest({ ...input, model: 'unrelated-model' }), /不支持的 Nano Banana 模型/);
  const pro = { ...input, model: 'gemini-3-pro-image-preview' };
  for (const aspectRatio of ['1:4', '4:1', '1:8', '8:1']) {
    assert.throws(() => buildNanoBananaRequest({ ...pro, aspectRatio }), /不支持的 Nano Banana 图片参数/);
  }
  assert.deepEqual(buildNanoBananaRequest({ ...pro, aspectRatio: '21:9', imageSize: '2K' }), {
    images: [], body: { model: 'gemini-3-pro-image-preview', prompt: 'Test', size: '21:9', resolution: '2K', n: 1 },
  });
});

async function invoke(fetchProvider: typeof fetch, path: string, body: unknown) {
  const req = Object.assign(Readable.from([Buffer.from(JSON.stringify(body))]), {
    url: path, method: 'POST', socket: {}, headers: { host: 'localhost:5173', origin: 'http://localhost:5173', 'content-type': 'application/json' },
  });
  let status = 0, result: unknown;
  const res = Object.assign(new EventEmitter(), {
    destroyed: false, writableEnded: false,
    writeHead(code: number) { status = code; },
    end(text: string) { result = JSON.parse(text); this.writableEnded = true; },
  });
  await createApimartMiddleware('test-key', fetchProvider)(req as unknown as IncomingMessage, res as unknown as ServerResponse, () => assert.fail('Route not handled'));
  return { status, result };
}

test('local Nano Banana Pro uploads attachments in order, submits once, and polls the same task for its CDN URL', async () => {
  const calls: string[] = [];
  let polls = 0;
  const upstream: typeof fetch = async (url, init) => {
    const { pathname, search } = new URL(String(url));
    calls.push(`${pathname}${search}`);
    assert.equal(new Headers(init?.headers).get('Authorization'), 'Bearer test-key');
    if (pathname === '/v1/uploads/images') {
      assert.equal(init?.method, 'POST');
      assert.ok(init?.body instanceof FormData);
      const file = init.body.get('file');
      assert.ok(file instanceof File);
      assert.equal(file.name, `reference-${calls.length}.png`);
      assert.equal(await file.text(), 'hello');
      return Response.json({ url: `https://cdn.example/ref-${calls.length}.png` });
    }
    if (pathname === '/v1/images/generations') {
      assert.equal(init?.method, 'POST');
      assert.deepEqual(JSON.parse(String(init.body)), {
        model: 'gemini-3-pro-image-preview', prompt: 'Test', size: 'auto', resolution: '1K', n: 1,
        image_urls: ['https://cdn.example/ref-1.png', 'https://cdn.example/ref-2.png'],
      });
      return Response.json({ code: 200, data: [{ status: 'submitted', task_id: 'task_banana' }] });
    }
    assert.equal(pathname, '/v1/tasks/task_banana');
    assert.equal(init?.method, 'GET');
    if (++polls === 1) return Response.json({ code: 200, data: { status: 'processing' } });
    return Response.json({ code: 200, data: { status: 'completed', result: { images: [{ url: ['https://cdn.example/output.jpg'], expires_at: 123 }] } } });
  };
  assert.deepEqual(await invoke(upstream, '/api/nano-banana', { ...input, model: 'gemini-3-pro-image-preview', images: [png, png] }), { status: 200, result: { taskId: 'task_banana' } });
  const poll = { taskId: 'task_banana', outputFormat: 'png' };
  assert.deepEqual(await invoke(upstream, '/api/apimart/task', poll), {
    status: 200, result: { status: 'processing', taskId: 'task_banana' },
  });
  assert.deepEqual(await invoke(upstream, '/api/apimart/task', poll), {
    status: 200, result: { status: 'completed', taskId: 'task_banana', imageUrl: 'https://cdn.example/output.jpg', format: 'png', expiresAt: 123 },
  });
  assert.deepEqual(calls, [
    '/v1/uploads/images?retention_days=3', '/v1/uploads/images?retention_days=3', '/v1/images/generations',
    '/v1/tasks/task_banana?language=zh', '/v1/tasks/task_banana?language=zh',
  ]);
});

test('failed reference upload stops generation before submission', async () => {
  let calls = 0;
  const result = await invoke(async url => {
    calls++;
    assert.match(String(url), /\/uploads\/images\?/);
    return Response.json({ error: { message: 'bad file' } }, { status: 400 });
  }, '/api/nano-banana', { ...input, images: [png] });
  assert.equal(result.status, 502);
  assert.equal(calls, 1);
});

test('EXT enforces its reference limit and keeps transparent output in PNG', () => {
  const ext = { ...input, model: 'nano-banana-3-ext', background: 'transparent', images: [png] };
  assert.equal(buildNanoBananaRequest(ext).body.output_format, 'png');
  assert.equal(buildNanoBananaRequest({ ...ext, background: 'opaque' }).body.output_format, 'jpeg');
  const images = ['data:image/png;base64,' + Buffer.alloc(10 * 1024 * 1024 + 1).toString('base64')];
  assert.throws(() => buildNanoBananaRequest({ ...ext, images }), /10 MiB/);
  assert.equal(buildNanoBananaRequest({ ...ext, images, model: 'gemini-nano-banana-3' }).images.length, 1);
});

test('EXT single-image upscale submits only the upscale fields and reads settled credits', async () => {
  const calls: string[] = [];
  const request = { model: 'nano-banana-3-ext', generationType: 'upscale', imageSize: '8K', outputFormat: 'png', images: [png] };
  const upstream: typeof fetch = async (url, init) => {
    const { pathname } = new URL(String(url));
    calls.push(pathname);
    if (pathname === '/v1/uploads/images') return Response.json({ url: 'https://cdn.example/photo.png' });
    if (pathname === '/v1/images/generations') {
      assert.deepEqual(JSON.parse(String(init?.body)), {
        model: 'nano-banana-3-ext', generation_type: 'upscale', image_urls: ['https://cdn.example/photo.png'],
        resolution: '8K', output_format: 'png',
      });
      return Response.json({ code: 200, data: [{ task_id: 'task_upscale' }] });
    }
    return Response.json({ data: { status: 'completed', billing_status: 'settled', credits_cost: .19,
      result: { images: [{ url: ['https://cdn.example/large.png'] }] } } });
  };
  for (const patch of [{ model: 'gemini-nano-banana-3' }, { images: [] }, { images: [png, png] },
    { imageSize: '1K' }, { outputFormat: 'jpeg' }, { prompt: 'draw instead' }, { generationType: 'unknown' }]) {
    assert.equal((await invoke(upstream, '/api/nano-banana', { ...request, ...patch })).status, 400);
  }
  assert.deepEqual(calls, []);
  assert.deepEqual(await invoke(upstream, '/api/nano-banana', request), { status: 200, result: { taskId: 'task_upscale' } });
  assert.deepEqual(await invoke(upstream, '/api/apimart/task', { taskId: 'task_upscale', outputFormat: 'png' }), {
    status: 200, result: { status: 'completed', taskId: 'task_upscale', format: 'png', imageUrl: 'https://cdn.example/large.png', taskCredits: .19 },
  });
  assert.deepEqual(calls, ['/v1/uploads/images', '/v1/images/generations', '/v1/tasks/task_upscale']);
});
