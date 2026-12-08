// Saved projects refer to these bundled files by root-relative URL.
const photos = new Set(['citrus', 'canoe', 'traveler', 'lighthouse', 'coastwalk', 'mokapot', 'alarmclock', 'blueclock', 'bridge', 'field', 'reference', 'target', 'result']);
const crops = new Map([
  ['person', { x: .37, y: .34, width: .26, height: .27 }],
  ['landscape', { x: .60, y: .25, width: .40, height: .23 }],
]);

export function photo(name: string) {
  if (crops.has(name)) return '/nodecademy/field.jpg#' + name;
  return '/nodecademy/' + name + '.jpg';
}

const bundled = new Set([...photos, ...crops.keys()].map(photo));
export const isLessonImage = (url: string) => bundled.has(url);

// URL fragments only affect the canvas preview. Send the corresponding pixels
// to the model so the two references remain distinct in existing projects.
export async function lessonImageBytes(url: string, blob: Blob, signal: AbortSignal) {
  const crop = crops.get(url.split('#')[1]);
  if (!crop) return blob;
  signal.throwIfAborted();
  const bitmap = await createImageBitmap(blob);
  try {
    signal.throwIfAborted();
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(bitmap.width * crop.width);
    canvas.height = Math.round(bitmap.height * crop.height);
    const context = canvas.getContext('2d');
    if (!context) throw new Error('无法读取课程参考图。');
    context.drawImage(bitmap, Math.round(bitmap.width * crop.x), Math.round(bitmap.height * crop.y),
      canvas.width, canvas.height, 0, 0, canvas.width, canvas.height);
    const result = await new Promise<Blob>((resolve, reject) => canvas.toBlob(
      value => value ? resolve(value) : reject(new Error('无法导出课程参考图。')), 'image/jpeg', .95));
    signal.throwIfAborted();
    return result;
  } finally {
    bitmap.close();
  }
}
