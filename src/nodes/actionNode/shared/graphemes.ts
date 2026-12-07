let segmenter: Intl.Segmenter | undefined;
export function graphemes(text: string) {
  segmenter ??= new Intl.Segmenter(undefined, { granularity: 'grapheme' });
  return segmenter.segment(text);
}
