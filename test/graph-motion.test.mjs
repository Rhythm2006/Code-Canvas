import test from 'node:test'
import assert from 'node:assert/strict'
import { layout } from '../src/main/graph.mjs'
import { edgeOffsets, edgePath, fitGraph, nodeRadius, visibleLabels, zoomAt } from '../src/renderer/src/lib/graph-geometry.mjs'

test('the force layout is deterministic and respects pins at every animation sample', () => {
  const ids = Array.from({ length: 40 }, (_, i) => 'item' + i)
  const links = ids.slice(1).map(target => ({ source: ids[0], target }))
  const pins = { item3: { x: -110, y: 258 } }
  const frames = []
  const result = layout(ids, links, pins, frames)
  assert.deepEqual(result, layout(ids, links, pins))
  assert.ok(frames.length > 1)
  for (const f of frames) {
    assert.equal(f.length, 2 * ids.length)
    assert.ok(f.every(Number.isFinite))
    assert.equal(f[6], -110)
    assert.equal(f[7], 258)
  }
  assert.notDeepEqual(frames[0], frames.at(-1))
  assert.ok(nodeRadius(39) > nodeRadius(1) * 2)
})

test('pointer zoom keeps the same anchor even at the scale limits', () => {
  const view = fitGraph([{ x: -100, y: -200 }, { x: 50, y: 0 }], 740, 440)
  for (const factor of [0.001, 0.5, 1.31, 200]) {
    const next = zoomAt(view, factor, 95, 24)
    assert.ok(Math.abs((95 - view.x) / view.k - (95 - next.x) / next.k) < 1e-8)
    assert.ok(Math.abs((24 - view.y) / view.k - (24 - next.y) / next.k) < 1e-8)
    assert.ok(next.k >= .035 && next.k <= 4)
  }
})

test('parallel and reciprocal edges stay separate and tolerate coincident pins', () => {
  const a = { x: 0, y: 0, r: 5 }, b = { x: 100, y: 0, r: 12 }
  const link = { source: 'a', target: 'b' }
  const offsets = edgeOffsets([link, link, { source: 'b', target: 'a' }])
  assert.equal(new Set([offsets[0], offsets[1], -offsets[2]]).size, 3)
  assert.equal(edgePath(a, b, 0), 'M5 0L87 0')
  assert.doesNotMatch(edgePath(a, a, 0), /NaN|Infinity/)
})

test('zoom reveals overlapping labels in priority order', () => {
  const nodes = [0, 68, 200].map((x, id) => ({ id, x, y: 0, r: 5, label: 'sample.ts' }))
  assert.deepEqual([...visibleLabels(nodes, .8, 12)], [0, 2])
  assert.deepEqual([...visibleLabels(nodes, 2, 14)], [0, 1, 2])
})
