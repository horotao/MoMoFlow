import assert from 'node:assert/strict';
import test, { type TestContext } from 'node:test';
import { assetResources } from './assetResources.ts';
import { requestMidjourney, requestMidjourneyVariation } from './midjourneyClient.ts';

const endpoint = '/api/apimart/midjourney';
const urls = [1, 2, 3, 4].map(i => `https://cdn.example/${i}.png`);
const selected = { sourceNodeId: 'node', sourceId: 'local-image', taskId: 'provider_grid', index: 3, strength: 'high' as const };
async function tick(context: TestContext, ms: number) {
  await new Promise(resolve => setImmediate(resolve));
  context.mock.timers.tick(ms);
}

function mockImages(context: TestContext) {
  context.mock.timers.enable({ apis: ['setTimeout'] });
  const original = Object.getOwnPropertyDescriptor(globalThis, 'createImageBitmap');
  Object.defineProperty(globalThis, 'createImageBitmap', { configurable: true, value: async () => ({ width: 1024, height: 1536, close() {} }) });
  context.after(() => {
    if (original) Object.defineProperty(globalThis, 'createImageBitmap', original);
    else Reflect.deleteProperty(globalThis, 'createImageBitmap');
  });
  context.mock.method(assetResources, 'create', () => 'blob:downloaded');
}

test('Imagine preserves each provider index, never offering variations for a 24-image draft', async context => {
  mockImages(context);
  let count = 4;
  context.mock.method(globalThis, 'fetch', async (url: string) => {
    if (url === endpoint) return Response.json({ taskId: 'original' });
    if (url === '/api/apimart/task') return Response.json({ status: 'completed', imageUrls: Array(count).fill(urls[0]) });
    return new Response('image', { headers: { 'Content-Type': 'image/png' } });
  });
  for (count of [4, 24]) {
    const pending = requestMidjourney({ prompt: 'cat', version: '8.2', images: [], size: '2:3', stylize: 100, weird: 0, chaos: 0 }, new AbortController().signal);
    await tick(context, 5000);
    const assets = await pending;
    assert.equal(assets.length, count);
    assert.deepEqual(assets.map(a => a.midjourney), count === 4
      ? urls.map((_, i) => ({ taskId: 'original', index: i + 1 })) : Array(count).fill(undefined));
  }
});

test('both strengths select the exact grid image once, wait for success, and download only the new grid', async context => {
  mockImages(context);
  const requests: object[] = [], downloads: string[] = [];
  let polls = 0;
  context.mock.method(globalThis, 'fetch', async (url: string, init: RequestInit) => {
    if (url === endpoint) {
      const body = JSON.parse(String(init.body));
      requests.push(body);
      return Response.json({ taskId: body.action === 'upscale' ? 'picked' : 'new_grid' });
    }
    if (url === '/api/apimart/task') {
      const body = JSON.parse(String(init.body));
      assert.equal(body.midjourney, true);
      if (body.taskId === 'picked') {
        if (++polls % 2 === 1) return Response.json({ status: 'processing' });
        return Response.json({ status: 'completed', imageUrls: ['https://cdn.example/picked.png'], taskCredits: .01 });
      }
      assert.equal(body.taskId, 'new_grid');
      return Response.json({ status: 'completed', imageUrls: urls, taskCredits: .2 });
    }
    downloads.push(url);
    return new Response('image', { headers: { 'Content-Type': 'image/png' } });
  });
  for (const strength of ['low', 'high'] as const) {
    requests.length = downloads.length = 0;
    const pending = requestMidjourneyVariation({ ...selected, strength, prompt: 'saved, never sent' }, new AbortController().signal);
    await tick(context, 3000);
    await tick(context, 3000);
    await tick(context, 5000);
    const assets = await pending;
    assert.deepEqual(requests, [
      { action: 'upscale', taskId: 'provider_grid', index: 3 },
      { action: strength + '-variation', taskId: 'picked', index: 1 },
    ]);
    assert.deepEqual(downloads, urls);
    assert.deepEqual(assets.map(asset => asset.midjourney), urls.map((_, i) => ({ taskId: 'new_grid', index: i + 1 })));
    assert.ok(assets.every(asset => asset.taskCredits === .2 + .01));
  }
});

test('cancelling selection or receiving an invalid selection never submits a variation', async context => {
  context.mock.timers.enable({ apis: ['setTimeout'] });
  const actions: string[] = [];
  context.mock.method(globalThis, 'fetch', async (url: string, init: RequestInit) => {
    if (url === endpoint) {
      actions.push(JSON.parse(String(init.body)).action);
      return Response.json({ taskId: 'picked' });
    }
    return Response.json({ status: 'completed', imageUrls: urls });
  });
  const controller = new AbortController();
  const cancelled = requestMidjourneyVariation(selected, controller.signal);
  await tick(context, 100);
  controller.abort();
  await assert.rejects(cancelled, { name: 'AbortError' });
  const failed = requestMidjourneyVariation(selected, new AbortController().signal);
  await tick(context, 3000);
  await assert.rejects(failed, /选图失败/);
  assert.deepEqual(actions, ['upscale', 'upscale']);
});
