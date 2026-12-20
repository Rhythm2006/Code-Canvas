import test from 'node:test'
import assert from 'node:assert/strict'
import { graphPage, pageSize, edgeLimit } from '../src/shared/graph-page.mjs'
import { layout } from '../src/shared/layout.mjs'
import { summarize } from '../src/renderer/src/lib/summary.mjs'
import { analyzeImpact } from '../src/renderer/src/lib/impact.mjs'

const paths = Array.from({ length: 10001 }, (_, i) => 'src/file' + i + '.ts')
const links = paths.slice(1).map((source,i) => ({ source, target: paths[i], kind:'import' }))

test('a long chain and its closing edge retain exact component membership', () => {
  const nodes = paths.map(id => ({ id }))
  assert.deepEqual(summarize({ nodes, links }).cycles, [])
  const back = { source: paths[0], target: paths.at(-1), kind:'import' }
  const summary = summarize({ nodes, links: [...links, back] })
  assert.deepEqual(summary.cycles, [[...paths].sort()])
  assert.equal(analyzeImpact(paths[0], links).distance.get(paths.at(-1)), 10000)
})

test('paging covers the scan exactly once, bounds SVG work and preserves pins', () => {
  const frames = []
  const pin = { x:22, y:47 }
  const nodes = layout(paths, links, { [paths.at(-1)]:pin }, frames)
  assert.equal(frames.length, 0)
  const seen = []
  for (let page = 0; page < Math.ceil(nodes.length / pageSize); page++) {
    const view = graphPage(nodes,links,page)
    const ids = new Set(view.nodes.map(n => n.id))
    assert.ok(view.nodes.length <= pageSize)
    assert.ok(view.links.every(l => ids.has(l.source) && ids.has(l.target)))
    assert.equal(view.links.length, view.nodes.length - 1)
    seen.push(...ids)
  }
  assert.deepEqual(seen, paths)
  const last = graphPage(nodes, links, 999, paths[0], new Set([paths.at(-1)]), true)
  assert.equal(last.index, last.pages - 1)
  assert.equal(last.nodes.at(-1).id, paths[0])
  assert.deepEqual(last.nodes.at(-2), { id: paths.at(-1), ...pin })
  assert.equal(links.length, 10000)
})

test('focused hubs keep edges to subsequent pages and dense clipping favors the selection', () => {
  const nodes = paths.slice(0, 2 * pageSize).map(id => ({ id }))
  const edges = nodes.slice(1).map(n => ({ source:n.id, target:paths[0] }))
  const next = graphPage(nodes, edges, 1, paths[0])
  assert.equal(next.links.length, pageSize)
  assert.equal(next.nodes.length, pageSize + 1)
  const clique = nodes.slice(0,40)
  const dense = clique.flatMap(a => clique.filter(b => a !== b).map(b => ({ source:a.id, target:b.id })))
  const selected = clique.at(-1).id
  const view = graphPage(clique,dense,0,selected)
  assert.equal(view.clipped, dense.length - edgeLimit)
  assert.equal(view.links.length, edgeLimit)
  assert.equal(view.links.filter(l => l.source === selected || l.target === selected).length,78)
})

test('a compact focus centers its selected file and separates the spokes', () => {
  const nodes = paths.slice(0,7).map(id => ({ id }))
  const center = paths[3]
  const page = graphPage(nodes, [], 0, center, new Set(), true)
  assert.deepEqual(page.nodes[3], { id: center, x: 0, y: 0 })
  const angles = page.nodes.filter(n => n.id !== center).map(n => Math.atan2(n.y,n.x))
  assert.equal(new Set(angles).size, 6)
  assert.equal(nodes[3].x, undefined)
})
