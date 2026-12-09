import { parseDetection, type Detection } from './detection.ts';

const pending = new Map<string, Promise<Detection>>();

// Blob URLs change on reload. Hash the exact image sent for recognition instead.
async function cacheKey(image: Blob) {
  const digest = await crypto.subtle.digest('SHA-256', await image.arrayBuffer());
  return 'momoflow:image-elements:v1:' + Array.from(new Uint8Array(digest), n => n.toString(16).padStart(2, '0')).join('');
}

export async function cachedDetection(
  image: Blob,
  recognize: () => Promise<Detection>,
  scanning: () => void,
  unavailable: () => void,
  storage = () => localStorage as Pick<Storage, 'getItem' | 'setItem'>,
): Promise<Detection> {
  let key: string;
  let store: ReturnType<typeof storage>;
  try {
    key = await cacheKey(image);
    store = storage();
  } catch {
    scanning();
    const result = await recognize();
    unavailable();
    return result;
  }
  try {
    const saved = store.getItem(key);
    if (saved !== null) return parseDetection(JSON.parse(saved));
  } catch {
    // A malformed entry can be replaced by the next successful recognition.
  }
  scanning();
  const running = pending.get(key);
  if (running) return running;
  const request = recognize().then(result => {
    try { store.setItem(key, JSON.stringify(result)); }
    catch { unavailable(); }
    return result;
  }).finally(() => pending.delete(key));
  pending.set(key, request);
  return request;
}
