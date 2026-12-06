import type { CSSProperties } from 'react';
import { canvasImageBaseSize } from '../canvasImageGeometry.ts';

// Geometry used before the DOM exists must also drive the rendered card.
// All other visual tokens live in tokens.css.
const inset = 12,
  border = 1,
  aspect = 16 / 9,
  label = 20,
  rowGap = 4;
const row = 40,
  run = 32,
  footerInset = 16;
export const previewWidth = canvasImageBaseSize - 2 * (inset + border);
export const previewHeight = previewWidth / aspect;
export const blurPortY = (2 * border + 3 * inset + previewHeight + label + rowGap + row + run + footerInset) / 2;
export const cardGeometry = {
  '--blur-width': canvasImageBaseSize + 'px',
  '--blur-border': border + 'px',
  '--blur-inset': inset + 'px',
  '--blur-preview-ratio': String(aspect),
  '--blur-label-height': label + 'px',
  '--blur-row-gap': rowGap + 'px',
  '--blur-row-height': row + 'px',
  '--blur-run-size': run + 'px',
  '--blur-footer-inset': footerInset + 'px',
} as CSSProperties;
