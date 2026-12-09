import { Move, X } from 'lucide-react';
import type { RefObject } from 'react';
import { ImagePromptGenerateControl } from '../image-prompt-node/ImagePromptGenerateControl';
import '../image-prompt-node/image-inpaint.css';

export function ElementEditPrompt({ formRef, text, setText, busy, ready, references, submit }: {
  formRef: RefObject<HTMLFormElement>; text: string; setText: (v: string) => void;
  references: { moving: boolean; id: number; label: string; reopen: () => void; remove: () => void }[];
  busy: boolean; ready: boolean; submit: () => void;
}) {
  const suggestion = '把选中的元素改成暖色';
  return <div className="image-inpaint-editor element-edit-footer">
    <form ref={formRef} className="image-inpaint-prompt image-node-actions nodrag nopan nowheel"
      onPointerDown={e=>e.stopPropagation()} onClick={e=>e.stopPropagation()}
      onWheel={e=>e.stopPropagation()} onKeyDown={e=>e.stopPropagation()}
      onSubmit={e=>{ e.preventDefault(); if (ready) submit(); }}>
      {references.length > 0 && <div className="element-move-refs" role="group" aria-label="待编辑元素">
        {references.map(item=><span key={item.id} className="element-move-ref">
          <button type="button" disabled={busy} onClick={item.reopen} title={(item.moving ? '调整移动' : '选中元素')+'“'+item.label+'”'}>
            {item.moving && <Move size={14} aria-hidden="true"/>}
            <span>{item.moving ? '移动“'+item.label+'”' : '@'+item.label}</span>
          </button>
          <button type="button" disabled={busy} onClick={item.remove} aria-label={(item.moving ? '移除移动' : '移除引用')+'“'+item.label+'”'}><X size={12} aria-hidden="true"/></button>
        </span>)}
      </div>}
      <div className="image-inpaint-text">
        <textarea rows={1} aria-label="图片修改要求" value={text} maxLength={12000} disabled={busy}
          onChange={e=>setText(e.target.value)} onKeyDown={e=>{
            if (e.nativeEvent.isComposing) return;
            if (e.key==='Tab' && !e.shiftKey && !text) { e.preventDefault(); setText(suggestion); }
            if (e.key==='Enter' && !e.shiftKey) { e.preventDefault(); e.currentTarget.form?.requestSubmit(); }
          }}/>
        {!text && <span className="image-node-suggestion" aria-hidden="true"><span className="image-node-suggestion-label">试试「{suggestion}」</span><kbd>tab</kbd></span>}
      </div>
      <ImagePromptGenerateControl quantity={1} onQuantityChange={()=>{}} canChangeQuantity={false} canExpand={false}
        canSend={ready} sendType="submit" sendLabel="应用图片修改" />
    </form>
  </div>;
}
