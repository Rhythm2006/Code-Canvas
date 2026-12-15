import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdir, mkdtemp, rm, writeFile, symlink, readFile, rename } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { buildGraph } from '../src/main/graph.mjs'
import { readGraphState, editGraph } from '../src/main/graph-store.mjs'

async function project(t, files) {
  const root = await mkdtemp(join(tmpdir(), 'Code Canvas '))
  t.after(() => rm(root, { recursive: true, force: true }))
  for (const [id, content] of Object.entries(files)) {
    const path = join(root, id)
    await mkdir(dirname(path), { recursive: true })
    await writeFile(path, content)
  }
  return root
}

async function scan(root) {
  return buildGraph(root, await readGraphState(root))
}

test('resolves literal imports, re-exports, index files and cycles without executing code', async t => {
  const root = await project(t, {
    'entry.tsx': `import type { User } from './types.js'
      import { helper } from './lib'
      import './lib'
      import 'react'
      import './style.css'
      // require('./ignored')
      const example = "import './ignored'"
      import('./lazy')
      throw new Error('do not execute')`,
    'types.ts': 'export type User = string',
    'lib/index.ts': "export { helper } from '../helper'\nexport * from '../types'",
    'helper.ts': "const item = require('./entry')",
    'lazy.js': "import '../../outside'",
    'ignored.js': '',
    'style.css': '',
    'broken.js': 'export {',
    'node_modules/lib/index.js': '',
    '.sketch/file.md': '',
    'dist/bundle.js': '',
    'image.png': '',
  })
  const { nodes, links, errors } = await scan(root)
  assert.equal(errors, 1)
  assert.equal(nodes.length, 8)
  assert.ok(nodes.every(n => Number.isFinite(n.x) && Number.isFinite(n.y)))
  assert.deepEqual(links.map(l => [l.source, l.kind, l.target].join(' ')).sort(), [
    'entry.tsx import lazy.js', 'entry.tsx import lib/index.ts', 'entry.tsx import style.css',
    'entry.tsx import types.ts', 'helper.ts require entry.tsx',
    'lib/index.ts re-export helper.ts', 'lib/index.ts re-export types.ts',
  ])
})

test('notes, ambiguous wiki links, Python modules and local includes', async t => {
  const root = await project(t, {
    'docs/start.md': '[[Plan#Steps|overview]] [[same]] [code](../lib/main.py) `[[secret]]` [outside](https://example.com)',
    'Plan.md': '[[docs/start]]',
    'one/same.md': '', 'two/same.md': '', 'secret.md': '',
    'lib/main.py': 'from .tools import helper\nimport lib.more',
    'lib/tools.py': '', 'lib/more.py': '',
    'driver.cpp': '#include "lib/driver.h"\n#include <stdio.h>', 'lib/driver.h': '',
  })
  const graph = await scan(root)
  assert.deepEqual(graph.links.map(l => l.target).sort(),
    ['Plan.md', 'docs/start.md', 'lib/driver.h', 'lib/main.py', 'lib/more.py', 'lib/tools.py'])
})

test('read-only scans skip symlinked directories and limit large files', async t => {
  const root = await project(t, { 'big.ts': ' '.repeat(530000), 'main.js': '' })
  const other = await project(t, { 'private.js': '' })
  await symlink(other, join(root, 'linked'), 'junction')
  const graph = await scan(root)
  assert.equal(graph.skipped, 1)
  assert.deepEqual(graph.nodes.map(n => n.id), ['big.ts', 'main.js'])
  await assert.rejects(readFile(join(root, '.sketch/graph.json')), { code: 'ENOENT' })
})

test('manual links and positions survive refresh, follow folder renames and disappear on delete', async t => {
  const root = await project(t, { 'a.ts': '', 'lib/b.md': '' })
  const link = { type: 'link', source: 'a.ts', target: 'lib/b.md' }
  await Promise.all([editGraph(root, link), editGraph(root, link),
    editGraph(root, { type: 'move', source: 'lib/b.md', position: { x: 1, y: 2 } })])
  const graph = await scan(root)
  assert.equal(graph.links.length, 1)
  assert.equal(graph.links[0].kind, 'manual')
  assert.deepEqual(graph.nodes.find(n => n.id === 'lib/b.md'), { id: 'lib/b.md', x: 1, y: 2 })
  await editGraph(root, { type: 'rename', source: 'lib', target: 'notes' })
  const { links, positions } = await readGraphState(root)
  assert.deepEqual(links, [{ source: 'a.ts', target: 'notes/b.md' }])
  assert.deepEqual(positions, { 'notes/b.md': { x: 1, y: 2 } })
  await editGraph(root, { type: 'delete', source: 'notes' })
  assert.deepEqual(await readGraphState(root), { version: 1, links: [], positions: {} })
  await assert.rejects(editGraph(root, { ...link, target: '../escape' }))
})

test('malformed sidecar is never overwritten', async t => {
  const root = await project(t, { '.sketch/graph.json': 'broken' })
  await assert.rejects(editGraph(root, { type: 'layout' }))
  assert.equal(await readFile(join(root, '.sketch/graph.json'), 'utf8'), 'broken')
})

test('one edge preserves each JS/TS occurrence with Monaco ranges and a source revision', async t => {
  const source = [
    "const icon = '🐾'; import { sum as plus } from './math'",
    "import {\n  total\n} from './math'",
    "export { total as price } from './math'",
    "const lib = require('./math')",
    "import('./math')",
    "import('./missing')",
    "import(variable)",
    "// import './math'",
  ].join('\r\n')
  const root = await project(t, { 'view.tsx': source, 'math.ts': 'export const sum = 1' })
  const g = await scan(root)
  assert.equal(g.links.length, 3)
  const imports = g.links.find(l => l.kind === 'import')
  assert.equal(imports.origin, 'parsed')
  assert.deepEqual(imports.occurrences.map(r => r.startLineNumber), [1, 2, 7])
  assert.equal(imports.occurrences[0].startColumn, source.indexOf('import') + 1)
  assert.equal(imports.occurrences[1].endLineNumber, 4)
  assert.equal(imports.occurrences[1].endColumn, "} from './math'".length + 1)
  assert.equal(g.links.find(l => l.kind === 'require').occurrences[0].startColumn, 13)
  assert.equal(g.links.find(l => l.kind === 're-export').occurrences[0].startLineNumber, 5)
  assert.equal(g.unresolved, 1)
  assert.equal(g.computed, 1)
  await writeFile(join(root, 'view.tsx'), '\n' + source)
  assert.notEqual((await scan(root)).revisions['view.tsx'], g.revisions['view.tsx'])
})

test('top-level symbols retain stable IDs across line shifts and exclude nested locals', async t => {
  const source = [
    'function total() { function nested() {} }',
    'export default class Order {}',
    'const sum = () => 1, privateValue = 3',
    'export const price: number = 1',
    'const label = "cost"; export { label as title }',
    'export const { amount: money } = order',
    'export { default as Other } from "./other"',
  ].join('\n')
  const root = await project(t, { 'a/item.ts': source, 'b/item.ts': source })
  const graph = await scan(root)
  const symbols = graph.symbols['a/item.ts']
  assert.deepEqual(symbols.map(s => [s.kind, s.name, s.exported]), [
    ['function', 'total', false], ['class', 'Order', true], ['function', 'sum', false],
    ['value', 'price', true], ['value', 'label', true], ['value', 'money', true],
  ])
  assert.equal(symbols[3].range.endColumn - symbols[3].range.startColumn, 5)
  assert.notEqual(symbols[0].id, graph.symbols['b/item.ts'][0].id)
  await writeFile(join(root, 'a/item.ts'), '\n' + source)
  const moved = (await scan(root)).symbols['a/item.ts'][0]
  assert.equal(moved.id, symbols[0].id)
  assert.equal(moved.range.startLineNumber, 2)
})

test('warm scans reuse analysis and layout but always resolve the current file tree', async t => {
  const root = await project(t, {
    'cart.ts': "import { total } from './prices'",
    'note.md': '[[prices.ts]]',
    'tax.ts': 'export const tax = 2',
  })
  const cache = {}
  const state = { positions: { 'cart.ts': { x: 12, y: 34 } }, links: [] }
  const refresh = () => buildGraph(root, state, cache)
  const first = await refresh()
  assert.equal(first.unresolved, 1)
  assert.deepEqual(first.stats, { reads: 3, parses: 2, cacheHits: 0, layoutReused: false })
  const warm = await refresh()
  assert.deepEqual(warm.stats, { reads: 0, parses: 0, cacheHits: 3, layoutReused: true })
  assert.deepEqual(warm.nodes, first.nodes)
  await writeFile(join(root, 'prices.ts'), 'export const total = 25')
  const added = await refresh()
  assert.equal(added.unresolved, 0)
  assert.deepEqual(added.links.map(l => l.kind), ['import', 'reference'])
  assert.deepEqual(added.stats, { reads: 1, parses: 1, cacheHits: 3, layoutReused: false })
  await writeFile(join(root, 'prices.ts'), 'export const subtotal = 2')
  const saved = await refresh()
  assert.deepEqual(saved.stats, { reads: 1, parses: 1, cacheHits: 3, layoutReused: true })
  assert.equal(saved.symbols['prices.ts'][0].name, 'subtotal')
  assert.notEqual(saved.revisions['prices.ts'], added.revisions['prices.ts'])
  state.links.push({ source: 'cart.ts', target: 'tax.ts' })
  const linked = await refresh()
  assert.equal(linked.stats.parses, 0)
  assert.equal(linked.stats.layoutReused, true)
  assert.deepEqual(linked.nodes, saved.nodes)
  assert.equal(linked.links.at(-1).kind, 'manual')
  assert.deepEqual(linked.nodes.find(n => n.id === 'cart.ts'), { id: 'cart.ts', x: 12, y: 34 })
  state.positions['prices.ts'] = { x: 155, y: -85 }
  const pinned = await refresh()
  assert.equal(pinned.stats.layoutReused, true)
  assert.deepEqual(pinned.nodes, linked.nodes.map(n => n.id === 'prices.ts' ? { ...n, x: 155, y: -85 } : n))
  delete state.positions['prices.ts']
  assert.equal((await refresh()).stats.layoutReused, false)
  await rename(join(root, 'prices.ts'), join(root, 'cost.ts'))
  const renamed = await refresh()
  assert.equal(renamed.unresolved, 1)
  assert.equal(renamed.links.length, 1)
  assert.equal(renamed.stats.parses, 1)
  assert.equal(cache.files.has('prices.ts'), false)
  const other = await project(t, { 'cart.ts': "import './cost'" })
  const changed = await buildGraph(other, state, cache)
  assert.equal(changed.stats.cacheHits, 0)
  assert.equal(changed.links.length, 0)
})
