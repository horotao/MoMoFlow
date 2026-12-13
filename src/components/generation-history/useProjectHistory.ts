import { useEffect, useMemo, useState } from 'react';
import { assetResources } from '../../nodes/assetResources';
import type { AppNode, FileAsset } from '../../nodes/types';
import type { CanvasProject, ProjectLibrary } from '../../persistence/projectLibrary';
import type { WorkflowStorage } from '../../persistence/workflowStorage';
import { generationHistory, mergeHistory, type HistoryItem, type ProjectHistory } from './history';

export type HistoryWorkspace = { library: ProjectLibrary; project: CanvasProject };

// Only fetch blobs for generated images, including the source of a reversible
// crop. Unrelated uploads, masks, audio and video stay in the project database.
async function readHistory(storage: WorkflowStorage, signal: AbortSignal) {
  const items = generationHistory(await storage.readStoredNodes());
  const keys = new Set<string>();
  for (const item of items) {
    if (item.kind !== 'image') continue;
    for (const url of [item.asset.url, item.asset.crop?.source.url]) {
      if (url?.startsWith('blob:')) keys.add(url);
    }
  }
  signal.throwIfAborted();
  const blobs = await storage.readAssetBlobs(keys);
  signal.throwIfAborted();

  const urls = new Map<string, string>();
  const resolve = (asset: FileAsset) => {
    if (!asset.url.startsWith('blob:')) return asset;
    const blob = blobs.get(asset.url);
    if (!blob) return;
    const url = urls.get(asset.url) ?? assetResources.create(blob);
    urls.set(asset.url, url);
    return { ...asset, url };
  };
  try {
    const entries: HistoryItem[] = [];
    for (const item of items) {
      if (item.kind === 'text') {
        entries.push(item);
        continue;
      }
      const asset = resolve(item.asset);
      if (!asset) continue;
      if (asset.crop) {
        const source = resolve(asset.crop.source);
        entries.push({ ...item, asset: { ...asset, crop: source ? { ...asset.crop, source } : undefined } });
      } else entries.push({ ...item, asset });
    }
    // The canvas independently adopts any images added before the dialog closes.
    if (urls.size) signal.addEventListener('abort', assetResources.retain(urls.values()), { once: true });
    return { entries, incomplete: blobs.size !== keys.size };
  } finally {
    assetResources.discard(urls.values());
  }
}

async function otherProjects(library: ProjectLibrary, activeId: string, signal: AbortSignal) {
  const { projects } = await library.restore();
  const sources: ProjectHistory[] = [];
  let incomplete = false;
  for (const project of projects) {
    if (signal.aborted) break;
    if (project.id === activeId || project.deletedAt) continue;
    const storage = library.storage(project);
    try {
      const result = await readHistory(storage, signal);
      sources.push({ name: project.name, entries: result.entries });
      incomplete ||= result.incomplete;
    } catch {
      // One unreadable project should not hide history from the others.
      incomplete = true;
    } finally {
      storage.dispose();
    }
  }
  return { sources, incomplete };
}

export function useProjectHistory(nodes: AppNode[], workspace?: HistoryWorkspace) {
  const library = workspace?.library;
  const activeId = workspace?.project.id;
  const name = workspace?.project.name;
  const [saved, setSaved] = useState<{ sources: ProjectHistory[]; incomplete: boolean }>();
  useEffect(() => {
    if (!library || !activeId) return;
    const controller = new AbortController();
    const { signal } = controller;
    void otherProjects(library, activeId, signal).then(result => {
      if (!signal.aborted) setSaved(result);
    }, () => {
      if (!signal.aborted) setSaved({ sources: [], incomplete: true });
    });
    return () => controller.abort();
  }, [library, activeId]);

  const entries = useMemo(() => {
    const current = generationHistory(nodes);
    return name ? mergeHistory([{ name, entries: current }, ...(saved?.sources ?? [])]) : current;
  }, [nodes, name, saved]);
  return { entries, loading: Boolean(library && !saved), incomplete: saved?.incomplete };
}
