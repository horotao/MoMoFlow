import test, { mock } from 'node:test';
import assert from 'node:assert/strict';
import { Readable } from 'node:stream';
import { EventEmitter } from 'node:events';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { once } from 'node:events';
import { buildSunburstPayload, buildSunburstRequest, createSunburstMiddleware, sunburstPlugin } from './sunburst.ts';
import { captureMiddleware } from './testMiddleware.ts';
import { defaultSunburstSettings, imageQualities } from '../src/nodes/sunburst.ts';
const png = 'data:image/png;base64,aGVsbG8=';
const sunburstModel = 'gpt-image-2.6-sunburst';
const input = { ...defaultSunburstSettings, provider: 'openai', prompt: 'A green circle', images: [] };

test('official image edit forwards ordered file IDs and the separate mask or markup without file bytes', async () => {
  for (const variant of ['Sunburst', 'Flare'] as const) for (const overlay of ['mask', 'markup']) {
    let submissions = 0;
    const result = await invoke({ body: { ...input, variant, images: ['file-first', 'file-second'], [overlay]: 'file-overlay' },
      provider: async (url, options) => {
        submissions++;
        assert.equal(url, 'https://api.openai.com/v1/images/edits');
        assert.equal(new Headers(options?.headers).get('Content-Type'), 'application/json');
        const body = JSON.parse(options!.body as string);
        assert.equal(body.model, `gpt-image-2.6-${variant.toLowerCase()}`);
        assert.deepEqual(body.images, [{ file_id: 'file-first' }, { file_id: 'file-second' }]);
        assert.deepEqual(body[overlay], { file_id: 'file-overlay' });
        assert.equal(body[overlay === 'mask' ? 'markup' : 'mask'], undefined);
        return Response.json({ data: [{ b64_json: 'aGVsbG8=' }] });
      } });
    assert.equal(submissions, 1);
    assert.equal(result.status, 200);
  }
  assert.throws(() => buildSunburstRequest({ ...input, images: ['file-first', png] }), /不能混用/);
  assert.throws(() => buildSunburstRequest({ ...input, images: ['file-first'], mask: png }), /不能混用/);
  assert.throws(() => buildSunburstRequest({ ...input, images: ['file-not/valid'] }), /PNG/);
});

test('image response streams more than 4.5 MB as unchanged binary with no Content-Length', async () => {
  const bytes = Buffer.alloc(5 * 1024 * 1024 + 123, 37);
  const middleware = createSunburstMiddleware('test-only', async () => Response.json({ data: [{ b64_json: bytes.toString('base64') }] }));
  const server = createServer((req, res) => { void middleware(req, res, () => { res.writeHead(404).end(); }); });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  try {
    const address = server.address();
    assert.ok(address && typeof address !== 'string');
    const response = await fetch(`http://127.0.0.1:${address.port}/api/sunburst`, {
      method: 'POST', headers: { Accept: 'image/*', 'Content-Type': 'application/json' }, body: JSON.stringify(input),
    });
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('content-type'), 'image/png');
    assert.equal(response.headers.get('content-length'), null);
    assert.equal(response.headers.get('transfer-encoding'), 'chunked');
    assert.equal(response.headers.get('x-momoflow-image-bytes'), String(bytes.length));
    assert.deepEqual(Buffer.from(await response.arrayBuffer()), bytes);
  } finally {
    server.closeAllConnections();
    await new Promise<void>(resolve => server.close(() => resolve()));
  }
});

test('all six official qualities reach generation and edit payloads without rewriting', () => {
  for (const quality of imageQualities) for (const images of [[], [png]]) {
    const request = buildSunburstRequest({ ...input, provider: 'openai', quality, images });
    const payload = buildSunburstPayload(request);
    const actual = payload.body instanceof FormData ? payload.body.get('quality') : JSON.parse(payload.body).quality;
    assert.equal(actual, quality);
  }
  assert.throws(() => buildSunburstRequest({ ...input, provider: 'openai', quality: 'ultra' }), /参数/);
});

test('OpenAI receives 2K and 4K sizes unchanged for generation and masked edits', async () => {
  for (const size of ['2048x2048', '3840x2160', '2160x3840', '2880x2880']) for (const images of [[], [png]]) {
    let calls = 0;
    const result = await invoke({ body: { ...input, provider: 'openai', size, images, ...(images.length ? { mask: png } : {}) }, provider: async (url, options) => {
      calls++;
      assert.equal(url, `https://api.openai.com/v1/images/${images.length ? 'edits' : 'generations'}`);
      const body = options!.body;
      if (body instanceof FormData) {
        assert.equal(body.get('size'), size);
        assert.equal(body.has('resolution'), false);
      } else {
        const payload = JSON.parse(body as string);
        assert.equal(payload.size, size);
        assert.equal('resolution' in payload, false);
      }
      return Response.json({ data: [{ b64_json: 'aGVsbG8=' }] });
    } });
    assert.equal(result.status, 200);
    assert.equal(calls, 1);
  }
});

test('generation and edit normalization use the exact model, endpoint and images/mask schema', () => {
  const generation = buildSunburstRequest(input);
  assert.equal(generation.endpoint, 'generations'); assert.equal(generation.body.model, sunburstModel);
  assert.equal(generation.body.n, 1); assert.equal('images' in generation.body, false);
  const edit = buildSunburstRequest({ ...input, images: [png, png], mask: png, quality: 'high', size: '1536x1024', outputFormat: 'webp' });
  assert.equal(edit.endpoint, 'edits'); assert.deepEqual(edit.body.images, [{ image_url: png }, { image_url: png }]);
  assert.deepEqual(edit.body.mask, { image_url: png }); assert.equal(edit.body.output_format, 'webp');
  assert.equal(edit.body.size, '1536x1024'); assert.equal(edit.body.quality, 'high');
});
test('OpenAI uploads the transparent PNG in the separate multipart markup field', async () => {
  const markup = 'data:image/png;base64,bWFya3Vw';
  const result = await invoke({ body: { ...input, images: [png, png], markup, variant: 'Flare' }, provider: async (url, options) => {
    assert.equal(url, 'https://api.openai.com/v1/images/edits');
    const form = options?.body;
    assert.ok(form instanceof FormData);
    assert.equal(form.get('model'), 'gpt-image-2.6-flare');
    assert.equal(form.getAll('image[]').length, 2);
    const overlay = form.get('markup');
    assert.ok(overlay instanceof File);
    assert.equal(overlay.type, 'image/png');
    assert.equal(overlay.name, 'markup.png');
    assert.equal(await overlay.text(), 'markup');
    assert.ok(!form.has('mask'));
    return Response.json({ data: [{ b64_json: 'aGVsbG8=' }] });
  } });
  assert.equal(result.status, 200);
  assert.throws(() => buildSunburstRequest({ ...input, markup }), /标注需要原图/);
  assert.throws(() => buildSunburstRequest({ ...input, images: [png], markup, mask: png }), /标注与 Mask 不能同时使用/);
  assert.throws(() => buildSunburstRequest({ ...input, images: [png], markup: 'data:image/jpeg;base64,bWFya3Vw' }), /标注图必须/);
});
test('invalid settings and source data never reach the provider', () => {
  for (const bad of [null, {}, { ...input, prompt: '' }, { ...input, prompt: 'a'.repeat(32001) }, { ...input, quality: 'ultra' },
    { ...input, background: 'transparent', outputFormat: 'jpeg' }, { ...input, size: 'unverified' },
    { ...input, images: ['http://localhost/private'] }, { ...input, images: Array(17).fill(png) },
    { ...input, mask: png }, { ...input, images: [png], mask: 'data:image/jpeg;base64,aGVsbG8=' }]) assert.throws(() => buildSunburstRequest(bad));
});
async function invoke({ hook = 'configureServer', headers = {}, body = input, openaiKey = 'test-openai-only', provider = async () => new Response(JSON.stringify({ data: [{ b64_json: 'aGVsbG8=' }] })), method = 'POST' }: {
  hook?: 'configureServer' | 'configurePreviewServer'; headers?: Record<string, string | undefined>; body?: unknown; openaiKey?: string; provider?: typeof fetch; method?: string;
} = {}) {
  const handler = captureMiddleware(sunburstPlugin(openaiKey, provider), hook);
  const req = Object.assign(Readable.from([Buffer.from(JSON.stringify(body))]), { url: '/api/sunburst', method, headers: { host: 'localhost:5173', 'content-type': 'application/json', ...headers }, socket: {} });
  let status = 0; let text = '';
  const res = Object.assign(new EventEmitter(), { destroyed: false, writableEnded: false, writeHead(code: number) { status = code; }, end(value: string) { text = value; this.writableEnded = true; } });
  const logs: Record<string, unknown>[] = [];
  const logger = mock.method(console, 'error', (prefix: string, entry: string) => {
    assert.equal(prefix, '[openai-sunburst]');
    logs.push(JSON.parse(entry));
  });
  try { await handler(req as unknown as IncomingMessage, res as unknown as ServerResponse, () => assert.fail('unexpected next')); }
  finally { logger.mock.restore(); }
  return { status, body: JSON.parse(text), logs };
}
for (const hook of ['configureServer', 'configurePreviewServer'] as const) {
  test(`${hook}: OpenAI generation and masked edits use only the official model, host and key`, async () => {
    for (const variant of ['Sunburst', 'Flare'] as const) for (const images of [[], [png, png]]) {
      let calls = 0;
      const result = await invoke({ hook, body: { ...input, provider: 'openai', variant, images, ...(images.length ? { mask: png } : {}) }, provider: async (url, options) => {
        calls++;
        assert.equal(url, `https://api.openai.com/v1/images/${images.length ? 'edits' : 'generations'}`);
        assert.equal(new Headers(options?.headers).get('Authorization'), 'Bearer test-openai-only');
        if (images.length) {
          assert.ok(options?.body instanceof FormData);
          assert.equal(options.body.get('model'), `gpt-image-2.6-${variant.toLowerCase()}`);
          assert.equal(options.body.get('moderation'), 'low');
          assert.equal(options.body.getAll('image[]').length, 2);
          assert.equal(await (options.body.get('mask') as File).text(), 'hello');
          assert.equal(options.body.has('provider'), false);
        } else {
          assert.equal(typeof options?.body, 'string');
          const body = JSON.parse(options!.body as string);
          assert.equal(body.model, `gpt-image-2.6-${variant.toLowerCase()}`);
          assert.equal(body.moderation, 'low');
          assert.equal('provider' in body, false);
        }
        return Response.json({ data: [{ b64_json: 'aGVsbG8=' }] });
      } });
      assert.equal(calls, 1);
      assert.equal(result.status, 200);
      assert.equal(result.body.format, 'png');
      assert.equal(JSON.stringify(result).includes('test-openai-only'), false);
    }
  });
}

test('selected provider requires its own key, rejects unknown providers and never falls back', async () => {
  const provider = async () => { assert.fail('must not submit'); };
  const missing = await invoke({ body: { ...input, provider: 'openai' }, openaiKey: '', provider });
  assert.equal(missing.status, 503);
  assert.match(missing.body.error, /OPENAI_API_KEY/);
  for (const invalid of ['zenmux', 'other', '', null, {}, 'https://evil.example']) {
    assert.equal((await invoke({ body: { ...input, provider: invalid }, provider })).status, 400);
  }
});

test('OpenAI failures preserve diagnostics, redact its key and do not retry or switch channels', async () => {
  let calls = 0;
  const result = await invoke({ body: { ...input, provider: 'openai' }, provider: async url => {
    calls++;
    assert.equal(url, 'https://api.openai.com/v1/images/generations');
    return Response.json({ error: { code: 'insufficient_quota', type: 'insufficient_quota', message: 'Quota exceeded for test-openai-only' } }, { status: 429, headers: { 'x-request-id': 'openai-request-123' } });
  } });
  assert.equal(calls, 1);
  assert.equal(result.status, 502);
  assert.match(result.body.error, /OpenAI 额度不足/);
  assert.match(result.body.error, /OpenAI HTTP：429/);
  assert.equal(result.body.diagnostic.requestId, 'openai-request-123');
  assert.equal(result.logs[0].provider, 'openai');
  assert.equal(JSON.stringify(result).includes('test-openai-only'), false);
});
for (const hook of ['configureServer', 'configurePreviewServer'] as const) {
  test(`${hook}: credentials stay on server; only intended generation/edit endpoint receives payload`, async () => {
    for (const images of [[], [png]]) {
      let calls = 0;
      const result = await invoke({ hook, body: { ...input, images }, provider: async (url, options) => {
        calls++; assert.equal(url, `https://api.openai.com/v1/images/${images.length ? 'edits' : 'generations'}`);
        assert.ok(options);
        assert.equal(new Headers(options.headers).get('Authorization'), 'Bearer test-openai-only');
        if (images.length) {
          assert.ok(options.body instanceof FormData);
          assert.equal(options.body.get('model'), sunburstModel);
          assert.equal(options.body.getAll('image[]').length, images.length);
          assert.equal(new Headers(options.headers).has('content-type'), false);
        } else {
          assert.equal(typeof options.body, 'string');
          if (typeof options.body !== 'string') assert.fail('Expected a JSON request body');
          assert.equal(JSON.parse(options.body).model, sunburstModel);
          assert.equal(new Headers(options.headers).get('content-type'), 'application/json');
        }
        return new Response(JSON.stringify({ data: [{ b64_json: 'aGVsbG8=' }], output_format: 'webp' }));
      } });
      assert.equal(calls, 1); assert.equal(result.status, 200); assert.equal(result.body.image, 'data:image/webp;base64,aGVsbG8=');
      assert.equal(JSON.stringify(result).includes('test-openai-only'), false);
    }
  });
  test(`${hook}: rejects cross-origin, rebinding, malformed hosts and missing keys before fetch`, async () => {
    const provider = async () => { assert.fail('must not submit'); };
    for (const headers of [{ origin: 'https://evil.example' }, { host: 'evil.example' }, { host: 'localhost.evil.example' }, { host: 'localhost:65536' }, { origin: 'null' }, { origin: 'http://localhost:5174' }]) assert.equal((await invoke({ hook, headers, provider })).status, 403);
    assert.equal((await invoke({ hook, openaiKey: '', provider })).status, 503);
    assert.equal((await invoke({ hook, method: 'GET', provider })).status, 405);
    assert.equal((await invoke({ hook, body: {}, provider })).status, 400);
  });
}
test('provider errors, malformed successes and transport errors do not retry or expose credentials', async () => {
  for (const response of [() => new Response('Bearer test-openai-only', { status: 401 }), () => new Response('{"data":[]}'), () => new Response('bad json')]) {
    let calls = 0;
    const result = await invoke({ provider: async () => { calls++; return response(); } });
    assert.equal(result.status, 502); assert.equal(calls, 1); assert.equal(JSON.stringify(result).includes('test-openai-only'), false);
  }
  let calls = 0;
  assert.equal((await invoke({ provider: async () => { calls++; throw new Error('secret upstream'); } })).status, 502);
  assert.equal(calls, 1);
});

test('multipart edits preserve ordered image bytes, MIME types, mask and all selected settings', async () => {
  const jpeg = 'data:image/jpeg;base64,d29ybGQ=';
  const payload = buildSunburstPayload(buildSunburstRequest({ ...input, images: [png, jpeg], mask: png, size: '864x1536', quality: 'high', outputFormat: 'webp' }));
  assert.ok(payload.body instanceof FormData);
  assert.equal(new Headers(payload.headers).has('content-type'), false);
  const uploads = payload.body.getAll('image[]') as File[];
  assert.deepEqual(uploads.map(file => [file.name, file.type]), [['image-1.png', 'image/png'], ['image-2.jpeg', 'image/jpeg']]);
  assert.deepEqual(await Promise.all(uploads.map(file => file.text())), ['hello', 'world']);
  const mask = payload.body.get('mask') as File;
  assert.equal(mask.type, 'image/png'); assert.equal(await mask.text(), 'hello');
  for (const [name, value] of Object.entries({ model: sunburstModel, prompt: input.prompt, n: '1', moderation: 'low', quality: 'high', background: 'auto', size: '864x1536', output_format: 'webp' })) assert.equal(payload.body.get(name), value);
  assert.equal(payload.body.has('images'), false);
  const wire = new Request('https://example.invalid/images/edits', { method: 'POST', body: payload.body });
  assert.match(wire.headers.get('content-type') ?? '', /^multipart\/form-data; boundary=/);
  assert.equal((await wire.formData()).getAll('image[]').length, 2);
  const withoutMask = buildSunburstPayload(buildSunburstRequest({ ...input, images: [jpeg] }));
  assert.ok(withoutMask.body instanceof FormData);
  assert.equal(withoutMask.body.has('mask'), false);
});

test('failed edits retain provider status, concrete error and header request ID without retrying', async () => {
  let calls = 0;
  const result = await invoke({ body: { ...input, images: [png, png] }, provider: async (url) => {
    calls++; assert.equal(url, 'https://api.openai.com/v1/images/edits');
    return Response.json({ error: { type: 'provider_api_error', code: 'invalid_size', message: 'Unsupported size for image editing' }, request_id: 'body-id' }, {
      status: 500, headers: { 'X-Request-ID': 'request-edit-123' },
    });
  } });
  assert.equal(calls, 1);
  assert.equal(result.status, 502);
  assert.deepEqual(result.body.diagnostic, { status: 500, requestId: 'request-edit-123', type: 'provider_api_error', code: 'invalid_size', message: 'Unsupported size for image editing' });
  for (const text of ['provider_api_error', 'invalid_size', 'Unsupported size for image editing', 'Request ID：request-edit-123', 'OpenAI HTTP：500']) assert.ok(result.body.error.includes(text));
});

test('diagnostics redact keys and image payloads and ignore unrelated response fields', async () => {
  const key = 'configured-private-token';
  const result = await invoke({ openaiKey: key, provider: async () => Response.json({
    error: { type: 'provider_error', code: 500, message: `Failed ${key} Bearer another-token sk-ai-secret ${png}` },
    images: [png], authorization: key, debug: 'private-debug-context',
  }, { status: 500 }) });
  const serialized = JSON.stringify(result.body);
  for (const secret of [key, 'another-token', 'sk-ai-secret', png, 'private-debug-context']) assert.equal(serialized.includes(secret), false);
  assert.equal(result.body.diagnostic.code, '500');
  assert.ok(result.body.error.includes('[redacted]'));
});

test('request ID survives plain text, HTML, oversized errors, invalid JSON and malformed success', async () => {
  for (const [body, status] of [['Upstream unavailable', 500], ['<html>private gateway page</html>', 502], ['x'.repeat(70 * 1024), 500], ['{bad json', 500], ['{bad json', 200], ['{"data":[]}', 200]] as const) {
    const result = await invoke({ provider: async () => new Response(body, { status, headers: { 'x-request-id': 'fallback-id' } }) });
    assert.equal(result.status, 502);
    assert.equal(result.body.diagnostic.requestId, 'fallback-id');
    assert.equal(result.body.diagnostic.status, status);
    assert.ok(result.body.error.includes('Request ID：fallback-id'));
    assert.ok(result.body.error.length < 3000);
    assert.equal(result.body.error.includes('private gateway page'), false);
    if (body === 'Upstream unavailable') assert.equal(result.body.diagnostic.message, body);
  }
  const result = await invoke({ provider: async () => Response.json({ requestId: 'body-fallback', error: { message: 'Image rejected' } }, { status: 400 }) });
  assert.equal(result.body.diagnostic.requestId, 'body-fallback');
});

test('new aspect ratios and custom sizes are forwarded unchanged for generation and editing', () => {
  for (const size of ['1536x864', '864x1536', '1536x1152', '3840x2160', '2160x3840']) {
    for (const images of [[], [png]]) assert.equal(buildSunburstRequest({ ...input, size, images }).body.size, size);
  }
  for (const size of ['1025x1024', '4096x2048', '512x512', '3072x3072', '2048x512']) assert.throws(() => buildSunburstRequest({ ...input, size }));
});

test('transport logs preserve nested network codes without logging private error context or retrying', async () => {
  const key = 'configured-private-token';
  const privateMessage = `Bearer ${key} ${png} ${input.prompt} https://private.example/?token=secret`;
  const cause = Object.assign(new Error(privateMessage), { code: 'ECONNRESET', headers: { authorization: key } });
  const error = new TypeError(privateMessage, { cause: new AggregateError([cause], privateMessage) });
  let calls = 0;
  const result = await invoke({ openaiKey: key, provider: async () => { calls++; throw error; } });
  assert.equal(calls, 1);
  assert.equal(result.status, 502);
  assert.equal(result.body.error, '无法取得 OpenAI 结果；请检查网络及用量后再手动重试。');
  assert.equal(result.body.diagnostic, undefined);
  assert.equal(result.logs.length, 1);
  const log = result.logs[0];
  assert.equal(log.stage, 'request-provider');
  assert.equal(log.endpoint, 'generations');
  assert.equal(log.aborted, false);
  assert.ok(Number(log.elapsedMs) >= 0);
  assert.ok(!Number.isNaN(Date.parse(String(log.timestamp))));
  assert.match(String(log.localRequestId), /^[0-9a-f-]{36}$/);
  assert.deepEqual(log.error, { name: 'TypeError', causes: [{ name: 'AggregateError', causes: [{ name: 'Error', code: 'ECONNRESET' }] }] });
  const serialized = JSON.stringify(log);
  for (const secret of [key, png, input.prompt, 'private.example', 'authorization', 'stack']) assert.equal(serialized.includes(secret), false);
});

test('failure logs distinguish HTTP, parsing and invalid image failures; success stays quiet', async () => {
  const http = await invoke({ body: { ...input, images: [png] }, provider: async () => Response.json({
    error: { type: 'provider_api_error', code: 'upstream_unavailable', message: input.prompt },
  }, { status: 503, headers: { 'x-request-id': 'request-123' } }) });
  assert.equal(http.logs.length, 1);
  assert.equal(http.logs[0].stage, 'read-provider-error');
  assert.equal(http.logs[0].endpoint, 'edits');
  assert.equal(http.logs[0].status, 503);
  assert.equal(http.logs[0].requestId, 'request-123');
  assert.equal(http.logs[0].code, 'upstream_unavailable');
  assert.equal(JSON.stringify(http.logs).includes(input.prompt), false);
  const parse = await invoke({ provider: async () => new Response(`invalid JSON ${input.prompt}`, { headers: { 'x-request-id': 'parse-123' } }) });
  assert.equal(parse.logs[0].stage, 'read-result');
  assert.equal(parse.logs[0].status, 200);
  assert.deepEqual(parse.logs[0].error, { name: 'SyntaxError' });
  assert.equal(JSON.stringify(parse.logs).includes(input.prompt), false);
  const invalid = await invoke({ provider: async () => Response.json({ data: [] }) });
  assert.equal(invalid.logs[0].stage, 'validate-result');
  assert.deepEqual((await invoke()).logs, []);
});

test('logs redact identifier credentials and bound circular error causes', async () => {
  const key = 'configured-private-token';
  const error = Object.assign(new Error('private'), { code: key, cause: undefined as unknown });
  error.cause = error;
  const transport = await invoke({ openaiKey: key, provider: async () => { throw error; } });
  assert.equal(transport.logs.length, 1);
  assert.equal(JSON.stringify(transport.logs).includes(key), false);
  assert.ok(JSON.stringify(transport.logs).length < 2000);
  const http = await invoke({ openaiKey: key, provider: async () => Response.json({ error: {
    type: key, code: 'https://private.example/?token=secret', message: key,
  } }, { status: 500, headers: { 'x-request-id': key } }) });
  assert.equal(http.logs.length, 1);
  for (const secret of [key, 'private.example', 'token=secret']) assert.equal(JSON.stringify(http.logs).includes(secret), false);
});

test('missing provider uses OpenAI and both 2.6 versions use exact OpenAI IDs', () => {
  for (const variant of ['Sunburst', 'Flare'] as const) for (const provider of [undefined, 'openai']) {
    for (const images of [[], [png]]) {
      const request = buildSunburstRequest({ ...input, provider, variant, images });
      assert.equal(request.provider, provider ?? 'openai');
      assert.equal(request.body.model, `gpt-image-2.6-${variant.toLowerCase()}`);
      const payload = buildSunburstPayload(request);
      const expected = { model: request.body.model, prompt: input.prompt, n: 1, moderation: 'low',
        quality: input.quality, background: input.background, size: input.size, output_format: input.outputFormat };
      if (payload.body instanceof FormData) {
        const settings = Object.fromEntries([...payload.body.entries()].filter(([name]) => name !== 'image[]'));
        assert.deepEqual(settings, { ...expected, n: '1' });
      } else assert.deepEqual(JSON.parse(payload.body), expected);
    }
  }
  assert.throws(() => buildSunburstRequest({ ...input, variant: 'gpt-image-2.5-sunburst' }), /模型版本/);
});

test('SVG requests use generations with n=1 and preserve actual vector XML bytes', async () => {
  const xml = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><path d="M0 0h100v100z"/><text y="50">矢量</text></svg>';
  for (const variant of ['Sunburst', 'Flare']) {
    const result = await invoke({ body: { ...input, provider: 'openai', variant, outputFormat: 'svg' }, provider: async (url, options) => {
      assert.equal(url, 'https://api.openai.com/v1/images/generations');
      const body = JSON.parse(options!.body as string);
      assert.equal(body.n, 1); assert.equal(body.output_format, 'svg');
      assert.equal(body.moderation, 'low');
      assert.deepEqual(body.svg, { model: 'gpt-6.2-sol' });
      assert.equal(body.model, `gpt-image-2.6-${variant.toLowerCase()}`);
      return Response.json({ data: [{ b64_json: Buffer.from(xml).toString('base64') }], output_format: 'svg' });
    } });
    assert.equal(result.status, 200);
    assert.equal(result.body.format, 'svg');
    assert.equal(result.body.image, `data:image/svg+xml;base64,${Buffer.from(xml).toString('base64')}`);
  }
});

test('SVG rejects masks before provider submission and rejects disguised raster responses', async () => {
  for (const extra of [{ images: [png], mask: png }, { mask: png }]) {
    assert.equal((await invoke({ body: { ...input, outputFormat: 'svg', ...extra }, provider: async () => { assert.fail('must not submit'); } })).status, 400);
  }
  for (const [xml, format] of [['PNG bytes', 'svg'], ['<svg xmlns="http://www.w3.org/2000/svg"><image href="data:image/png;base64,aGVsbG8="/></svg>', 'svg'], ['hello', 'png']]) {
    let calls = 0;
    const result = await invoke({ body: { ...input, outputFormat: 'svg' }, provider: async () => {
      calls++; return Response.json({ output_format: format, data: [{ b64_json: Buffer.from(xml).toString('base64') }] });
    } });
    assert.equal(result.status, 502); assert.match(result.body.error, /SVG/); assert.equal(calls, 1);
  }
});


test('official SVG edits accept raster references as multipart uploads or JSON file IDs', () => {
  for (const variant of ['Sunburst', 'Flare']) {
    for (const image of [png, 'file-abc123']) {
      const request = buildSunburstRequest({ ...input, variant, outputFormat: 'svg', images: [image] });
      assert.equal(request.endpoint, 'edits');
      const { body } = buildSunburstPayload(request);
      if (image === png) {
        assert.ok(body instanceof FormData);
        assert.equal(body.get('output_format'), 'svg');
        assert.equal(body.get('svg[model]'), 'gpt-6.2-sol');
        assert.equal(body.has('svg'), false);
      } else {
        assert.equal(typeof body, 'string');
        const payload = JSON.parse(body as string);
        assert.deepEqual(payload.images, [{ file_id: image }]);
        assert.deepEqual(payload.svg, { model: 'gpt-6.2-sol' });
      }
    }
  }
});
