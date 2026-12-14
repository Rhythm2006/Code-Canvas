import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdir, mkdtemp, rm, writeFile, symlink, readFile } from 'node:fs/promises'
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
