import assert from 'node:assert/strict';
import test from 'node:test';
import { readImage } from './imageGenerationClient.ts';
import { isLessonImage, photo } from './lessonImages.ts';

test('only bundled lesson paths join the supported image sources', async t => {
  const signal = new AbortController().signal;
  t.mock.method(globalThis, 'fetch', () => assert.fail('unexpected fetch'));
  for (const name of ['citrus', 'canoe', 'traveler', 'lighthouse', 'coastwalk', 'mokapot', 'alarmclock', 'blueclock', 'bridge', 'field', 'reference', 'target', 'result', 'person', 'landscape']) {
    assert.ok(isLessonImage(photo(name)));
  }
  for (const path of ['/api/settings', '//other.example/a.jpg', '/nodecademy/../secret.jpg',
    '/nodecademy/unknown.jpg', '/nodecademy/field.jpg#other', 'javascript:alert(1)']) {
    await assert.rejects(readImage(path, signal), /无效的输入图片地址/);
  }
});

test('local lesson images retain response, format and mask validation', async t => {
  const signal = new AbortController().signal;
  const responses = [new Response(null, { status: 404 }), new Response('fallback HTML'),
    new Response(new Blob(['image'], { type: 'image/jpeg' }))];
  t.mock.method(globalThis, 'fetch', () => responses.shift());
  await assert.rejects(readImage(photo('reference'), signal), /无法读取输入图片/);
  await assert.rejects(readImage(photo('target'), signal), /参考图片需为/);
  await assert.rejects(readImage(photo('bridge'), signal, true), /Mask/);
});
