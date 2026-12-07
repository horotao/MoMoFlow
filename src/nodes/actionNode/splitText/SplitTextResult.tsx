import { Handle, Position, useReactFlow, useStore, type NodeProps } from '@xyflow/react';
import { useLayoutEffect, useRef } from 'react';
import { ImagePromptIcon } from '../../../components/image-prompt-node/ImagePromptIcon';
import { ImagePromptNode } from '../../../components/image-prompt-node/ImagePromptNode';
import { ScrollArea } from '../../../components/ui/scroll-area';
import { completeTextResult, editTextResult, selectTextResult } from '../../textGeneration';
import { isCanvasTextNode, type AppNode, type CanvasText } from '../../types';
import { usePublishVisibleText } from '../../visibleCanvasText';
import { splitResult } from './results';

export function SplitTextResult({ id, data, selected, isConnectable, deletable }: NodeProps<CanvasText>) {
  const { setNodes, updateNodeData } = useReactFlow<AppNode>();
  const connected = useStore(state => state.edges.some(edge => edge.source === id));
  const locked = !!data.locked || !deletable;
  const history = data.textHistory ?? [];
  const index = history.findIndex(result => result.id === data.activeTextResultId);
  const current = index < 0 ? Math.max(0, history.length - 1) : index;
  const viewport = useRef<HTMLDivElement>(null);
  usePublishVisibleText(id, history[current]);
  useLayoutEffect(() => {
    if (viewport.current) viewport.current.scrollTop = 0;
  }, [data.activeTextResultId]);
  useLayoutEffect(() => {
    const area = viewport.current;
    if (!area) return;
    const syncEdges = () => {
      const { scrollTop, scrollHeight, clientHeight } = area;
      area.toggleAttribute('data-scroll-fade-top', scrollTop > 1);
      area.toggleAttribute('data-scroll-fade-bottom', scrollHeight - clientHeight - scrollTop > 1);
    };
    syncEdges();
    const observer = new ResizeObserver(syncEdges);
    observer.observe(area);
    if (area.firstElementChild) observer.observe(area.firstElementChild);
    area.addEventListener('scroll', syncEdges, { passive: true });
    return () => {
      observer.disconnect();
      area.removeEventListener('scroll', syncEdges);
    };
  }, []);

  return <ImagePromptNode kind="text" assetKind="text" toolbar={null}
    title={data.label || 'Text'} locked={locked} selected={selected}
    onTitleChange={label => { if (!locked) updateNodeData(id, { label }); }}
    onSelectedChange={value => {
      if (selected !== value) setNodes(nodes => nodes.map(node => node.id === id
        ? { ...node, selected: value } : value && node.selected ? { ...node, selected: false } : node));
    }}
    variants={history.map(result => ({ id: result.id, thumbnail: <ImagePromptIcon name="history-text" /> }))}
    activeVariant={current} onVariantChange={i => {
      if (!locked && history[i]) updateNodeData(id, selectTextResult(data, history[i]));
    }}
    textResult={<ScrollArea className="split-result-area nodrag nopan nowheel" viewportRef={viewport}
      viewportClassName="split-result-viewport" onWheel={event => event.stopPropagation()}>
      <textarea className="split-text-result nokey"
        aria-label="分离结果" placeholder="输入文本…" readOnly={locked} value={data.text}
        onChange={event => {
          const text = event.target.value;
          updateNodeData(id, node => {
            if (!isCanvasTextNode(node) || node.data.locked) return {};
            const active = node.data.activeTextResultId;
            return active ? editTextResult(node.data, active, text) : completeTextResult(node.data, splitResult(text));
          });
        }} />
    </ScrollArea>}
    outputConnected={connected} handles={{ image: null, output:
      <Handle type="source" position={Position.Right} id="text" isConnectable={isConnectable && !locked} /> }} />;
}
