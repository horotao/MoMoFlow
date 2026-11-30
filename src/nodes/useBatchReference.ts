import { useStore } from '@xyflow/react';
import { batchPromptText, consumerBatch } from './batch';
import type { AppNode } from './types';

export function useBatchReference(id: string) {
  return useStore(state => {
    const batch = consumerBatch(id, { nodes: state.nodes as AppNode[], edges: state.edges });
    if (!batch) return;
    const first = batch.entries[0]?.item;
    return {
      id: batch.wire.id,
      batchCount: batch.entries.length,
      url: first && 'asset' in first ? first.asset.url : undefined,
      prompt: batchPromptText(batch.entries),
    };
  }, (a, b) => a?.id === b?.id && a?.url === b?.url && a?.batchCount === b?.batchCount && a?.prompt === b?.prompt);
}
