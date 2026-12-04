import assert from 'node:assert/strict';
import test from 'node:test';
import { addNodeEntries, type AddNodeType } from '../components/add-node-menu/addNodeEntries.ts';
import { createLibraryNode, libraryNodeFactories } from '../components/libraryCatalog.ts';
import { workflowSnapshot } from '../persistence/workflowStorage.ts';
import { canConnect, imageInputHandles } from './connectionRules.ts';
import { choiceConnection, portChoices } from './connectionRecommendations.ts';
import { duplicateNodes } from './duplicateNodes.ts';
import { isModelNode } from './executionGraph.ts';
import { isMentionTargetHandle } from './promptMentions.ts';
import { canvasOutputHandle } from './router.ts';
import type { AppNode, CanvasGroup, FileAsset } from './types.ts';

test('every addNodeEntries type has a typed library factory that produces a valid anchored node', () => {
  const menuTypes = addNodeEntries.map(entry => entry.type);
  const factoryKeys = Object.keys(libraryNodeFactories).sort();
  assert.deepEqual([...menuTypes].sort(), factoryKeys);

  for (const type of menuTypes) {
    const node = createLibraryNode(type, { x: 100, y: 200 });
    assert.ok(node, `createLibraryNode("${type}") must return a node`);
    assert.ok(node.id.length > 0);
    assert.deepEqual(node.origin, [0.5, 0], `${type} node must keep top-center anchor`);
    if (node.type === 'sunburst') {
      assert.ok(node.data.composer, 'image node must initialize composer');
    } else {
      assert.ok(typeof node.data.label === 'string' && node.data.label.length > 0, `${type} node must have a default label`);
    }

    // Must cleanly round-trip through persistence snapshot serialization.
    const stored = workflowSnapshot({ nodes: [node], edges: [], viewport: { x: 0, y: 0, zoom: 1 }, colorMode: 'dark' });
    const roundTripped = JSON.parse(JSON.stringify(stored)) as typeof stored;
    assert.equal(roundTripped.nodes.length, 1);
    assert.equal(roundTripped.nodes[0].type, node.type);
  }
});

test('every creatable node preserves lock semantics across drag duplication, connections, and port recommendations', () => {
  const origin = { x: 0, y: 0 };
  const types: AddNodeType[] = addNodeEntries.map(entry => entry.type);

  for (const type of types) {
    const unlocked = createLibraryNode(type, origin);
    assert.ok(unlocked);
    const unlockedDup = duplicateNodes([unlocked], [], [unlocked.id], () => 'copy-1', 'drag');
    assert.equal(unlockedDup.nodes.length, 1, `unlocked ${type} node must be drag-duplicable`);
    assert.notEqual(unlockedDup.nodes[0].id, unlocked.id);

    const locked: AppNode = { ...unlocked, data: { ...unlocked.data, locked: true } } as AppNode;
    const lockedDup = duplicateNodes([locked], [], [locked.id], () => 'copy-2', 'drag');
    assert.equal(lockedDup.nodes.length, 0, `locked ${type} node must not drag-duplicate`);

    const outputHandle = canvasOutputHandle(locked) ?? (locked.type === 'batch' ? 'batch' : locked.type === 'router' ? 'out' : null);
    if (outputHandle) {
      assert.deepEqual(portChoices({ direction: 'source', handleId: outputHandle }, locked), []);
    }
    const peer = createLibraryNode('image', { x: 400, y: 0 });
    assert.equal(canConnect({ source: locked.id, sourceHandle: outputHandle, target: peer.id, targetHandle: 'image-0' }, [locked, peer], []), false);
    assert.equal(canConnect({ source: peer.id, sourceHandle: 'result', target: locked.id, targetHandle: 'image-0' }, [peer, locked], []), false);
  }
});

test('canonical port IDs, self-loop blocking, cycle blocking, and portChoices <-> canConnect agreement', () => {
  const imageA = createLibraryNode('image', { x: 0, y: 0 });
  const imageB = createLibraryNode('image', { x: 500, y: 0 });
  const textA = createLibraryNode('text', { x: 0, y: 500 });
  const videoA = createLibraryNode('video', { x: 500, y: 500 });
  const audioA = createLibraryNode('audio', { x: 0, y: 1000 });
  const batchA = createLibraryNode('batch', { x: 500, y: 1000 });
  const routerA = createLibraryNode('router', { x: 1000, y: 0 });
  const exportA = createLibraryNode('export', { x: 1000, y: 500 });
  const groupA: CanvasGroup = { id: 'group-1', type: 'canvas-group', position: { x: 0, y: 0 }, data: { label: 'Field' } };

  const allNodes: AppNode[] = [imageA, imageB, textA, videoA, audioA, batchA, routerA, exportA, groupA];

  // Canonical output handles
  assert.equal(canvasOutputHandle(imageA), 'result');
  assert.equal(canvasOutputHandle(textA), 'text');
  assert.equal(canvasOutputHandle(videoA), 'video');
  assert.equal(canvasOutputHandle(audioA), 'audio');
  assert.equal(canvasOutputHandle(exportA), undefined);
  assert.equal(canvasOutputHandle(groupA), undefined);
  assert.equal(imageInputHandles.length, 16);
  assert.equal(imageInputHandles[0], 'image-0');
  assert.equal(imageInputHandles[15], 'image-15');

  // Self-connections must always fail
  assert.equal(canConnect({ source: imageA.id, sourceHandle: 'result', target: imageA.id, targetHandle: 'image-0' }, allNodes, []), false);
  assert.equal(canConnect({ source: textA.id, sourceHandle: 'text', target: textA.id, targetHandle: 'text' }, allNodes, []), false);
  assert.equal(canConnect({ source: routerA.id, sourceHandle: 'out', target: routerA.id, targetHandle: 'in' }, allNodes, []), false);

  // Cycle must be rejected
  const abEdge = { id: 'e-ab', source: imageA.id, sourceHandle: 'result', target: imageB.id, targetHandle: 'image-0' };
  assert.equal(canConnect(abEdge, allNodes, []), true);
  assert.equal(canConnect({ source: imageB.id, sourceHandle: 'result', target: imageA.id, targetHandle: 'image-0' }, allNodes, [abEdge]), false);

  // Every port recommendation must produce a connection accepted by canConnect
  const probes: Array<{ node: AppNode; direction: 'source' | 'target'; handleId: string }> = [
    { node: imageA, direction: 'source', handleId: 'result' },
    { node: imageA, direction: 'target', handleId: 'prompt' },
    { node: imageA, direction: 'target', handleId: 'image-0' },
    { node: textA, direction: 'source', handleId: 'text' },
    { node: textA, direction: 'target', handleId: 'text' },
    { node: textA, direction: 'target', handleId: 'image-0' },
    { node: videoA, direction: 'source', handleId: 'video' },
    { node: videoA, direction: 'target', handleId: 'prompt' },
    { node: audioA, direction: 'source', handleId: 'audio' },
    { node: audioA, direction: 'target', handleId: 'prompt' },
    { node: batchA, direction: 'source', handleId: 'batch' },
    { node: batchA, direction: 'target', handleId: 'item-0' },
    { node: routerA, direction: 'source', handleId: 'out' },
    { node: routerA, direction: 'target', handleId: 'in' },
    { node: exportA, direction: 'target', handleId: 'image-0' },
  ];

  for (const probe of probes) {
    const choices = portChoices({ direction: probe.direction, handleId: probe.handleId }, probe.node, [], [probe.node]);
    assert.ok(choices.length > 0, `expected portChoices for ${probe.node.type}:${probe.direction}:${probe.handleId}`);
    for (const choice of choices) {
      const created = createLibraryNode(choice.itemId, { x: 900, y: 900 });
      assert.ok(created);
      const connection = choiceConnection(
        { nodeId: probe.node.id, handleId: probe.handleId, direction: probe.direction, screen: { x: 0, y: 0 }, position: { x: 0, y: 0 } },
        choice,
        created.id,
      );
      assert.equal(
        canConnect(connection, [probe.node, created], []),
        true,
        `portChoices recommendation ${probe.node.type}:${probe.direction}:${probe.handleId} -> ${choice.id} must satisfy canConnect`,
      );
    }
  }
});

test('mention target handles scope video frame slots to video nodes and inpaint nodes remain generative without incoming wires', () => {
  const imageNode = createLibraryNode('image', { x: 0, y: 0 });
  const textNode = createLibraryNode('text', { x: 200, y: 0 });
  const videoNode = createLibraryNode('video', { x: 400, y: 0 });

  assert.equal(isMentionTargetHandle(imageNode, 'image-0'), true);
  assert.equal(isMentionTargetHandle(textNode, 'image-0'), true);
  assert.equal(isMentionTargetHandle(videoNode, 'first-frame'), true);
  assert.equal(isMentionTargetHandle(videoNode, 'last-frame'), true);
  assert.equal(isMentionTargetHandle(imageNode, 'first-frame'), false);
  assert.equal(isMentionTargetHandle(textNode, 'last-frame'), false);

  const asset: FileAsset = { id: 'a1', name: 'base.png', url: 'blob:base', kind: 'image' };
  const inpaintNode = createLibraryNode('image', { x: 600, y: 0 });
  inpaintNode.data.inpaint = { image: asset, mask: { ...asset, id: 'm1', name: 'mask.png' } };
  assert.equal(isModelNode(inpaintNode), true);
  assert.equal(canConnect({ source: imageNode.id, sourceHandle: 'result', target: inpaintNode.id, targetHandle: 'image-0' }, [imageNode, inpaintNode], []), false);
  assert.equal(canConnect({ source: textNode.id, sourceHandle: 'text', target: inpaintNode.id, targetHandle: 'prompt' }, [textNode, inpaintNode], []), false);
});
