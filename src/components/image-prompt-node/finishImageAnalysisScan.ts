import { flushSync } from 'react-dom';

export async function finishImageAnalysisScan(canvas: HTMLCanvasElement | null, beginFade: () => void) {
  if (!canvas || document.hidden) return;
  flushSync(beginFade);
  const fade = canvas.getAnimations().find(animation =>
    animation instanceof CSSTransition && animation.transitionProperty === 'opacity');
  if (fade) {
    const finishWhenHidden = () => { if (document.hidden) fade.finish(); };
    document.addEventListener('visibilitychange', finishWhenHidden);
    try {
      // Removing the source also cancels its CSS transition.
      await fade.finished.catch(() => {});
      // Let the browser paint the clear source before adding the result.
      if (!document.hidden) await new Promise(resolve => window.setTimeout(resolve, 0));
    } finally {
      document.removeEventListener('visibilitychange', finishWhenHidden);
    }
  }
}
