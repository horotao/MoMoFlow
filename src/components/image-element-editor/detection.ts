export interface Box {
  label: string;
  x_min: number;
  y_min: number;
  x_max: number;
  y_max: number;
}
export interface Detection { boxes: Box[] }

export function parseDetection(value: unknown): Detection {
  if (!value || typeof value !== 'object' || !('boxes' in value) || !Array.isArray(value.boxes)) {
    throw new Error('模型未返回选框列表。');
  }
  const boxes = value.boxes.map((box: Box) => {
    if (!box || typeof box.label !== 'string' || !box.label.trim() ||
      ![box.x_min, box.x_max, box.y_min, box.y_max].every(n => Number.isInteger(n) && n >= 0 && n <= 1000) ||
      box.x_min >= box.x_max || box.y_min >= box.y_max) throw new Error('模型返回了无效选框。');
    return { ...box, label: box.label.trim() };
  });
  return { boxes };
}
