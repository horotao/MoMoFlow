const modes = {
  separator: '按分隔符', paragraph: '按段落', bullets: '按列表项', lines: '按行数', charCount: '按字符数',
};
export const splitControls = {
  splitMode: { kind: 'select', label: '分离模式', options: modes },
  separator: { kind: 'text', label: '分隔符' },
  linesPerPart: { kind: 'range', label: '每段行数', min: 1, max: 1000, step: 1 },
  charsPerPart: { kind: 'range', label: '每段字符数', min: 1, max: 100000, step: 100, inputStep: 1 },
  trimParts: { kind: 'switch', label: '去除首尾空白' },
  skipEmpty: { kind: 'switch', label: '跳过空片段' },
  maxParts: { kind: 'range', label: '最大分离数量', min: 1, max: 200, step: 1 },
} as const;

export const splitDefaults = {
  splitMode: 'separator' as keyof typeof modes, separator: ',', linesPerPart: 10, charsPerPart: 1000,
  trimParts: true, skipEmpty: true, maxParts: 25,
};
type Settings = typeof splitDefaults;
export type SplitData = { label: string; locked?: boolean; settings: Partial<Settings> };
export const splitKeys = Object.keys(splitControls) as (keyof Settings)[];
export function visibleSplitKeys(mode: Settings['splitMode']) {
  return splitKeys.filter(key => {
    if (key === 'separator') return mode === 'separator';
    if (key === 'linesPerPart') return mode === 'lines';
    if (key === 'charsPerPart') return mode === 'charCount';
    return true;
  });
}

export function splitSettings(raw: Partial<Settings>): Settings {
  const integer = (key: 'linesPerPart' | 'charsPerPart' | 'maxParts') => {
    const { min, max } = splitControls[key];
    const n = raw[key] ?? splitDefaults[key];
    return Number.isFinite(n) ? Math.max(min, Math.min(max, Math.round(n))) : splitDefaults[key];
  };
  return {
    splitMode: raw.splitMode && Object.prototype.hasOwnProperty.call(modes, raw.splitMode) ? raw.splitMode : 'separator',
    separator: typeof raw.separator === 'string' ? raw.separator : splitDefaults.separator,
    linesPerPart: integer('linesPerPart'), charsPerPart: integer('charsPerPart'), maxParts: integer('maxParts'),
    trimParts: raw.trimParts !== false, skipEmpty: raw.skipEmpty !== false,
  };
}

const normalizeLines = (text: string) => text.replace(/\r\n?/g, '\n');
let segmenter: Intl.Segmenter | undefined;
function graphemes(text: string) {
  segmenter ??= new Intl.Segmenter(undefined, { granularity: 'grapheme' });
  return segmenter.segment(text);
}

export function splitCharacterCount(text: string) {
  let count = 0;
  const segments = graphemes(text)[Symbol.iterator]();
  while (!segments.next().done) count++;
  return count;
}

// Yield before trimming so blank lines and spaces still count towards each group.
function* segments(text: string, settings: Settings) {
  switch (settings.splitMode) {
    case 'separator': {
      const delimiter = normalizeLines(settings.separator.replace(/\\([nrt\\])/g, (_, c: string) =>
        c === 'n' ? '\n' : c === 'r' ? '\r' : c === 't' ? '\t' : '\\'));
      if (!delimiter) { yield text; return; }
      let start = 0;
      for (let end = text.indexOf(delimiter); end >= 0; end = text.indexOf(delimiter, start)) {
        yield text.slice(start, end);
        start = end + delimiter.length;
      }
      yield text.slice(start);
      return;
    }
    case 'paragraph':
      yield* text.split(/\n(?:[^\S\n]*\n)+/);
      return;
    case 'bullets': {
      const lines: string[] = [];
      for (const line of text.split('\n')) {
        const marker = /^[^\S\n]*(?:[-*•▪◦‣]|\d+[.)])[^\S\n]+/.exec(line);
        if (marker && lines.length) {
          yield lines.join('\n');
          lines.length = 0;
        }
        lines.push(line.slice(marker?.[0].length ?? 0));
      }
      yield lines.join('\n');
      return;
    }
    case 'lines': {
      const lines = text.split('\n');
      for (let i = 0; i < lines.length; i += settings.linesPerPart)
        yield lines.slice(i, i + settings.linesPerPart).join('\n');
      return;
    }
    case 'charCount': {
      let start = 0;
      let count = 0;
      for (const { index, segment } of graphemes(text)) {
        if (++count < settings.charsPerPart) continue;
        const end = index + segment.length;
        yield text.slice(start, end);
        start = end;
        count = 0;
      }
      if (start < text.length) yield text.slice(start);
    }
  }
}

export function splitText(text: string, raw: Partial<Settings>) {
  const settings = splitSettings(raw);
  const parts: string[] = [];
  if (!text) return parts;
  for (const segment of segments(normalizeLines(text), settings)) {
    const part = settings.trimParts ? segment.trim() : segment;
    if (settings.skipEmpty && !part) continue;
    parts.push(part);
    if (parts.length === settings.maxParts) break;
  }
  return parts;
}
