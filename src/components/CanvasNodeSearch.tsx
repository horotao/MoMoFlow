import { Search } from 'lucide-react';
import { motion, useReducedMotion } from 'motion/react';
import { useId, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { createPortal } from 'react-dom';
import { spring } from '../lib/springs';
import { selectedImageResult } from '../nodes/annotationGraph';
import type { AppNode, CanvasImage } from '../nodes/types';
import { useVisibleCanvasImage } from '../nodes/visibleCanvasImage';
import { NodeTypeIcon } from './add-node-menu/NodeTypeIcon';
import { canvasSearchCategories, searchCanvasNodes, type SearchCategory } from './searchCanvasNodes';
import { ScrollArea } from './ui/scroll-area';
import './CanvasNodeSearch.css';

type Props = { nodes: AppNode[]; onSelect: (id: string) => void; onClose: () => void };

const resultIconSize = 16;

function SearchThumbnail({ node }: { node: CanvasImage }) {
  const asset = useVisibleCanvasImage(node.id, selectedImageResult(node));
  const [failed, setFailed] = useState<string>();
  if (!asset?.url || asset.url === failed) return <NodeTypeIcon type="image" size={resultIconSize} />;
  return <img src={asset.url} alt="" decoding="async" loading="lazy" draggable={false} onError={() => setFailed(asset.url)} />;
}

export function CanvasNodeSearch({ nodes, onSelect, onClose }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const listId = useId();
  const activeRow = useRef<HTMLDivElement>(null);
  const [query, setQuery] = useState('');
  const categories = useMemo(() => canvasSearchCategories(nodes), [nodes]);
  const [category, setCategory] = useState<SearchCategory>('全部');
  const [{ index, pointer }, setCursor] = useState({ index: 0, pointer: false });
  const reducedMotion = useReducedMotion();
  const results = useMemo(() => searchCanvasNodes(nodes, query, category), [nodes, query, category]);
  const expanded = Boolean(query.trim());
  const active = Math.min(index, results.length - 1);

  useLayoutEffect(() => {
    const element = dialog.current!;
    element.showModal();
    return () => element.close();
  }, []);

  useLayoutEffect(() => {
    if (!pointer) activeRow.current?.scrollIntoView({ block: 'nearest' });
  }, [active, query, category, pointer]);

  function choose(id: string) {
    dialog.current?.close();
    onClose();
    onSelect(id);
  }

  return createPortal(
    <dialog ref={dialog} id="canvas-node-search" aria-label="搜索画布节点" className="canvas-node-search nodrag nopan nowheel"
      data-has-categories={categories.length > 1}
      onKeyDown={event => event.stopPropagation()}
      onCancel={event => { event.preventDefault(); onClose(); }}
      onClick={event => { if (event.target === event.currentTarget) onClose(); }}>
      <div className="canvas-node-search-field">
        <Search size={20} strokeWidth={1.8} aria-hidden="true" />
        <input ref={input} role="combobox" aria-label="搜索画布节点" placeholder="搜索画布中的节点" autoComplete="off" spellCheck={false}
          aria-autocomplete="list" aria-expanded={results.length > 0} aria-controls={results.length ? listId : undefined}
          aria-activedescendant={active >= 0 ? listId + '-' + active : undefined}
          value={query} onChange={event => {
            const value = event.target.value;
            setQuery(value);
            if (!value.trim()) setCategory('全部');
            setCursor({ index: 0, pointer: false });
          }}
          onKeyDown={event => {
            if (event.nativeEvent.isComposing || !results.length) return;
            if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
              event.preventDefault();
              const step = event.key === 'ArrowDown' ? 1 : -1;
              setCursor({ index: (active + step + results.length) % results.length, pointer: false });
            } else if (event.key === 'Enter') {
              event.preventDefault();
              choose(results[active].id);
            }
          }} />
        <button type="button" aria-label="关闭搜索" onClick={onClose}>Esc</button>
      </div>
      <div className="canvas-node-search-body" data-expanded={expanded}
        style={{ '--result-rows': Math.max(1, results.length) } as CSSProperties}>
        {expanded && categories.length > 1 && <div className="canvas-node-search-categories" role="group" aria-label="按节点类型筛选">
          {categories.map(item => <button key={item} type="button" aria-pressed={category === item}
            onMouseDown={event => event.preventDefault()}
            onClick={() => {
              setCategory(item);
              setCursor({ index: 0, pointer: false });
              input.current?.focus({ preventScroll: true });
            }}>
            {category === item && <motion.span aria-hidden="true" layoutId={reducedMotion ? undefined : listId + '-filter'}
              transition={spring.moderate} />}
            {item}
          </button>)}
        </div>}
        {results.length > 0 ? <ScrollArea className="canvas-node-search-results"
          viewportProps={{ id: listId, role: 'listbox', 'aria-label': '匹配的节点' }}>
          <motion.div aria-hidden="true" className="canvas-node-search-highlight" initial={false}
            animate={{ y: active * 100 + '%' }} transition={pointer && !reducedMotion ? spring.moderate : { duration: 0 }} />
          {results.map(({ id, type, title, kind, preview, image }, i) =>
            <div key={id} id={listId + '-' + i} role="option" aria-selected={i === active}
              ref={i === active ? activeRow : undefined} className="canvas-node-search-result"
              onPointerMove={event => {
                if (i !== active && event.pointerType !== 'touch') setCursor({ index: i, pointer: true });
              }}
              onMouseDown={event => event.preventDefault()} onClick={() => choose(id)}>
              <span className="canvas-node-search-thumbnail" aria-hidden="true">
                {image ? <SearchThumbnail node={image} /> : <NodeTypeIcon type={type} size={resultIconSize} />}
              </span>
              <span className="canvas-node-search-title">{title}</span>
              {preview && <small>{preview}</small>}
              {kind !== title && <small className="canvas-node-search-type">{kind}</small>}
            </div>)}
        </ScrollArea> : expanded && <div role="status" className="canvas-node-search-empty">未找到匹配的节点</div>}
      </div>
    </dialog>,
    document.body,
  );
}
