import { batchSlots } from './batch.ts';
import { anchorCanvasImage, canvasImageBaseSize, canvasImageSize } from './canvasImageGeometry.ts';
import { savedImagePrompt } from './generationRecord.ts';
import { composerAspectRatio } from './imageComposerSettings.ts';
import { textOutputValue } from './textGeneration.ts';
import {
  isCanvasAudio,
  isCanvasImageNode,
  isCanvasTextNode,
  isCanvasVideo,
  type AppNode,
  type BatchUpload,
  type CanvasAudio,
  type CanvasBatch,
  type CanvasImage,
  type CanvasText,
  type CanvasVideo,
  type FileAsset,
} from './types.ts';

const extractionGapX = 48;
const extractionGapY = 48;
const nodeHeadingHeight = 32;
const maxExtractionColumns = 4;

function absolutePosition(node: AppNode, nodes: readonly AppNode[]) {
  let x = node.position.x;
  let y = node.position.y;
  const visited = new Set<string>([node.id]);
  let parentId = node.parentId;
  while (parentId && !visited.has(parentId)) {
    visited.add(parentId);
    const parent = nodes.find(item => item.id === parentId);
    if (!parent) break;
    x += parent.position.x;
    y += parent.position.y;
    parentId = parent.parentId;
  }
  return { x, y };
}

function measuredSize(node: AppNode) {
  if (node.measured?.width && node.measured?.height) {
    return { width: node.measured.width, height: node.measured.height };
  }
  if (node.width && node.height) {
    return { width: node.width, height: node.height };
  }
  if (isCanvasImageNode(node)) {
    const active = node.data.results?.find(item => item.id === node.data.activeResultId) ?? node.data.results?.[node.data.results.length - 1];
    const card = canvasImageSize(composerAspectRatio(node.data), active);
    return { width: card.width, height: card.height + nodeHeadingHeight };
  }
  return { width: canvasImageBaseSize, height: canvasImageBaseSize + nodeHeadingHeight };
}

function nodeTopLeft(node: AppNode, nodes: readonly AppNode[]) {
  const pos = absolutePosition(node, nodes);
  const { width, height } = measuredSize(node);
  const [originX, originY] = node.origin ?? [0, 0];
  return {
    x: pos.x - width * originX,
    y: pos.y - height * originY,
    width,
    height,
  };
}

function imageOutputs(node: CanvasImage): FileAsset[] {
  return node.data.results ?? [];
}

function videoOutputs(node: CanvasVideo): FileAsset[] {
  if (node.data.batchVideos?.length) return node.data.batchVideos;
  return node.data.asset ? [node.data.asset] : [];
}

export function canExtractNodeOutputs(node: AppNode): boolean {
  if (isCanvasImageNode(node)) return imageOutputs(node).length > 0;
  if (isCanvasTextNode(node)) return Boolean(node.data.textHistory?.length);
  if (isCanvasVideo(node)) return videoOutputs(node).length > 0;
  if (isCanvasAudio(node)) return Boolean(node.data.audioHistory?.some(item => item.asset));
  return false;
}

export function canCopyNodeToBatch(node: AppNode): boolean {
  if (isCanvasImageNode(node)) return imageOutputs(node).length > 0;
  if (isCanvasTextNode(node)) {
    return Boolean(node.data.textHistory?.some(item => item.text.trim()) || textOutputValue(node.data).trim());
  }
  if (isCanvasVideo(node)) return videoOutputs(node).length > 0;
  return false;
}

/**
 * Extract all generated outputs from a node into individual nodes placed in a
 * grid directly to the right of the source node without dodging existing nodes.
 */
export function extractNodeOutputs(
  node: AppNode,
  nodes: readonly AppNode[],
  newId: () => string = () => crypto.randomUUID(),
): AppNode[] {
  if (!canExtractNodeOutputs(node)) return [];

  const sourceRect = nodeTopLeft(node, nodes);
  const startX = sourceRect.x + sourceRect.width + extractionGapX;
  const startY = sourceRect.y;

  type Draft = { node: AppNode; width: number; height: number };
  const drafts: Draft[] = [];

  if (isCanvasImageNode(node)) {
    const ratio = composerAspectRatio(node.data);
    for (const asset of imageOutputs(node)) {
      const clonedAsset = structuredClone(asset);
      const card = canvasImageSize(ratio, clonedAsset);
      const prompt = savedImagePrompt(clonedAsset) ?? node.data.composer.prompt;
      const clonedData = structuredClone(node.data);
      const extracted: CanvasImage = {
        id: newId(),
        type: 'sunburst',
        origin: [0.5, 0],
        position: { x: 0, y: 0 },
        selected: true,
        data: {
          ...clonedData,
          locked: false,
          inpaint: undefined,
          annotations: undefined,
          results: [clonedAsset],
          activeResultId: clonedAsset.id,
          composer: {
            ...clonedData.composer,
            prompt,
            mentions: undefined,
          },
        },
      };
      drafts.push({ node: extracted, width: card.width, height: card.height + nodeHeadingHeight });
    }
  } else if (isCanvasTextNode(node)) {
    for (const entry of node.data.textHistory ?? []) {
      const clonedEntry = structuredClone(entry);
      const clonedData = structuredClone(node.data);
      const extracted: CanvasText = {
        id: newId(),
        type: 'text',
        origin: [0.5, 0],
        position: { x: 0, y: 0 },
        selected: true,
        data: {
          ...clonedData,
          locked: false,
          text: clonedEntry.text,
          content: undefined,
          textHistory: [clonedEntry],
          activeTextResultId: clonedEntry.id,
          textGeneration: {
            model: clonedEntry.model,
            responseId: clonedEntry.responseId,
            createdAt: clonedEntry.createdAt,
          },
          textComposer: {
            ...clonedData.textComposer,
            prompt: clonedEntry.prompt,
            mentions: undefined,
          },
        },
      };
      drafts.push({ node: extracted, width: sourceRect.width, height: sourceRect.height });
    }
  } else if (isCanvasVideo(node)) {
    for (const video of videoOutputs(node)) {
      const clonedVideo = structuredClone(video);
      const clonedData = structuredClone(node.data);
      const extracted: CanvasVideo = {
        id: newId(),
        type: 'video',
        origin: [0.5, 0],
        position: { x: 0, y: 0 },
        selected: true,
        data: {
          ...clonedData,
          locked: false,
          asset: clonedVideo,
          batchVideos: undefined,
          videoComposer: clonedData.videoComposer
            ? { ...clonedData.videoComposer, mentions: undefined }
            : undefined,
        },
      };
      drafts.push({ node: extracted, width: sourceRect.width, height: sourceRect.height });
    }
  } else if (isCanvasAudio(node)) {
    for (const entry of node.data.audioHistory ?? []) {
      if (!entry.asset) continue;
      const clonedEntry = structuredClone(entry);
      const clonedData = structuredClone(node.data);
      const extracted: CanvasAudio = {
        id: newId(),
        type: 'audio',
        origin: [0.5, 0],
        position: { x: 0, y: 0 },
        selected: true,
        data: {
          ...clonedData,
          locked: false,
          audioHistory: [clonedEntry],
          activeAudioId: clonedEntry.id,
        },
      };
      drafts.push({ node: extracted, width: sourceRect.width, height: sourceRect.height });
    }
  }

  if (!drafts.length) return [];

  const columns = Math.min(maxExtractionColumns, Math.ceil(Math.sqrt(drafts.length)));
  const rows = Math.ceil(drafts.length / columns);
  const colWidths = Array.from({ length: columns }, () => 0);
  const rowHeights = Array.from({ length: rows }, () => 0);

  drafts.forEach((draft, index) => {
    const col = index % columns;
    const row = Math.floor(index / columns);
    colWidths[col] = Math.max(colWidths[col], draft.width);
    rowHeights[row] = Math.max(rowHeights[row], draft.height);
  });

  const colOffsets: number[] = [];
  let cursorX = startX;
  for (let col = 0; col < columns; col++) {
    colOffsets.push(cursorX);
    cursorX += colWidths[col] + extractionGapX;
  }

  const rowOffsets: number[] = [];
  let cursorY = startY;
  for (let row = 0; row < rows; row++) {
    rowOffsets.push(cursorY);
    cursorY += rowHeights[row] + extractionGapY;
  }

  return drafts.map((draft, index) => {
    const col = index % columns;
    const row = Math.floor(index / columns);
    const left = colOffsets[col];
    const top = rowOffsets[row];
    const [originX, originY] = draft.node.origin ?? [0, 0];
    return {
      ...draft.node,
      position: {
        x: left + draft.width * originX,
        y: top + draft.height * originY,
      },
    };
  });
}

/**
 * Copy all outputs from a node into a new Batch node placed directly to the
 * right of the source node without dodging existing nodes.
 */
export function copyNodeToBatch(
  node: AppNode,
  nodes: readonly AppNode[],
  newId: () => string = () => crypto.randomUUID(),
): CanvasBatch | undefined {
  if (!canCopyNodeToBatch(node)) return undefined;

  let uploads: BatchUpload[] = [];
  let fallbackLabel = 'Batch';

  if (isCanvasImageNode(node)) {
    fallbackLabel = 'Image';
    uploads = imageOutputs(node)
      .slice(0, batchSlots.length)
      .map(asset => ({ id: newId(), asset: structuredClone(asset) }));
  } else if (isCanvasTextNode(node)) {
    fallbackLabel = 'Text';
    const historyItems = (node.data.textHistory ?? [])
      .map(item => item.text)
      .filter(text => text.trim().length > 0);
    const texts = historyItems.length ? historyItems : [textOutputValue(node.data)].filter(text => text.trim().length > 0);
    uploads = texts.slice(0, batchSlots.length).map(text => ({ id: newId(), text }));
  } else if (isCanvasVideo(node)) {
    fallbackLabel = 'Video';
    uploads = videoOutputs(node)
      .slice(0, batchSlots.length)
      .map(asset => ({ id: newId(), asset: structuredClone(asset) }));
  }

  if (!uploads.length) return undefined;

  const sourceRect = nodeTopLeft(node, nodes);
  const rawLabel = ('label' in node.data && typeof node.data.label === 'string' ? node.data.label.trim() : '') || fallbackLabel;

  return anchorCanvasImage<CanvasBatch>({
    id: newId(),
    type: 'batch',
    selected: true,
    position: {
      x: sourceRect.x + sourceRect.width + extractionGapX,
      y: sourceRect.y,
    },
    data: {
      label: `${rawLabel} — Batch`,
      uploads,
    },
  });
}
