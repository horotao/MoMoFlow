import { edgeValue, type exitingLine } from './imagePromptMotion';

// Keep just one copy visible per line. Interpolate its appearance in place;
// cross-fading the shrunken and full-size glyphs would produce double strokes.
export function paintEdgeLine(row: HTMLElement, style: number | ReturnType<typeof exitingLine>) {
  const entering = typeof style === 'number';
  row.style.opacity = edgeValue(entering ? style : style.opacity);
  row.style.transform = entering ? '' : `scale(${edgeValue(style.scale)})`;
  row.style.filter = entering ? '' : `blur(calc(${style.blur}px * var(--edge-preview)))`;
}

export function editFade(area: HTMLElement, initiallyEditing: boolean, hidePreview: () => void) {
  let editing = initiallyEditing;
  let animation: Animation | undefined;

  function cancel() {
    if (!animation) return;
    animation.onfinish = null;
    animation.cancel();
    animation = undefined;
  }
  function finish() {
    cancel();
    if (editing) hidePreview();
  }
  function setEditing(next: boolean) {
    if (editing === next) return;
    editing = next;
    if (animation) {
      animation.reverse();
      return;
    }
    animation = area.animate({ '--edge-preview': editing ? ['1', '0'] : ['0', '1'] },
      { duration: 160, easing: 'ease-in-out', fill: 'both' });
    animation.onfinish = finish;
  }

  // Never leave an old line above newly typed text or an IME composition.
  function interrupt() {
    if (editing && animation) finish();
  }
  area.addEventListener('beforeinput', interrupt);
  area.addEventListener('compositionstart', interrupt);
  return {
    setEditing,
    dispose() {
      cancel();
      area.removeEventListener('beforeinput', interrupt);
      area.removeEventListener('compositionstart', interrupt);
    },
  };
}
