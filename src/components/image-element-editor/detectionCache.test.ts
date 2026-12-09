import assert from 'node:assert/strict';
import test from 'node:test';
import { cachedDetection } from './detectionCache.ts';

const result = { boxes: [{ label: '橙子', x_min: 10, y_min: 20, x_max: 510, y_max: 620 }] };
const noop = () => {};
function memoryStore() {
  const data = new Map<string, string>();
  return { getItem: (key: string) => data.get(key) ?? null, setItem: (key: string, value: string) => { data.set(key, value); } };
}

test('reuse saved boxes by image bytes, including empty results, without scanning again', async () => {
  const store = memoryStore();
  let scans = 0;
  const read = (bytes: string) => cachedDetection(new Blob([bytes]), async () => bytes === 'a' ? result : { boxes: [] },
    () => scans++, assert.fail, () => store);
  for (const bytes of ['a','b','a','b']) assert.deepEqual(await read(bytes), bytes === 'a' ? result : { boxes: [] });
  assert.equal(scans, 2);
});

test('invalid cache and failed recognition allow retry, concurrent requests share recognition', async () => {
  const store = { ...memoryStore(), getItem: () => '{"boxes":[{}]}' };
  let calls = 0;
  const read = () => cachedDetection(new Blob(['retry']), async () => {
    if (++calls === 1) throw Error('offline');
    await new Promise(resolve => setTimeout(resolve, 25));
    return result;
  }, noop, assert.fail, () => store);
  await assert.rejects(read(), /offline/);
  assert.deepEqual(await Promise.all([read(),read()]), [result,result]);
  assert.equal(calls, 2);
});

test('storage failure warns without losing the usable result', async () => {
  let warned = false;
  const store = { ...memoryStore(), setItem() { throw Error('quota'); } };
  assert.deepEqual(await cachedDetection(new Blob(['quota']), async () => result, noop, () => { warned = true; }, () => store), result);
  assert.ok(warned);
});
