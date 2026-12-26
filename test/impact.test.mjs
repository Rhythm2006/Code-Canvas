import test from 'node:test'
import assert from 'node:assert/strict'
import { analyzeImpact, indexImpact } from '../src/renderer/src/lib/impact.mjs'

const edge = (source, target, kind = 'import') => ({ source, target, kind })

test('reverse impact follows the shortest dependency chain and ignores personal links', () => {
  const graph = analyzeImpact('prices', [
    edge('checkout', 'index'), edge('index', 'prices', 're-export'),
    edge('checkout', 'index', 'require'), edge('checkout', 'other'), edge('other', 'prices'),
    edge('note', 'prices', 'reference'), edge('manual', 'prices', 'manual'),
    edge('app', 'checkout', 'require'), edge('prices', 'currency'),
  ])
  assert.deepEqual(graph.consumers.map(n => n.id), ['index', 'other', 'checkout', 'app'])
  assert.deepEqual(graph.pathToStart('checkout'), ['checkout', 'index', 'prices'])
  assert.deepEqual(graph.pathToStart('note'), [])
  assert.equal(graph.distance.get('app'), 3)
  assert.deepEqual(graph.loop, [])
})

test('cycle trace returns to selection, excludes upstream dependents and terminates', () => {
  const links = [edge('a', 'b'), edge('b', 'c'), edge('c', 'a'), edge('client', 'b')]
  for (const id of ['a', 'b', 'c']) {
    const result = analyzeImpact(id, links)
    assert.equal(result.loop[0], id)
    assert.equal(result.loop.at(-1), id)
    assert.equal(result.loop.length, 4)
    assert.equal(result.cycle.size, 2)
    assert.ok(!result.cycle.has('client'))
    assert.equal(result.consumers.length, 3)
  }
  assert.deepEqual(analyzeImpact('isolated', links).consumers, [])
  assert.deepEqual(analyzeImpact('client', links).loop, [])
})

test('selection counts match the full impact view across cycles and repeated references', () => {
  const index = indexImpact([
    { source:'a', target:'b', kind:'import' },
    { source:'a', target:'b', kind:'require' },
    { source:'b', target:'c', kind:'re-export' },
    { source:'c', target:'a', kind:'import' },
    { source:'d', target:'a', kind:'include' },
    { source:'e', target:'a', kind:'manual' },
    { source:'f', target:'c', kind:'import', typeOnly:true },
  ])
  for (const id of ['a','b','c','d','e','f','missing']) {
    assert.equal(index.count(id), index(id).consumers.length)
  }
  assert.equal(index.count('b'), 3)
})
