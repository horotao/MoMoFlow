import { libraryNodeFactories as create } from '../../src/components/libraryCatalog.ts'
import { candidates, graphError, initialListing } from '../../src/components/technique/model.ts'
import { createImportedCanvasImage } from '../../src/nodes/importCanvasImage.ts'
import { canConnect } from '../../src/nodes/connectionRules.ts'
import { packageTechnique } from '../../src/nodes/technique.ts'
import { createTechniqueSourceGraph } from '../../src/nodes/techniqueSource.ts'
import { inputPort } from '../../src/nodes/techniquePorts.ts'
import { bindings, prepareTechnique, resultColumn } from '../../src/nodes/techniqueRun.ts'

// Adapted from DJ Kim's FLORA Character Lock. Keep the sample's port order.
const portrait = 'Head-and-shoulders portrait, from a little above the crown down to the upper chest. Include the entire hairstyle and chin.'
const body = 'Full length, from head to toe with space above the hair and below both shoes. Straight standing posture, arms resting naturally at the sides, feet on the floor.'
const identity = 'Preserve the subject’s identity, facial proportions, skin tone, hair color, cut and texture, eyewear, accessories, outfit, patterns and material details. Keep the original visual medium. Single subject on seamless white, soft neutral studio lighting. Upright eye-level camera, natural perspective. No props, text, collage or border.'
function front(crop) {
  return 'Create a clean front-facing studio reference of the same character. Face and shoulders square to the lens, head level. Remove handheld items, keep wearable accessories. ' + crop + ' ' + identity
}
const views = {
  45: 'Front three-quarter view at 45 degrees. The nose points diagonally toward screen right. Both eyes are visible and the far cheek is foreshortened.',
  90: 'Exact side profile at 90 degrees facing screen right. Only the near eye is visible. Nose in profile against white, shoulders seen edge-on.',
  180: 'Direct rear view at 180 degrees. Show the back of the head, hair and clothing. No visible face or glance over the shoulder.',
}
function orbit(crop, angle) {
  return views[angle] + ' Move the photographer around the same stationary character. Keep the head, shoulders and torso aligned in one direction. Match the reference pose and subject scale. Keep the photograph upright without tilting the frame. ' + crop + ' ' + identity
}
export const steps = [
  ['portrait', '正面头像', 'character', front(portrait)],
  ['angle1', '头像 · 90°', 'portrait', orbit(portrait, 90)],
  ['angle2', '头像 · 45°', 'portrait', orbit(portrait, 45)],
  ['angle3', '头像 · 180°', 'portrait', orbit(portrait, 180)],
  ['body', '正面全身', 'character', front(body)],
  ['angle4', '全身 · 180°', 'body', orbit(body, 180)],
  ['angle5', '全身 · 90°', 'body', orbit(body, 90)],
  ['angle6', '全身 · 45°', 'body', orbit(body, 45)],
]
const wire = (source, target, targetHandle, sourceHandle = 'result') =>
  ({ id: crypto.randomUUID(), source: source.id, target: target.id, sourceHandle, targetHandle })

export function characterLock(media, viewport) {
  const reference = { ...media.character, name: '角色参考图' }
  const images = { character: createImportedCanvasImage(reference, { x: 0, y: 1780 }) }
  const nodes = [images.character], edges = []
  const finished = steps.every(([key]) => media[key])
  const outputs = []
  for (const [i, [key, label, parent, prompt]] of steps.entries()) {
    const full = i >= 4
    const base = parent === 'character'
    // Leave a clear lane from each front view to the three connected angles.
    const row = [1, 0, 2, 3, 2, 0, 1, 3][i]
    const y = full ? 2100 + row * 620 : row * 510
    const text = create.text({ x: base ? 0 : 900, y: y + (full ? 64 : 0) })
    text.data.label = '提示词 · ' + label
    text.data.textComposer.prompt = prompt
    const image = create.image({ x: base ? 900 : 1800, y })
    const data = image.data
    delete data.channelModel
    Object.assign(data, { label, provider: 'openai', variant: 'Sunburst', size: full ? '1152x1536' : '1024x1024',
      resolution: '1K', quality: 'medium', outputFormat: 'png' })
    data.composer = { prompt: '', quantity: 1, ratio: full ? '3:4' : '1:1',
      selection: { modelIds: ['gpt-image-2-6'], autoSelect: false, multiple: false } }
    if (media[key]) {
      data.results = [{ ...media[key], name: label }]
      data.activeResultId = media[key].id
    }
    nodes.push(text, image)
    edges.push(wire(text, image, 'prompt', 'text'), wire(images[parent], image, 'image-0'))
    images[key] = image
    if (!base) outputs.push(image)
  }
  for (const n of nodes) n.selected = false
  for (const [i, e] of edges.entries()) {
    if (!canConnect(e, nodes, edges.slice(0, i))) throw Error('无效连线 ' + e.targetHandle)
  }
  const graph = candidates(nodes, edges)
  const input = graph.inputs.find(s => s.id === images.character.id)
  input.description = '上传一张看得清五官和服装的角色图。'
  const slots = outputs.map((image, i) => {
    const slot = graph.outputs.find(s => s.id === image.id)
    if (finished && !slot) throw Error('缺少输出 ' + image.data.label)
    return { ...(slot ?? input), id: image.id, presets: slot?.presets ?? [],
      name: 'Angle ' + (i + 1) + ' · ' + image.data.label, description: image.data.label }
  })
  if (finished) {
    const error = graphError(graph, [input], slots, nodes)
    if (error) throw Error(error)
  }
  const listing = { ...initialListing, name: 'Character Lock', description: '一张角色图，生成三个头像角度和三个全身角度。改编自 FLORA · DJ Kim。',
    cover: (media.angle1 ?? reference).url, coverOutput: finished ? slots[0].id : '' }
  const id = crypto.randomUUID()
  const data = packageTechnique(listing, [input], slots, nodes, edges, id)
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
