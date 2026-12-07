import { useEdges, useStore, type NodeProps } from '@xyflow/react';
import { Fragment, useMemo } from 'react';
import { routedEdges } from '../../router';
import { isCanvasTextNode, type AppNode, type CanvasConcatText } from '../../types';
import { TextActionCard } from '../shared/TextActionCard';
import { ConcatInputs } from './ConcatInputs';
import { concatKeys, concatText, inputPart, orderedInputs } from './settings';
import './concat.css';

export function ConcatTextNode(props: NodeProps<CanvasConcatText>) {
  const { id, data, deletable } = props;
  // Track only the ordered input wires and their source data. Moving the camera
  // or selecting an unrelated wire must not rebuild long previews or cancel a run.
  const edges = useEdges();
  const wires = useMemo(() => orderedInputs(routedEdges(edges), id), [edges, id]);
  const sources = useStore(state => wires.map(edge => {
    const source = state.nodeLookup.get(edge.source) as AppNode | undefined;
    return { id: edge.id, data: source && isCanvasTextNode(source) ? source.data : undefined };
  }), (a, b) => a.length === b.length && a.every((item, i) => item.id === b[i].id && item.data === b[i].data));
  const inputs = useMemo(() => sources.flatMap(source => source.data ? inputPart(source.id, source.data) : []), [sources]);
  const { parts, chunks, text } = useMemo(() => concatText(inputs, data.settings), [inputs, data.settings]);
  const output = useMemo(() => text ? [text] : [], [text]);
  return <TextActionCard {...props} parts={output} connected={!!sources.length} count={concatKeys.length}
    empty="等待上游文本" inputs={<ConcatInputs parts={parts} sortable={deletable && !data.locked} />}>
    {chunks.map((chunk, index) => <Fragment key={parts[index].id}>
      {index > 0 && <i aria-hidden="true" />}{chunk}
    </Fragment>)}
  </TextActionCard>;
}
