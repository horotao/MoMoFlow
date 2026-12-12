import { isCanvasTextNode, isCanvasImageNode, isCanvasAudio, isCanvasVideo } from './types.ts';
import test from 'node:test';
import assert from 'node:assert/strict';
import { libraryNodeFactories as create } from '../components/libraryCatalog.ts';
import { candidates, initialListing } from '../components/technique/model.ts';
import { nodeAssetUrls } from './assetResources.ts';
import { mapAssets, workflowSnapshot } from '../persistence/workflowStorage.ts';
import { isTechnique, packageTechnique, type CanvasTechnique } from './technique.ts';

test('saved technique keeps a separate connected graph, settings, cover and media presets through storage', () => {
  const position = { x: 0, y: 0 };
  const a = create.text(position),
    b = create.image(position),
    unrelated = create.image(position);
  a.data.textComposer!.prompt = 'test';
  b.data.results = [{ kind: 'image', id: 'asset', name: 'image', url: 'blob:result' }];
  const edges = [{ id: 'wire', source: a.id, target: b.id, sourceHandle: 'text', targetHandle: 'prompt' }];
  const nodes = [a, b, unrelated];
  const { inputs, outputs } = candidates(nodes, edges);
  inputs[0].presets.push('blob:this-is-text');
  outputs[0].enabled = ['宽高比'];
  const data = packageTechnique(
    { ...initialListing, name: ' 示例 ', cover: 'blob:cover', fill: true },
    inputs,
    outputs,
    nodes,
    edges
  );
  b.data.results.length = 0;
  outputs[0].enabled.length = 0;
  const saved: CanvasTechnique = { id: 'saved', type: 'technique', position, data };
  assert.deepEqual(nodeAssetUrls([saved]), new Set(['blob:cover', 'blob:result']));
  const snapshot = workflowSnapshot({
    nodes: [saved],
    edges: [],
    viewport: { ...position, zoom: 1 },
    colorMode: 'dark',
  });
  const [restored] = mapAssets(JSON.parse(JSON.stringify(snapshot.nodes)), (asset) => ({
    ...asset,
    url: asset.url + '-restored',
  }));
  assert.ok(isTechnique(restored));
  assert.equal(restored.data.label, '示例');
  assert.equal(restored.data.cover, 'blob:cover-restored');
  assert.equal(restored.data.fill, true);
  assert.deepEqual(
    restored.data.graph.nodes.map((n) => n.id),
    [a.id, b.id]
  );
  assert.deepEqual(restored.data.graph.edges, edges);
  assert.deepEqual(restored.data.outputs[0].enabled, ['宽高比']);
  assert.deepEqual(restored.data.outputs[0].presets, ['blob:result-restored']);
  assert.equal(restored.data.inputs[0].presets[1], 'blob:this-is-text');
  assert.deepEqual(nodeAssetUrls([restored]), new Set(['blob:cover-restored', 'blob:result-restored']));
});

import {
  outputTargets,
  unpackTechnique,
  bindings,
  estimateTechniqueCost,
  prepareTechnique,
  resultColumn,
  material,
  valueOf,
} from './techniqueRun.ts';
import { imageEstimateLabel } from './imageComposerPricing.ts';
import { inputPort, outputPort } from './techniquePorts.ts';
import { canConnect, withoutReplacedInput } from './connectionRules.ts';
import { migrateLegacyImageGraph } from '../persistence/legacyImageMigration.ts';

function recipe() {
  const position = { x: 0, y: 0 },
    a = create.text(position),
    b = create.image(position),
    c = create.image(position),
    d = create.image(position);
  a.data.textComposer.prompt = 'example';
  for (const n of [b, c, d]) n.data.results = [{ kind: 'image', name: 'sample', id: n.id, url: 'blob:example' }];
  const nodes = [a, b, c, d],
    edges = [
      { id: 'a', source: a.id, sourceHandle: 'text', target: b.id, targetHandle: 'prompt' },
      ...[c, d].map((n) => ({ id: n.id, source: b.id, sourceHandle: 'result', target: n.id, targetHandle: 'image-0' })),
    ];
  const { inputs, outputs } = candidates(nodes, edges);
  const data = packageTechnique({ ...initialListing, name: 'two' }, inputs, outputs, nodes, edges);
  const node: CanvasTechnique = { id: 'tech', type: 'technique', position, data };
  const input = material(inputs[0], 'new prompt');
  const wire = {
    id: 'input',
    source: input.id,
    sourceHandle: 'text',
    target: node.id,
    targetHandle: inputPort(inputs[0]),
  };
  return { node, input, wire, a, b, c, d };
}
test('technique ports enforce types, replacement, missing inputs and fresh upstream text', () => {
  const { node, input, wire, a, b, c, d } = recipe();
  assert.ok(canConnect(wire, [node, input], []));
  assert.ok(!canConnect({ ...wire, source: b.id, sourceHandle: 'result' }, [node, b], []));
  assert.ok(!canConnect({ ...wire, targetHandle: 'tech-in-text-missing' }, [node, input], []));
  assert.deepEqual(withoutReplacedInput(wire, [wire]), []);
  assert.throws(() => prepareTechnique(node.data, bindings(node, [node], [])), /请先提供/);
  const plan = prepareTechnique(node.data, bindings(node, [node, input], [wire]));
  assert.deepEqual(plan.order, [b.id, c.id, d.id]);
  assert.equal(valueOf(plan.graph.nodes.find((n) => n.id === a.id)), 'new prompt');
  assert.equal(valueOf(node.data.graph.nodes.find((n) => n.id === a.id)), 'example');
});
test('technique estimates keep OpenAI steps in dollars and APIMart steps in credits', () => {
  const { node, input, wire, b } = recipe();
  for (const step of node.data.graph.nodes) {
    if (!isCanvasImageNode(step)) continue;
    step.data.provider = step.id === b.id ? 'openai' : 'apimart';
    step.data.channelModel = 'gpt-image-2.6-ext';
    step.data.size = step.id === b.id ? '1024x1024' : '1:1';
    step.data.resolution = '1K';
    step.data.quality = 'xhigh';
  }
  const estimate = estimateTechniqueCost(node.data, bindings(node, [node, input], [wire]));
  assert.ok(estimate);
  assert.equal(imageEstimateLabel(estimate, 2), '≈$0.18735 + 0.34 积分');
});
test('independent result nodes retain their wires and order across project migration', () => {
  const { node, input, wire } = recipe();
  const result = resultColumn(
    node,
    new Map(
      node.data.outputs.map(({ id }) => [
        id,
        {
          id,
          kind: 'image' as const,
          name: id,
          url: 'blob:' + id,
          width: 384,
          height: 512,
        },
      ])
    ),
    { x: 0, y: 0, width: 384, height: 262 },
    []
  );
  assert.equal(result.nodes[1].position.y - result.nodes[0].position.y, 604);
  assert.deepEqual(
    result.edges.map((e) => e.sourceHandle),
    node.data.outputs.map(outputPort)
  );
  const edges = [wire, ...result.edges];
  assert.deepEqual(migrateLegacyImageGraph([node, input, ...result.nodes], edges).edges, edges);
  const downstream = create.image({ x: 0, y: 0 });
  assert.ok(
    canConnect(
      { source: result.nodes[0].id, sourceHandle: 'result', target: downstream.id, targetHandle: 'image-0' },
      [...result.nodes, downstream],
      edges
    )
  );
});
test('inline prompts are replaced without mutating the stored example and omitted optional sources are disconnected', () => {
  const { node, b } = recipe();
  const slot = node.data.inputs[0];
  slot.optional = true;
  const prompt = { ...slot, id: 'inline', promptFor: b.id, optional: false };
  node.data.inputs.push(prompt);
  const { graph } = prepareTechnique(node.data, [
    { slot, value: undefined, wire: undefined },
    { slot: prompt, value: 'custom', wire: undefined },
  ]);
  assert.equal(
    graph.edges.some((e) => e.source === slot.id),
    false
  );
  const changed = graph.nodes.find((n) => n.id === b.id) as typeof b;
  assert.equal(changed.data.composer?.prompt, 'custom');
  assert.notEqual(b.data.composer?.prompt, 'custom');
});

test('partial technique output uses its own port, preserves text history and avoids older results', () => {
  const { node } = recipe();
  const slot = node.data.outputs[1];
  slot.kind = 'text';
  const values = new Map([
    [
      slot.id,
      {
        id: 'answer',
        createdAt: 1,
        responseId: 'response',
        prompt: 'new question',
        model: 'gpt-6.2-sol',
        text: 'reply',
      },
    ],
  ]);
  const anchor = { x: 0, y: 0, width: 384, height: 200 };
  const result = resultColumn(node, values, anchor, [{ x: 544, y: -92, width: 384, height: 384 }]);
  assert.equal(result.nodes.length, 1);
  assert.equal(result.edges[0].sourceHandle, outputPort(slot));
  assert.equal(valueOf(result.nodes[0]), 'reply');
  assert.equal(result.nodes[0].position.x, 1152);
  assert.equal(isCanvasTextNode(result.nodes[0]) && result.nodes[0].data.textHistory?.[0].responseId, 'response');
});

test('unpacking keeps the connected input and leaves the saved recipe intact', () => {
  const { node, input, wire, a } = recipe();
  const expanded = unpackTechnique(node.id, node.data, [wire]);
  assert.equal(expanded.nodes.length, 3);
  assert.ok(expanded.edges.some((e) => e.source === input.id && e.targetHandle === 'prompt'));
  assert.ok(node.data.graph.edges.some((e) => e.source === a.id));
});

test('reruns append to the wired result, even after renaming, moving, selecting older history or returning a cached asset', () => {
  const { node } = recipe(),
    anchor = { x: 0, y: 0, width: 384, height: 262 };
  const values = new Map(
    node.data.outputs.map(({ id }) => [
      id,
      { kind: 'image' as const, id, name: id, url: 'blob:' + id, width: 384, height: 384 },
    ])
  );
  const first = resultColumn(node, values, anchor, []);
  const moved = first.nodes[1];
  moved.position = { x: 1300, y: 89 };
  moved.data.label = 'renamed';
  const again = resultColumn(node, values, anchor, [], outputTargets(node, first.nodes, first.edges));
  assert.deepEqual(again.nodes, []);
  assert.deepEqual(again.edges, []);
  assert.equal(again.updates.size, 2);
  const current = again.updates.get(moved.id)!;
  assert.ok(isCanvasImageNode(current) && isCanvasImageNode(moved));
  assert.deepEqual(current.position, moved.position);
  assert.equal(current.data.label, 'renamed');
  assert.equal(moved.data.results?.length, 1);
  assert.equal(current.data.results?.length, 2);
  assert.notEqual(current.data.activeResultId, moved.data.activeResultId);
  assert.equal(current.data.activeResultId, current.data.results?.[1].id);
  current.data.activeResultId = moved.data.activeResultId;
  const third = resultColumn(node, values, anchor, [], outputTargets(node, [...again.updates.values()], first.edges));
  const latest = third.updates.get(moved.id)!;
  assert.ok(isCanvasImageNode(latest));
  assert.equal(latest.data.results?.length, 3);
  assert.equal(latest.data.activeResultId, latest.data.results?.[2].id);
});

test('missing output alone is recreated in its original row with one wire, independent of sibling versions', () => {
  const { node } = recipe(),
    anchor = { x: 0, y: 0, width: 384, height: 262 };
  const values = new Map(
    node.data.outputs.map(({ id }) => [
      id,
      { kind: 'image' as const, id, name: id, url: 'blob:' + id, width: 384, height: 384 },
    ])
  );
  const first = resultColumn(node, values, anchor, []);
  const kept = first.nodes[1],
    rect = { x: kept.position.x - 192, y: kept.position.y, width: 384, height: 384 };
  const again = resultColumn(node, values, anchor, [rect], outputTargets(node, [kept], first.edges), () => rect);
  assert.equal(again.nodes.length, 1);
  assert.equal(again.edges.length, 1);
  assert.deepEqual(again.nodes[0].position, first.nodes[0].position);
  assert.equal(again.edges[0].sourceHandle, first.edges[0].sourceHandle);
  assert.ok(again.updates.has(kept.id));
});

test('text, audio and video reruns use native history and switch to the new version', () => {
  for (const kind of ['text', 'audio', 'video'] as const) {
    const { node } = recipe(),
      anchor = { x: 0, y: 0, width: 384, height: 262 };
    const slot = node.data.outputs[0];
    slot.kind = kind;
    const values = (id: string) =>
      new Map([
        [
          slot.id,
          kind === 'text'
            ? { id, text: id, prompt: 'prompt', model: 'gpt-6.2-sol', responseId: id, createdAt: 1 }
            : { id, kind, name: id, url: 'blob:' + id },
        ],
      ]);
    const first = resultColumn(node, values('old'), anchor, []);
    const next = resultColumn(node, values('new'), anchor, [], outputTargets(node, first.nodes, first.edges));
    const result = next.updates.get(first.nodes[0].id)!;
    assert.equal(next.nodes.length, 0);
    if (isCanvasTextNode(result)) {
      assert.equal(result.data.textHistory?.length, 2);
      assert.equal(valueOf(result), 'new');
    } else if (isCanvasVideo(result)) {
      assert.equal(result.data.batchVideos?.length, 2);
      assert.equal(result.data.asset?.url, 'blob:new');
    } else if (isCanvasAudio(result)) {
      assert.equal(result.data.audioHistory?.length, 2);
      assert.equal(result.data.activeAudioId, result.data.audioHistory?.[1].id);
    } else assert.fail('missing result');
  }
});

test('six outputs match the measured column around occupied nodes and keep their port order', () => {
  const { node } = recipe();
  node.data.outputs = Array.from({ length: 6 }, (_, i) => ({ ...node.data.outputs[0], id: String(i) }));
  const values = new Map(
    node.data.outputs.map(({ id }, i) => [
      id,
      { kind: 'image' as const, id, name: id, url: 'blob:' + id, width: 384, height: i < 3 ? 384 : 514 },
    ])
  );
  const first = resultColumn(node, values, { x: 74, y: 1097, width: 384, height: 262 }, [
    { x: 584, y: 610, width: 384, height: 384 },
  ]);
  assert.deepEqual(
    first.nodes.map((n) => n.position),
    [-288, 188, 664, 1140, 1746, 2352].map((y) => ({ x: 1194, y }))
  );
  assert.deepEqual(
    first.edges.map((e) => e.sourceHandle),
    node.data.outputs.map(outputPort)
  );
});

test('a batch keeps the first new version or a later user selection on each output', () => {
  const { node } = recipe();
  const anchor = { x: 0, y: 0, width: 384, height: 262 };
  const values = new Map(
    node.data.outputs.map((slot) => [
      slot.id,
      { kind: 'image' as const, id: slot.id, name: slot.name, url: 'blob:cached' },
    ])
  );
  const old = resultColumn(node, values, anchor, []);
  const batch = { id: 'new-batch', presented: new Set<string>() };
  const first = resultColumn(node, values, anchor, [], outputTargets(node, old.nodes, old.edges), undefined, batch);
  for (const id of first.updates.keys()) batch.presented.add(id);
  const targets = [...first.updates.values()];
  const viewed = targets[0];
  assert.ok(isCanvasImageNode(viewed));
  viewed.data.activeResultId = viewed.data.results![0].id;
  const second = resultColumn(node, values, anchor, [], outputTargets(node, targets, old.edges), undefined, batch);
  assert.equal(second.edges.length + second.nodes.length, 0);
  for (const [index, item] of [...second.updates.values()].entries()) {
    assert.ok(isCanvasImageNode(item));
    assert.deepEqual(
      item.data.results?.map((result) => result.techniqueBatchId),
      [undefined, 'new-batch', 'new-batch']
    );
    assert.equal(item.data.activeResultId, item.data.results?.[index === 0 ? 0 : 1].id);
  }
});
