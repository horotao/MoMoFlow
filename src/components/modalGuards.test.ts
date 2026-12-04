import assert from 'node:assert/strict';
import test from 'node:test';
import {
  hasOpenCanvasModal,
  hasOpenCanvasOverlay,
  OPEN_MODAL_SELECTOR,
  OPEN_OVERLAY_SELECTOR,
  restoreFocusSafely,
} from './modalGuards.ts';

test('overlay and modal selectors cover open native <dialog> and exclude closed/hidden ARIA overlays', () => {
  assert.ok(OPEN_MODAL_SELECTOR.includes('dialog[open]'));
  assert.ok(OPEN_MODAL_SELECTOR.includes('[role="dialog"]:not([hidden]):not([aria-hidden="true"]):not([data-state="closed"])'));
  assert.ok(OPEN_OVERLAY_SELECTOR.includes('[role="menu"]:not([hidden]):not([aria-hidden="true"]):not([data-state="closed"])'));
  assert.ok(OPEN_OVERLAY_SELECTOR.includes('[role="listbox"]:not([hidden]):not([aria-hidden="true"]):not([data-state="closed"])'));

  const seen: string[] = [];
  const root = {
    querySelector(selector: string) {
      seen.push(selector);
      return {} as Element;
    },
  };
  assert.equal(hasOpenCanvasModal(root), true);
  assert.equal(hasOpenCanvasOverlay(root), true);
  assert.deepEqual(seen, [OPEN_MODAL_SELECTOR, OPEN_OVERLAY_SELECTOR]);
});

test('restoreFocusSafely ignores document.body, document.documentElement, and disconnected targets', () => {
  let previousFocused = 0;
  let fallbackFocused = 0;
  const fallback = { isConnected: true, tagName: 'DIV', focus: () => { fallbackFocused++; } };

  // document.body must fall through to fallback instead of swallowing focus restoration
  const body = { isConnected: true, tagName: 'BODY', focus: () => { previousFocused++; } };
  assert.equal(restoreFocusSafely(body, fallback), true);
  assert.equal(previousFocused, 0);
  assert.equal(fallbackFocused, 1);

  // disconnected element must fall through to fallback
  const detached = { isConnected: false, tagName: 'BUTTON', focus: () => { previousFocused++; } };
  assert.equal(restoreFocusSafely(detached, fallback), true);
  assert.equal(previousFocused, 0);
  assert.equal(fallbackFocused, 2);

  // connected interactive element gets restored directly
  const button = { isConnected: true, tagName: 'BUTTON', focus: () => { previousFocused++; } };
  assert.equal(restoreFocusSafely(button, fallback), true);
  assert.equal(previousFocused, 1);
  assert.equal(fallbackFocused, 2);
});
