import assert from 'node:assert/strict';
import test from 'node:test';
import { libraryNodeFactories as create } from '../components/libraryCatalog.ts';
import { candidates, initialListing } from '../components/technique/model.ts';
import { sameWorkflowSnapshot } from '../persistence/sameWorkflowSnapshot.ts';
import { workflowSnapshot } from '../persistence/workflowStorage.ts';
import { techniqueSourceAssetUrls } from './assetResources.ts';
import {
  isTechnique,
  mapTechniqueSourceMedia,
  packageTechnique,
  type CanvasTechnique,
} from './technique.ts';
import { inputPort, outputPort, resultAnchor } from './techniquePorts.ts';
import {
  applyTechniqueUpdate,
  createTechniqueSourceGraph,
  hydrateTechniqueDraft,
  pruneTechniqueSources,
} from './techniqueSource.ts';

const pos = { x: 0, y: 0 };

function makeWorkflow() {
  const promptNode = create.text(pos);
  promptNode.data.label = '提示词';
  promptNode.data.textComposer.prompt = '初始提示词';
  const refNode = create.image(pos);
  refNode.data.label = '参考图';
  refNode.data.results = [{ id: 'ref-1', kind: 'image', name: 'ref', url: 'blob:ref-1' }];
  const outNode = create.image(pos);
  outNode.data.label = '法线图';
  outNode.data.results = [{ id: 'out-1', kind: 'image', name: 'out', url: 'blob:out-1' }];
  const unrelated = create.text({ x: 800, y: 0 });
  unrelated.data.textComposer.prompt = '无关节点';
  const edges = [
    { id: 'e-text', source: promptNode.id, sourceHandle: 'text', target: outNode.id, targetHandle: 'prompt' },
    { id: 'e-img', source: refNode.id, sourceHandle: 'result', target: outNode.id, targetHandle: 'image-0' },
  ];
  return { promptNode, refNode, outNode, unrelated, nodes: [promptNode, refNode, outNode, unrelated], edges };
}

test('createTechniqueSourceGraph captures packaged source nodes and stays isolated from mutations', () => {
  const { promptNode, refNode, outNode, nodes, edges } = makeWorkflow();
  const graph = candidates(nodes, edges);
  const inputs = [graph.inputs[0]];
  const outputs = [graph.outputs[0]];
  const data = packageTechnique(
    { ...initialListing, name: ' 参考图转法线图 ', description: '描述', cover: 'blob:cover-1', fill: true },
    inputs,
    outputs,
    nodes,
    edges,
    'tech-1'
  );
  const source = createTechniqueSourceGraph('src-1', 'tech-1', data);
  assert.equal(source.name, '参考图转法线图');
  assert.equal(source.techniqueId, 'tech-1');
  assert.deepEqual(source.nodeIds, [promptNode.id, refNode.id, outNode.id]);
  assert.deepEqual(techniqueSourceAssetUrls([source]), new Set(['blob:cover-1', 'blob:out-1']));

  data.inputs[0].name = '已修改';
  assert.notEqual(source.inputs[0].name, '已修改');

  const remapped = mapTechniqueSourceMedia(source, (asset) => ({ ...asset, url: asset.url + '#mapped' }));
  assert.equal(remapped.listing.cover, 'blob:cover-1#mapped');
  assert.equal(remapped.outputs[0].presets[0], 'blob:out-1#mapped');
});

test('hydrateTechniqueDraft syncs live canvas edits while keeping custom metadata and dropping stale slots', () => {
  const { promptNode, refNode, outNode, nodes, edges } = makeWorkflow();
  const initialGraph = candidates(nodes, edges);
  const promptSlot = {
    ...initialGraph.inputs.find((s) => s.id === promptNode.id)!,
    name: '自定义提示词名',
    description: '输入想要的效果',
    optional: true,
    presets: ['初始提示词', '额外示例'],
  };
  const refSlot = {
    ...initialGraph.inputs.find((s) => s.id === refNode.id)!,
    name: '参考原图',
    placeholder: '上传参考图',
    optional: false,
  };
  const outSlot = {
    ...initialGraph.outputs[0],
    name: '法线输出',
    description: '生成结果',
    enabled: ['宽高比', '不存在的参数'],
  };
  const data = packageTechnique(
    { ...initialListing, name: '法线技法', description: '旧说明', coverOutput: outNode.id },
    [promptSlot, refSlot],
    [outSlot],
    nodes,
    edges,
    'tech-1'
  );
  const source = createTechniqueSourceGraph('src-1', 'tech-1', data);

  // Edit the prompt and regenerate the output image on the canvas, then delete the reference image node.
  promptNode.data.textComposer.prompt = '更新后的提示词';
  outNode.data.results = [{ id: 'out-2', kind: 'image', name: 'out2', url: 'blob:out-2' }];
  const editedNodes = [promptNode, outNode];
  const editedEdges = [edges[0]];
  const liveGraph = candidates(editedNodes, editedEdges);

  const draft = hydrateTechniqueDraft(source, liveGraph);
  assert.equal(draft.listing.name, '法线技法');
  assert.equal(draft.listing.description, '旧说明');
  assert.equal(draft.listing.coverOutput, outNode.id);
  assert.equal(draft.inputs.length, 1);
  assert.equal(draft.inputs[0].id, promptNode.id);
  assert.equal(draft.inputs[0].name, '自定义提示词名');
  assert.equal(draft.inputs[0].description, '输入想要的效果');
  // Since refNode was removed, promptNode is now the sole source and cannot remain optional.
  assert.equal(draft.inputs[0].optional, false);
  assert.deepEqual(draft.inputs[0].presets, ['更新后的提示词', '额外示例']);
  assert.equal(draft.outputs.length, 1);
  assert.equal(draft.outputs[0].name, '法线输出');
  assert.deepEqual(draft.outputs[0].presets, ['blob:out-2']);
  assert.deepEqual(draft.outputs[0].enabled, ['宽高比']);
});

test('applyTechniqueUpdate syncs all linked technique nodes, preserves locks, and prunes obsolete wires', () => {
  const { promptNode, refNode, nodes, edges } = makeWorkflow();
  const graph = candidates(nodes, edges);
  const promptSlot = graph.inputs.find((s) => s.id === promptNode.id)!;
  const refSlot = graph.inputs.find((s) => s.id === refNode.id)!;
  const outSlot = graph.outputs[0];

  const v1 = packageTechnique(
    { ...initialListing, name: '旧技法' },
    [promptSlot, refSlot],
    [outSlot],
    nodes,
    edges,
    'tech-shared'
  );
  const other = packageTechnique({ ...initialListing, name: '其他技法' }, [promptSlot], [outSlot], nodes, edges, 'tech-other');

  const techA: CanvasTechnique = { id: 'tech-node-a', type: 'technique', position: { x: 100, y: 200 }, data: v1 };
  const techB: CanvasTechnique = {
    id: 'tech-node-b',
    type: 'technique',
    position: { x: 600, y: 200 },
    data: { ...structuredClone(v1), locked: true },
  };
  const techOther: CanvasTechnique = { id: 'tech-node-other', type: 'technique', position: { x: 1100, y: 200 }, data: other };
  const externalText = create.text(pos);
  const externalImg = create.image(pos);
  const resultImg = create.image(pos);

  const canvasNodes = [...nodes, techA, techB, techOther, externalText, externalImg, resultImg];
  const canvasEdges = [
    ...edges,
    { id: 'wire-keep-text', source: externalText.id, sourceHandle: 'text', target: techA.id, targetHandle: inputPort(promptSlot) },
    { id: 'wire-drop-img', source: externalImg.id, sourceHandle: 'result', target: techA.id, targetHandle: inputPort(refSlot) },
    { id: 'wire-keep-out', source: techA.id, sourceHandle: outputPort(outSlot), target: resultImg.id, targetHandle: resultAnchor(outSlot) },
  ];

  // Update v2: rename technique and drop refSlot input.
  const v2 = packageTechnique({ ...initialListing, name: '新技法' }, [promptSlot], [outSlot], nodes, edges, 'tech-shared');
  const updated = applyTechniqueUpdate(canvasNodes, canvasEdges, 'tech-shared', v2);

  assert.deepEqual(updated.updatedIds, ['tech-node-a', 'tech-node-b']);
  const nextA = updated.nodes.find((n) => n.id === 'tech-node-a')!;
  const nextB = updated.nodes.find((n) => n.id === 'tech-node-b')!;
  const nextOther = updated.nodes.find((n) => n.id === 'tech-node-other')!;
  assert.ok(isTechnique(nextA) && isTechnique(nextB) && isTechnique(nextOther));
  assert.equal(nextA.data.label, '新技法');
  assert.equal(nextB.data.label, '新技法');
  assert.equal(nextB.data.locked, true);
  assert.deepEqual(nextA.position, { x: 100, y: 200 });
  assert.equal(nextOther.data.label, '其他技法');
  assert.notStrictEqual(nextA.data, nextB.data);

  assert.ok(updated.edges.some((e) => e.id === 'wire-keep-text'));
  assert.ok(updated.edges.some((e) => e.id === 'wire-keep-out'));
  assert.equal(updated.edges.some((e) => e.id === 'wire-drop-img'), false);
});

test('workflowSnapshot and sameWorkflowSnapshot track and prune techniqueSources cleanly', () => {
  const { promptNode, outNode, nodes, edges } = makeWorkflow();
  const graph = candidates(nodes, edges);
  const data = packageTechnique({ ...initialListing, name: '持久化技法' }, [graph.inputs[0]], [graph.outputs[0]], nodes, edges, 'tech-p');
  const source = createTechniqueSourceGraph('src-p', 'tech-p', data);

  const withoutSources = workflowSnapshot({ nodes, edges, viewport: { x: 0, y: 0, zoom: 1 }, colorMode: 'dark' });
  const withEmptySources = workflowSnapshot({ nodes, edges, viewport: { x: 0, y: 0, zoom: 1 }, colorMode: 'dark', techniqueSources: [] });
  const withSources = workflowSnapshot({ nodes, edges, viewport: { x: 0, y: 0, zoom: 1 }, colorMode: 'dark', techniqueSources: [source] });

  assert.equal('techniqueSources' in withoutSources, false);
  assert.equal('techniqueSources' in withEmptySources, false);
  assert.equal(sameWorkflowSnapshot(withoutSources, withEmptySources), true);
  assert.equal(sameWorkflowSnapshot(withoutSources, withSources), false);
  assert.equal(withSources.techniqueSources?.length, 1);

  const prunedPartial = pruneTechniqueSources([source], [promptNode, outNode]);
  assert.deepEqual(prunedPartial[0].nodeIds, [promptNode.id, outNode.id]);

  const prunedEmpty = workflowSnapshot({ nodes: [], edges: [], viewport: { x: 0, y: 0, zoom: 1 }, colorMode: 'dark', techniqueSources: [source] });
  assert.equal('techniqueSources' in prunedEmpty, false);
});
