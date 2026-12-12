import { characterLockGraph, steps, wire } from '../../src/components/technique/characterLock.ts'
export { steps }
import { createImportedCanvasImage } from '../../src/nodes/importCanvasImage.ts'
import { createTechniqueSourceGraph } from '../../src/nodes/techniqueSource.ts'
import { inputPort } from '../../src/nodes/techniquePorts.ts'
import { bindings, prepareTechnique, resultColumn } from '../../src/nodes/techniqueRun.ts'

export function characterLock(media, viewport) {
  const { data, id, nodes, edges, reference, finished, images, outputs, input } = characterLockGraph(media)
  const source = createTechniqueSourceGraph(crypto.randomUUID(), id, data)
  const tech = { id: crypto.randomUUID(), type: 'technique', data, origin: [0.5, 0], position: { x: 3900, y: 1420 } }
  const external = createImportedCanvasImage(reference, { x: 3170, y: 1360 })
  external.selected = false
  nodes.push(external, tech)
  edges.push(wire(external, tech, inputPort(input)))
  const plan = prepareTechnique(data, bindings(tech, nodes, edges))
  if (plan.order.join() !== steps.map(([key]) => images[key].id).join()) throw Error('执行顺序异常')
  if (finished) {
    const values = new Map(outputs.map(image => [image.id, image.data.results[0]]))
    const results = resultColumn(tech, values, { x: 3708, y: 1420, width: 384, height: 262 }, [])
    results.nodes.forEach((n, i) => { n.position = { x: 4490 + (i % 3) * 476, y: i < 3 ? 1040 : 1520 } })
    nodes.push(...results.nodes)
    edges.push(...results.edges)
  }
  return { nodes, edges, viewport, colorMode: 'dark', techniqueSources: [source] }
}
