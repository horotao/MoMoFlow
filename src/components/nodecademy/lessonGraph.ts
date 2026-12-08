import type { Edge, XYPosition } from '@xyflow/react';
import { createLibraryNode } from '../libraryCatalog.ts';
import { changeComposerSettings } from '../../nodes/imageComposerSettings.ts';
import { createImportedCanvasImage } from '../../nodes/importCanvasImage.ts';
import { isCanvasImageNode, isCanvasTextNode, type AppNode, type FileAsset } from '../../nodes/types.ts';
import { omit } from '../../lib/omit.ts';
import { lessons, photo, updateLessonPrompt, type Lesson, type LessonNode, type Progress } from './lessons.ts';

export const lessonId = (session: string, index: number) => 'lesson-' + session + '-' + index;
const dimensions: Record<string, [number, number]> = {
  bridge: [1600, 1600], field: [1194, 1600], reference: [1280, 1600], target: [1091, 1600], result: [1073, 1600],
};
function asset(item: LessonNode, id: string): FileAsset {
  const [width, height] = dimensions[item.output] ?? dimensions.field;
  return { id: id + '-asset', name: item.name, kind: 'image', url: photo(item.output), width, height, mimeType: 'image/jpeg' };
}

export function lessonGraph(course: Lesson, progress: Progress, session: string, origin: XYPosition) {
  const id = (index: number) => lessonId(session, index);
  const edges: Edge[] = [];
  const nodes = course.nodes.slice(0, course.steps[progress.reached].node + 1).map((item, index): AppNode => {
    const position = { x: origin.x + item.x, y: origin.y + item.y };
    const complete = course.steps.some((s, i) => s.node === index && s.run && (progress.finished || i < progress.reached));
    let images = 0;
    for (const source of item.inputs ?? []) {
      const text = course.nodes[source].kind === 'text';
      edges.push({ id: id(source) + '-' + index, source: id(source), target: id(index),
        sourceHandle: text ? 'text' : 'result', targetHandle: text ? (item.kind === 'text' ? 'text' : 'prompt') : 'image-' + images++ });
    }
    const common = { id: id(index), selected: index === course.steps[progress.step].node };
    const label = item.name;
    if (item.kind === 'text') {
      const node = createLibraryNode('text', position);
      return { ...node, ...common, data: { ...node.data, label, lessonPreset: true, text: complete ? item.output : '',
        textComposer: { ...node.data.textComposer, prompt: item.prompt ?? '' } } };
    }
    const image = asset(item, id(index));
    if (item.kind === 'asset') {
      const node = createImportedCanvasImage(image, position);
      return { ...node, ...common };
    }
    const node = createLibraryNode('image', position);
    return { ...node, ...common, data: { ...node.data, label, lessonPreset: { width: image.width!, height: image.height! },
      ...changeComposerSettings(node.data, { prompt: item.prompt ?? '', quantity: 1,
        ratio: item.output === 'bridge' ? '1:1' : item.output === 'field' ? '3:4' : '2:3' }),
      results: complete ? [image] : [], activeResultId: complete ? image.id : undefined } };
  });
  return { nodes: progress.finished ? nodes.map(releasePreset) : nodes, edges };
}

function releasePreset(node: AppNode): AppNode {
  if (isCanvasTextNode(node) && node.data.lessonPreset) return { ...node, data: omit(node.data, ['lessonPreset']) };
  if (isCanvasImageNode(node) && node.data.lessonPreset) return { ...node, data: omit(node.data, ['lessonPreset']) };
  return node;
}

const sessionOf = (id: string) => /^lesson-([a-f0-9-]{36})-\d+$/.exec(id)?.[1];

// Older projects kept the marker after completion. Match the exact session,
// including earlier completed attempts, without unlocking a paused lesson.
export function restoreCompletedLessons(nodes: AppNode[], records: Record<string, Progress>): AppNode[] {
  const completed = new Set<string>();
  for (const course of lessons) {
    const record = records[course.id];
    if (!record?.done) continue;
    if (record.finished && record.session) completed.add(record.session);
    const last = course.steps[course.steps.length - 1].node;
    for (const node of nodes) {
      if (!isCanvasImageNode(node) || !node.data.lessonPreset) continue;
      const session = sessionOf(node.id);
      if (!session || session === record.session || node.id !== lessonId(session, last)) continue;
      if (node.data.results?.some(result => result.url === photo(course.cover))) completed.add(session);
    }
  }
  return nodes.map(node => {
    const session = sessionOf(node.id);
    if (!session) return node;
    if (isCanvasTextNode(node) && !node.data.textHistory?.length && !node.data.textGeneration) {
      const text = updateLessonPrompt(node.data.text);
      if (text !== node.data.text) node = { ...node, data: { ...node.data, text } };
    }
    if (isCanvasImageNode(node) && node.data.imageSource !== 'imported') {
      const prompt = updateLessonPrompt(node.data.composer.prompt);
      if (prompt !== node.data.composer.prompt)
        node = { ...node, data: { ...node.data, composer: { ...node.data.composer, prompt } } };
    }
    // Early lessons stored the displayed ratio without updating the request size.
    // An explicit ratio edit in the regular composer already clears this flag.
    if (isCanvasImageNode(node) && node.data.imageSource !== 'imported' && node.data.composer.followReferenceRatio === false) {
      const patch = changeComposerSettings(node.data, { ratio: node.data.composer.ratio });
      node = { ...node, data: { ...node.data, ...patch } };
    }
    return completed.has(session) ? releasePreset(node) : node;
  });
}

// Preserve user positions, unrelated nodes, and completed outputs when revisiting a step.
export function mergeLessonNodes(current: AppNode[], additions: AppNode[]): AppNode[] {
  const pending = new Map(additions.map(node => [node.id, node]));
  const nodes = current.map(node => {
    const next = pending.get(node.id);
    pending.delete(node.id);
    const selected = Boolean(next?.selected);
    if (next && (isCanvasTextNode(next) || isCanvasImageNode(next)) && !next.data.lessonPreset) node = releasePreset(node);
    if (next && isCanvasTextNode(next) && isCanvasTextNode(node) && next.data.text && !node.data.text)
      return { ...node, selected, data: { ...node.data, text: next.data.text } };
    if (next && isCanvasImageNode(next) && isCanvasImageNode(node) && next.data.results?.length && !node.data.results?.length)
      return { ...node, selected, data: { ...node.data, results: next.data.results, activeResultId: next.data.activeResultId } };
    return Boolean(node.selected) === selected ? node : { ...node, selected };
  });
  return [...nodes, ...pending.values()];
}
