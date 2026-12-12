export const composerRunEvent = { technique: 'canvas-technique-run', text: 'canvas-text-run', video: 'canvas-video-run', audio: 'canvas-audio-run' } as const;
export type ComposerRunRequest = { id: string; quantity?: number; completion?: Promise<boolean | void> };

export function startCanvasComposerRun(type: keyof typeof composerRunEvent, id: string, quantity?: number) {
  const detail: ComposerRunRequest = { id, quantity };
  window.dispatchEvent(new CustomEvent(composerRunEvent[type], { detail }));
  return detail.completion;
}
