import { inputPortSpacing } from '../../../components/magneticPortSpacing.ts';
import type { CSSProperties } from 'react';
import { canvasImageBaseSize } from '../../canvasImageGeometry.ts';

// Geometry used before the DOM exists must also drive the rendered card.
// All other visual tokens live in actionTokens.css.
const inset = 12,
  border = 1,
  aspect = 16 / 9,
  label = 20,
  rowGap = 4;
const row = 40,
  run = 32,
  footerInset = 16;
export const resultColumnGap = 256;
export const resultRowGap = 64;
export const previewWidth = canvasImageBaseSize - 2 * (inset + border);
export const previewHeight = previewWidth / aspect;
export const actionPortY = (2 * border + 3 * inset + previewHeight + label + rowGap + row + run + footerInset) / 2;
export const actionHeight = (inputs: number) => 2 * actionPortY + Math.max(0, inputs - 1) * (row + rowGap);
export const overlayHeight = actionHeight(2);
export const overlayPortY = (overlayHeight - inputPortSpacing) / 2;
export const cardGeometry = {
  '--action-port-spacing': inputPortSpacing + 'px',
  '--action-width': canvasImageBaseSize + 'px',
  '--action-border': border + 'px',
  '--action-inset': inset + 'px',
  '--action-preview-ratio': String(aspect),
  '--action-label-height': label + 'px',
  '--action-row-gap': rowGap + 'px',
  '--action-row-height': row + 'px',
  '--action-run-size': run + 'px',
  '--action-footer-inset': footerInset + 'px',
} as CSSProperties;
