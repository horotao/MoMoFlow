import { useEdges, useNodesData, type NodeProps } from '@xyflow/react';
import { useMemo } from 'react';
import { routedEdges } from '../../router';
import { textOutputValue } from '../../textGeneration';
import type { CanvasSplitText, CanvasText } from '../../types';
import { ActionInputRow } from '../shared/ActionInput';
import { TextActionCard } from '../shared/TextActionCard';
import { splitSettings, splitText, visibleSplitKeys } from './settings';

export function SplitTextNode(props: NodeProps<CanvasSplitText>) {
  const edges = useEdges();
  const incoming = routedEdges(edges).find(edge => edge.target === props.id && edge.targetHandle === 'text');
  const source = useNodesData<CanvasText>(incoming?.source ?? '');
  const text = source?.type === 'text' && source.data.textComposer ? textOutputValue(source.data) : '';
  const sourceName = source?.data.label || (incoming ? 'Text' : '源文本');
  const settings = useMemo(() => splitSettings(props.data.settings), [props.data.settings]);
  const parts = useMemo(() => splitText(text, settings), [text, settings]);
  return <TextActionCard {...props} parts={parts} connected={!!incoming} sourceId={incoming?.source} count={visibleSplitKeys(settings.splitMode).length}
    empty={text ? '没有可输出的片段' : '等待上游文本'}
    inputs={<ActionInputRow media="text" empty={!incoming} labelTitle={sourceName}>{sourceName}</ActionInputRow>}>
    <div className="split-text-count">{parts.length} {parts.length === 1 ? 'PART' : 'PARTS'}</div>
    <ol>{parts.map((part, index) => <li key={index}><span>{index + 1}</span><div>{part}</div></li>)}</ol>
  </TextActionCard>;
}
