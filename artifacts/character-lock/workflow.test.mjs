import assert from 'node:assert/strict'
import test from 'node:test'
import { characterLock, steps } from './workflow.mjs'
import { prepareModel } from '../../src/nodes/executionGraph.ts'
import { bindings, outputTargets, prepareTechnique, resultColumn } from '../../src/nodes/techniqueRun.ts'
import { hydrateTechniqueDraft } from '../../src/nodes/techniqueSource.ts'
import { candidates } from '../../src/components/technique/model.ts'
import { workflowSnapshot } from '../../src/persistence/workflowStorage.ts'

const asset = id => ({ id, name: id, kind: 'image', url: 'blob:' + id })
const viewport = { x: 0, y: 0, zoom: .5 }
for (const filled of [false, true]) {
  test(filled ? 'Six saved views remain editable and reusable' : 'A new reference starts with no example results', () => {
    const media = { character: asset('character') }
    if (filled) for (const [key] of steps) media[key] = asset(key)
    const { nodes, edges, techniqueSources } = workflowSnapshot(characterLock(media, viewport))
    const tech = nodes.find(n => n.type === 'technique')
    const { data } = tech
    assert.deepEqual([data.graph.nodes.length, data.graph.edges.length, data.inputs.length, data.outputs.length], [17, 16, 1, 6])
    assert.equal(techniqueSources[0].techniqueId, data.techniqueId)
    const input = bindings(tech, nodes, edges)
    assert.equal(input[0].value.url, media.character.url)
    input[0].value = asset('new')
    const { graph, order } = prepareTechnique(data, input)
    assert.equal(order.length, 8)
    for (const [i, id] of order.entries()) {
      const [task] = prepareModel(graph, id, 1)
      const [key, , parent, prompt] = steps[i]
      const request = task.imageRequest
      assert.equal(task.model, 'gpt-image-2.6-sunburst')
      assert.equal(request.provider, 'openai')
      assert.equal(request.size, i < 4 ? '1024x1024' : '1152x1536')
      assert.equal(request.prompt, prompt)
      assert.deepEqual(request.images, [parent === 'character' ? 'blob:new' : 'blob:new-' + parent])
      const node = graph.nodes.find(n => n.id === id)
      node.data.results = [asset('new-' + key)]
      node.data.activeResultId = node.data.results[0].id
    }
    const targets = outputTargets(tech, nodes, edges)
    assert.equal(targets.size, filled ? 6 : 0)
    if (filled) {
      const draft = hydrateTechniqueDraft(techniqueSources[0], candidates(nodes, edges))
      assert.deepEqual(draft.outputs.map(o => o.id), data.outputs.map(o => o.id))
      const next = new Map(data.outputs.map(slot => [slot.id, asset('next-' + slot.id)]))
      const { nodes: added, updates } = resultColumn(tech, next, {}, [], targets)
      assert.equal(added.length, 0)
      assert.equal(updates.size, 6)
      for (const n of updates.values()) assert.equal(n.data.results.length, 2)
    }
  })
}
