import { useLayoutEffect, type RefObject } from 'react';

const editorsByOwner = new WeakMap<Element, Set<HTMLElement>>();

// Publish editor mode only when an editor opens, closes or starts panning.
// Broad :has(editor) rules with wildcard descendants also invalidate the whole
// canvas on unrelated child-list changes, such as selecting an image inspector.
export function useImageEditorMode(ref: RefObject<HTMLElement>) {
  useLayoutEffect(() => {
    const editor = ref.current;
    if (!editor) return;
    const canvas = editor.closest('.react-flow');
    const owners = [canvas, editor.closest('.react-flow__node'), editor.ownerDocument.body]
      .filter((owner): owner is Element => Boolean(owner));
    const syncPan = () => canvas?.toggleAttribute('data-image-editor-panning',
      [...(editorsByOwner.get(canvas) ?? [])].some(item => item.hasAttribute('data-panning')));
    for (const owner of owners) {
      const editors = editorsByOwner.get(owner) ?? new Set<HTMLElement>();
      editors.add(editor);
      editorsByOwner.set(owner, editors);
      owner.setAttribute('data-image-editing', '');
    }
    syncPan();
    const observer = new MutationObserver(syncPan);
    observer.observe(editor, { attributes: true, attributeFilter: ['data-panning'] });
    return () => {
      observer.disconnect();
      for (const owner of owners) {
        const editors = editorsByOwner.get(owner);
        editors?.delete(editor);
        if (!editors?.size) {
          editorsByOwner.delete(owner);
          owner.removeAttribute('data-image-editing');
        }
      }
      syncPan();
    };
  }, [ref]);
}
