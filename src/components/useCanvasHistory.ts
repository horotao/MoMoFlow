import { nodeColorTags } from '../nodes/colorTags';
import { isCanvasAction, isCanvasBlur, isFileNode } from '../nodes/types';
import { isSeedreamNode } from '../nodes/types';
import { isSeedreamExactSize } from '../nodes/seedream';
import { createContext } from 'react';
import { useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { Edge } from '@xyflow/react';
import { initialTextDocument } from '../nodes/textDocument';
import { isTextNode, textInputHandles } from '../nodes/textVariables';
import { assetResources, nodeAssetUrls, techniqueSourceAssetUrls } from '../nodes/assetResources';
import type { TechniqueSourceGraph } from '../nodes/technique';
import { isCanvasAudio, isCanvasGroup, isCanvasVideo, isCanvasImageNode, isCanvasTextNode, isNodeLocked, type AppNode } from '../nodes/types';
import { canvasTextSize } from '../nodes/canvasImageGeometry';

export const CanvasHistoryContext = createContext({
  canUndo: false,
  canRedo: false,
  undo: () => {},
  redo: () => {},
  endEditGroup: () => {},
  purgeTechniqueSource: (() => {}) as (id: string) => void,
});

type Snapshot = { nodes: AppNode[]; edges: Edge[]; techniqueSources: TechniqueSourceGraph[] };

// Selection, measured geometry and viewport changes are not document edits.
function snapshot(nodes: AppNode[], edges: Edge[], techniqueSources: TechniqueSourceGraph[]): Snapshot {
  return { nodes: nodes.map((node) => isTextNode(node) ? {
    ...node, data: { ...node.data, content: node.data.content ?? initialTextDocument(node.data.text,
      textInputHandles(node.id, edges), node.id) },
  } : node), edges, techniqueSources };
}

function nodeResizableSize(node: AppNode) {
  if (isCanvasGroup(node)) return { width: node.width, height: node.height };
  if (isCanvasTextNode(node)) return canvasTextSize(node.width, node.height);
  return undefined;
}

function signature({ nodes, edges, techniqueSources }: Snapshot) {
  return JSON.stringify({
    nodes: nodes.map(node => ({ id: node.id, type: node.type, position: node.position,
      // A player can discover these after the result is committed or after a preview retry.
      data: isCanvasVideo(node) && node.data.asset ? { ...node.data,
        asset: { ...node.data.asset, width: undefined, height: undefined, duration: undefined } } : node.data,
      parentId: node.parentId, ...nodeResizableSize(node) })),
    edges: edges.map((edge) => ({ ...edge, selected: undefined })),
    techniqueSources,
  }, (key, value) => key === 'content' && Array.isArray(value) && value.length === 0 ? undefined : value);
}

const emptyTechniqueSources: TechniqueSourceGraph[] = [];

export function useCanvasHistory(
  nodes: AppNode[],
  edges: Edge[],
  restore: (value: Snapshot) => void,
  techniqueSources: TechniqueSourceGraph[] = emptyTechniqueSources,
) {
  const assetOwner = useRef(Symbol('canvas history'));
  const historyRef = useRef<{ past: Snapshot[]; present: Snapshot; future: Snapshot[]; time: number }>();
  if (!historyRef.current) historyRef.current = { past: [], present: snapshot(nodes, edges, techniqueSources), future: [], time: 0 };
  const state = historyRef.current;
  const moving = nodes.some(node => node.dragging || (isCanvasGroup(node) || isCanvasTextNode(node)) && node.resizing);
  const [availability, setAvailability] = useState({ canUndo: false, canRedo: false });
  const sync = useCallback(() => setAvailability({
    canUndo: state.past.length > 0, canRedo: state.future.length > 0,
  }), [state]);

  useLayoutEffect(() => {
    if (moving) return;
    const next = snapshot(nodes, edges, techniqueSources);
    if (signature(next) === signature(state.present)) { state.present = next; return; }
    // Coalesce consecutive editor updates, but keep graph edits separate.
    const dataOnly = nodes.length === state.present.nodes.length
      && nodes.every((node, i) => {
        const previous = state.present.nodes[i];
        const currentSize = nodeResizableSize(node);
        const previousSize = nodeResizableSize(previous);
        return node.id === previous.id
          && node.parentId === previous.parentId
          && (!currentSize || currentSize.width === previousSize?.width && currentSize.height === previousSize?.height)
          && JSON.stringify(node.position) === JSON.stringify(previous.position);
      })
      && JSON.stringify(edges) === JSON.stringify(state.present.edges)
      && JSON.stringify(techniqueSources) === JSON.stringify(state.present.techniqueSources);
    const annotationsChanged = nodes.some(node => {
      if (!isFileNode(node)) return false;
      const previous = state.present.nodes.find(item => item.id === node.id);
      return isFileNode(previous) && node.data.annotations !== previous.data.annotations;
    });
    const seedreamSizeChanged = nodes.some(node => isSeedreamNode(node) && isSeedreamExactSize(node.data.size) && (() => {
      const previous = state.present.nodes.find(item => item.id === node.id);
      return previous && isSeedreamNode(previous) && node.data.size !== previous.data.size;
    })());
    const mentionIds = (node: AppNode | undefined) => node && (isCanvasTextNode(node) ? node.data.textComposer.mentions
      : isCanvasImageNode(node) ? node.data.composer.mentions : isCanvasVideo(node) ? node.data.videoComposer?.mentions : undefined)?.map(item => item.nodeId).join('\n');
    const mentionsChanged = nodes.some(node => mentionIds(node) !== mentionIds(state.present.nodes.find(item => item.id === node.id)));
    const colorTagsChanged = nodes.some(node => JSON.stringify(nodeColorTags(node)) !== JSON.stringify(nodeColorTags(state.present.nodes.find(item => item.id === node.id))));
    const labelChanged = nodes.some(node => node.data.label !== state.present.nodes.find(item => item.id === node.id)?.data.label);
    const mediaResultChanged = dataOnly && nodes.some((node, index) => {
      const previous = state.present.nodes[index];
      if (isCanvasImageNode(node) && isCanvasImageNode(previous) && node.data.activeResultId !== previous.data.activeResultId
        && node.data.imageSource === 'imported' && Math.max(node.data.results?.length ?? 0, previous.data.results?.length ?? 0) > 1) return true;
      if (isCanvasAudio(node) && isCanvasAudio(previous)) return node.data.activeAudioId !== previous.data.activeAudioId;
      return isCanvasVideo(node) && isCanvasVideo(previous) && node.data.asset?.id !== previous.data.asset?.id;
    });
    const actionReset = dataOnly && nodes.some((node, i) => {
      const previous = state.present.nodes[i];
      return isCanvasAction(node) && isCanvasAction(previous) && node.data.settings !== previous.data.settings
        && (!isCanvasBlur(node) || !node.data.strokes.length) && !Object.keys(node.data.settings).length;
    });
    const cropsChanged = nodes.some(node => {
      if (!isCanvasImageNode(node)) return false;
      const previous = state.present.nodes.find(item => item.id === node.id);
      return previous && isCanvasImageNode(previous) && (node.data.results ?? []).some(asset => {
        const old = previous.data.results?.find(item => item.id === asset.id);
        return Boolean(asset.crop || old?.crop) && asset.url !== old?.url;
      });
    });
    const lockChanged = dataOnly && nodes.some((node, i) => isNodeLocked(node) !== isNodeLocked(state.present.nodes[i]));
    const groupColorChanged = dataOnly && nodes.some((node, i) => {
      const previous = state.present.nodes[i];
      return isCanvasGroup(node) && isCanvasGroup(previous) && node.data.color !== previous.data.color;
    });
    if (actionReset || mediaResultChanged || cropsChanged || colorTagsChanged || mentionsChanged || labelChanged || lockChanged || groupColorChanged || annotationsChanged || seedreamSizeChanged || !dataOnly || Date.now() - state.time > 750) {
      state.past = [...state.past.slice(-99), state.present];
    }
    state.present = next;
    state.future = [];
    state.time = dataOnly && !actionReset && !mediaResultChanged && !cropsChanged && !colorTagsChanged && !labelChanged && !mentionsChanged && !lockChanged && !groupColorChanged ? Date.now() : 0;
    sync();
  }, [nodes, edges, techniqueSources, moving, state, sync]);

  useLayoutEffect(() => {
    // History is frozen during the gesture. Persistence owns the live graph,
    // including new assets that arrive before the pointer is released.
    if (moving) return;
    function* retainedNodes() {
      yield* nodes;
      yield* state.present.nodes;
      for (const item of state.past) yield* item.nodes;
      for (const item of state.future) yield* item.nodes;
    }
    function* retainedSources() {
      yield* techniqueSources;
      yield* state.present.techniqueSources;
      for (const item of state.past) yield* item.techniqueSources;
      for (const item of state.future) yield* item.techniqueSources;
    }
    assetResources.adopt(assetOwner.current, [
      ...nodeAssetUrls(retainedNodes()),
      ...techniqueSourceAssetUrls(retainedSources()),
    ]);
  }, [nodes, edges, techniqueSources, availability, moving, state]);
  useLayoutEffect(() => {
    const owner = assetOwner.current;
    return () => assetResources.release(owner);
  }, []);

  const travel = useCallback((direction: 'past' | 'future') => {
    const target = state[direction].pop();
    if (!target) return;
    state[direction === 'past' ? 'future' : 'past'].push(state.present);
    state.present = target;
    state.time = 0;
    restore({
      nodes: target.nodes.map((node) => ({ ...node, dragging: false, resizing: false })),
      edges: target.edges,
      techniqueSources: target.techniqueSources,
    });
    sync();
  }, [restore, state, sync]);

  const purgeTechniqueSource = useCallback((sourceId: string) => {
    const strip = (item: Snapshot): Snapshot => {
      const nextSources = item.techniqueSources.filter((source) => source.id !== sourceId);
      return nextSources.length === item.techniqueSources.length ? item : { ...item, techniqueSources: nextSources };
    };
    const dedupe = (items: Snapshot[], anchorSignature?: string) => {
      const out: Snapshot[] = [];
      let prev = '';
      for (const item of items) {
        const sig = signature(item);
        if (sig === prev || sig === anchorSignature) continue;
        out.push(item);
        prev = sig;
      }
      return out;
    };
    state.present = strip(state.present);
    const presentSignature = signature(state.present);
    state.past = dedupe(state.past.map(strip), presentSignature);
    state.future = dedupe(state.future.map(strip), presentSignature);
    state.time = 0;
    sync();
  }, [state, sync]);

  const endEditGroup = useCallback(() => { state.time = 0; }, [state]);
  return useMemo(
    () => ({ ...availability, undo: () => travel('past'), redo: () => travel('future'), endEditGroup, purgeTechniqueSource }),
    [availability, travel, endEditGroup, purgeTechniqueSource],
  );
}
