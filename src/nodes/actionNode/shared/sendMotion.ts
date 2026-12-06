// FLORA shows an estimated fill. Only a successful export may reach 100%.
// Sample the live transform on completion so even slow jobs finish continuously.
export function startSendMotion(fill: HTMLElement, signal: AbortSignal) {
  const style = getComputedStyle(fill);
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const token = (name: string) => style.getPropertyValue('--action-' + name).trim();
  const ms = (name: string) => (reduced ? 0 : Number(token(name + '-ms')));
  fill.getAnimations().forEach((animation) => animation.cancel());
  const running = reduced
    ? undefined
    : fill.animate([{ transform: 'scaleX(0)' }, { transform: 'scaleX(' + token('progress-limit') + ')' }], {
        duration: ms('progress'),
        easing: token('progress-ease'),
        fill: 'forwards',
      });
  const cancel = () => running?.cancel();
  signal.addEventListener('abort', cancel, { once: true });
  return {
    showCard: ms('result-delay'),
    showImage: ms('result-empty'),
    refreshDelay: ms('refresh-delay'),
    refreshEmpty: ms('refresh-empty'),
    settle: ms('result-settle'),
    finish(success: boolean) {
      signal.removeEventListener('abort', cancel);
      const transform = getComputedStyle(fill).transform;
      cancel();
      if (!success || reduced) return;
      const finish = ms('progress-finish'),
        duration = finish + ms('progress-hold');
      if (!duration) return;
      fill.animate(
        [
          { transform, easing: token('progress-finish-ease') },
          { transform: 'scaleX(1)', offset: finish / duration },
          { transform: 'scaleX(1)' },
        ],
        { duration }
      );
    },
  };
}

// Abort delays immediately when the user cancels, edits, or deletes the node.
export function waitForStage(ms: number, signal: AbortSignal) {
  signal.throwIfAborted();
  if (!ms) return Promise.resolve();
  return new Promise<void>((resolve, reject) => {
    const timer = window.setTimeout(() => {
      signal.removeEventListener('abort', cancel);
      resolve();
    }, ms);
    function cancel() {
      clearTimeout(timer);
      reject(signal.reason);
    }
    signal.addEventListener('abort', cancel, { once: true });
  });
}
