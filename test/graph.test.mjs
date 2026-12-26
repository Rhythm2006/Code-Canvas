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

test('config paths use the nearest scope, exact matches and longest prefix, including on warm edits', async t => {
  const root = await project(t, {
    'tsconfig.base.json': `{ // JSONC with a trailing comma
      "compilerOptions":{"baseUrl":".","paths":{"@/*":["src/*"],"@/lib/*":["missing/*","lib/*"],"@/lib/a":["special"]}},
    }`,
    'tsconfig.json':'{"extends":"./tsconfig.base"}',
    'app/index.ts': "import '@/lib/a'\nexport * from '@/lib/b'\nimport('src/other.js')\nimport 'react'\nimport 'node:path'",
    'nested/jsconfig.json':'{"compilerOptions":{"paths":{"@/*":["./*"]}}}',
    'nested/view.js': "require('@/lib/a')",
    'special.ts':'', 'src/other.ts':'', 'lib/a.ts':'', 'lib/b/index.ts':'', 'src/lib/b.ts':'', 'nested/lib/a.js':'',
  })
  const cache = {}
  const refresh = () => buildGraph(root,{positions:{},links:[]},cache)
  const first = await refresh()
  assert.equal(first.unresolved,0)
  assert.deepEqual(first.links.map(l => l.target),['special.ts','lib/b/index.ts','src/other.ts','nested/lib/a.js'])
  assert.deepEqual(first.links.map(l => l.occurrences[0].via),['paths','paths','baseUrl','paths'])
  assert.equal(first.links[2].occurrences[0].dynamic,true)
  await writeFile(join(root,'tsconfig.base.json'),'{"compilerOptions":{"paths":{"@/*":["./*"]}}}')
  const next = await refresh()
  assert.equal(next.stats.parses,0)
  assert.equal(next.stats.reads,1)
  assert.equal(next.links[0].target,'lib/a.ts')
  assert.equal(next.stats.layoutReused,false)
})

test('workspace resolution respects exports, conditions, subpaths, exclusions and duplicate names', async t => {
  const root = await project(t,{
    'package.json':JSON.stringify({workspaces:{packages:['modules/*','!modules/old']}}),
    'modules/new/package.json':JSON.stringify({name:'@org/data',exports:{
      '.':{import:'./src/main.ts', require:'./src/main.cjs'},
      './feature/*':'./src/*.ts',
    }}),
    'modules/new/src/main.ts':'', 'modules/new/src/main.cjs':'', 'modules/new/src/a.ts':'',
    'modules/new/private.js':'', 'modules/old/package.json':'{"name":"@org/data"}',
    'modules/foo/package.json':'{"name":"dup"}', 'modules/bar/package.json':'{"name":"dup"}',
    'modules/foo/index.js':'', 'modules/bar/index.js':'',
    'app.js':"import '@org/data'\nrequire('@org/data')\nexport * from '@org/data/feature/a'\nimport '@org/data/private'\nimport 'dup'",
  })
  const graph = await scan(root)
  assert.deepEqual(graph.links.map(l => l.target),['modules/new/src/main.ts','modules/new/src/main.cjs','modules/new/src/a.ts'])
  assert.ok(graph.links.every(l => l.occurrences[0].via === 'workspace'))
  assert.deepEqual(graph.missingImports.map(m => [m.specifier,m.range.startLineNumber]),[['@org/data/private',4],['dup',5]])
})

test('pnpm metadata adds local packages only, and config cycles or broken manifests do not abort a scan', async t => {
  const root = await project(t,{
    'pnpm-workspace.yaml':"packages:\n  - 'packages/*'\n",
    'packages/ui/package.json':'{"name":"@local/ui","main":"src/index.js"}',
    'packages/ui/src/index.ts':'', 'other/package.json':'{"name":"external"}', 'other/index.js':'',
    'tsconfig.json':'{"extends":"./tsconfig.base.json"}','tsconfig.base.json':'{"extends":"./tsconfig.json"}',
    'packages/bad/package.json':'{',
    'app.ts':"import '@local/ui'\nimport 'external'\nimport './gone'",
  })
  const graph = await scan(root)
  assert.deepEqual(graph.links.map(l => l.target),['packages/ui/src/index.ts'])
  assert.deepEqual(graph.configIssues.sort(),['packages/bad/package.json','tsconfig.json'])
  assert.equal(graph.unresolved,1)
  assert.equal(graph.missingImports[0].source,'app.ts')
})

test('type-only statements stay visible without manufacturing impact loops or misleading citations', async t => {
  const root = await project(t,{
    'index.ts':"export type { Props } from './api'\nexport const version = 1",
    'api.ts':"import { version } from './index'\nexport type Props = number",
    'view.ts':"import { type Props } from './api'\nimport './api'\nexport { type Props } from './api'",
  })
  const graph = await scan(root)
  const { buildBrief } = await import('../src/renderer/src/lib/context.mjs')
  const { summarize } = await import('../src/renderer/src/lib/summary.mjs')
  const { analyzeImpact } = await import('../src/renderer/src/lib/impact.mjs')
  const mix = graph.links.find(l => l.source === 'view.ts' && l.kind === 'import')
  assert.equal(mix.typeOnly,false)
  assert.deepEqual(mix.occurrences.map(o => !!o.typeOnly),[true,false])
  assert.equal(graph.links.filter(l => l.typeOnly).length,2)
  assert.deepEqual(summarize(graph).cycles,[])
  assert.deepEqual(analyzeImpact('api.ts',graph.links).consumers,[{id:'view.ts',hops:1}])
  const { prompt } = buildBrief(graph,['api.ts','view.ts','index.ts'])
  assert.match(prompt,/index.ts:1 re-exports types only from api.ts/)
  assert.match(prompt,/view.ts:2 imports api.ts/)
  assert.doesNotMatch(prompt,/Cycle:/)
})

test('path aliases cannot escape the project, create external nodes or follow excluded directories', async t => {
  const root = await project(t,{
    'tsconfig.json':JSON.stringify({compilerOptions:{paths:{
      '@/*':['../private/*','/outside/*','node_modules/*'], '*':['lib/*'],
    }}}),
    'app.ts':"import '@/file'\nimport 'react'\nimport 'fs'\nimport './a'",
    'node_modules/file.ts':'','lib/fs.ts':'','a.ts':'',
  })
  const graph = await scan(root)
  assert.deepEqual(graph.links.map(l => l.target),['a.ts'])
  assert.deepEqual(graph.missingImports.map(m => m.specifier),['@/file'])
})

test('nested workspace scope stays local and hash-prefixed path mappings resolve', async t => {
  const root = await project(t,{
    'nested/package.json':'{"workspaces":["packages/*"]}',
    'nested/packages/tool/package.json':'{"name":"tool","main":"src.js"}',
    'nested/packages/tool/src.js':'',
    'nested/entry.js':"import 'tool'",
    'app.ts':"import 'tool'\nimport '#shared/base'\nimport './obvious'",
    'jsconfig.json':'{"compilerOptions":{"paths":{"#shared/*":["shared/*"]}}}',
    'shared/base.ts':'','obvious.ts':'',
  })
  const graph = await scan(root)
  assert.deepEqual(graph.links.map(l => [l.source,l.target]),[
    ['app.ts','shared/base.ts'],['app.ts','obvious.ts'],['nested/entry.js','nested/packages/tool/src.js'],
  ])
})

test('relative folder imports use package main before index without escaping or looping', async t => {
  const root = await project(t, {
    'package.json':'{"main":"lib/app.js"}', 'index.js':'', 'lib/app.js':'',
    'test/open.cjs':"require('../'); require('../nested'); require('../loop'); require('../escape')",
    'nested/package.json':'{"main":"../lib/app.js"}', 'nested/index.js':'',
    'escape/package.json':'{"main":"../../lib/app.js"}', 'escape/index.js':'',
    'loop/package.json':'{"main":"."}',
  })
  const g = await scan(root)
  assert.deepEqual(g.links.map(l => l.target).sort(),['escape/index.js','lib/app.js'])
  assert.equal(g.unresolved,1)
})

test('decorated TypeScript accessors retain imports', async t => {
  const root = await project(t,{
    'field.ts':'export const prop = () => {}',
    'form.ts':"import { prop } from './field.js'; class Form { @prop accessor field = 1 }",
  })
  const g = await scan(root)
  assert.equal(g.errors,0)
  assert.equal(g.links[0].target,'field.ts')
})

test('source folders are indexed before large support trees', async t => {
  const root = await project(t,{
    'docs/guide.md':'# Notes',
    'examples/one/index.js':'', 'test/view.test.js':'',
    'src/core/deep/start.ts':'export const start = true',
  })
  const nodes=(await scan(root)).nodes.map(n=>n.id)
  assert.equal(nodes.length,4)
  assert.equal(nodes[0],'src/core/deep/start.ts')
})

test('a large script tree preserves links beyond the detail budget and refreshes after shrink', async t => {
  const files = {}
  const content = '/*' + ' '.repeat(512 * 1024 - 4) + '*/'
  for (let i = 0; i < 48; i++) files['pad' + i + '.ts'] = content
  files['target.ts'] = 'export const value = 42'
  files['view.ts'] = "import { value } from './target'\nexport const shown = value"
  const root = await project(t, files)
  const cache = {}, state = { links: [], positions: {} }
  const run = () => buildGraph(root, state, cache, true)
  const first = await run()
  assert.deepEqual(first.coverage, { analyzed:50, linksOnly:2 })
  assert.equal(first.limited,true)
  assert.equal(first.features.limited,true)
  assert.equal(first.skipped,0)
  assert.equal(first.links[0].target,'target.ts')
  assert.equal(first.links[0].occurrences[0].startLineNumber,1)
  assert.equal(first.links[0].occurrences[0].bindings,undefined)
  assert.deepEqual(first.symbols['target.ts'],[])
  assert.equal((await run()).stats.parses,0)
  await writeFile(join(root,'pad0.ts'), '// shorter')
  const smaller = await run()
  assert.equal(smaller.coverage.linksOnly,0)
  assert.equal(smaller.symbols['target.ts'][0].name,'value')
  assert.equal(smaller.links[0].occurrences[0].bindings[0].name,'value')
})

test('large body edits reuse verified links and invalidate on imports, paths, metadata and pins', async t => {
  const files = Object.fromEntries(Array.from({length:180},(_,i) => ['src/p'+i+'.ts','export const v = 0']))
  files['tsconfig.json'] = '{"compilerOptions":{"paths":{"@lib":["./src/p1"]}}}'
  files['src/main.ts'] = "import '@lib'\nexport const before = 1"
  const root = await project(t,files)
  const cache = {}, state = { positions:{}, links:[] }
  const run = () => buildGraph(root,state,cache)
  const first = await run()
  assert.equal(first.links[0].target,'src/p1.ts')
  await writeFile(join(root,'src/main.ts'),"import '@lib'\nexport const after = 2026")
  await writeFile(join(root,'src/p1.ts'),'export const another = 2')
  const next = await run()
  assert.equal(next.links,first.links)
  assert.equal(next.stats.parses,2)
  assert.equal(next.symbols['src/main.ts'][0].name,'after')
  assert.equal(first.symbols['src/main.ts'][0].name,'before')
  assert.notEqual(next.revisions['src/p1.ts'],first.revisions['src/p1.ts'])
  await writeFile(join(root,'tsconfig.json'),'{"compilerOptions":{"paths":{"@lib":["./src/p2"]}}}')
  assert.equal((await run()).links[0].target,'src/p2.ts')
  await writeFile(join(root,'src/main.ts'),"// body\nimport './p3'")
  const changed = await run()
  assert.equal(changed.links[0].target,'src/p3.ts')
  assert.equal(changed.links[0].occurrences[0].startLineNumber,2)
  await rename(join(root,'src/p3.ts'),join(root,'src/renamed.ts'))
  assert.equal((await run()).unresolved,1)
  state.positions['src/main.ts'] = {x:99,y:-9}
  state.links.push({source:'src/main.ts',target:'src/renamed.ts'})
  const pinned = await run()
  assert.equal(pinned.nodes.find(n => n.id==='src/main.ts').x,99)
  assert.equal(pinned.links[0].kind,'manual')
  assert.ok((await buildGraph(root,state,cache,true)).features.files['src/renamed.ts'])
})

test('scan steps stay bounded and require a valid positive integer', async t => {
  const root = await project(t, { 'a.ts':'export const value=1' })
  const state = { positions:{}, links:[] }
  for (const step of [0,-1,6,1.5,'3',null]) {
    await assert.rejects(buildGraph(root,state,{},false,step),RangeError)
  }
  assert.equal((await buildGraph(root,state,{},false,5)).expansion,null)
})

test('an invalid constructor cast does not abort the scan or prevent recovery on save', async t => {
  const root = await project(t, {
    'a.ts':'new <Thing>Widget()',
    'b.ts':"import './c'",
    'c.ts':'export const value = 1',
  })
  const cache = {}, state = { links:[], positions:{} }
  const broken = await buildGraph(root,state,cache)
  assert.equal(broken.errors,1)
  const repeated = await buildGraph(root,state,cache)
  assert.equal(repeated.stats.parses,0)
  assert.equal(repeated.errors,1)
  assert.deepEqual(broken.links.map(l => l.target),['c.ts'])
  await writeFile(join(root,'a.ts'),"import './b'")
  const fixed = await buildGraph(root,state,cache)
  assert.equal(fixed.errors,0)
  assert.deepEqual(fixed.links.map(l => l.target),['b.ts','c.ts'])
})

test('warm metadata checks include late same-size edits, renames and project changes', async t => {
  const files = Object.fromEntries(Array.from({length:520}, (_,i) => ['file'+i+'.ts', 'export const a = 1']))
  const root = await project(t, { ...files, 'z.ts':"import './file0'" })
  const cache = {}, state = { links:[], positions:{} }
  const run = () => buildGraph(root, state, cache)
  const first = await run()
  assert.equal((await run()).stats.reads, 0)
  await writeFile(join(root,'z.ts'), "import './file1'")
  const edited = await run()
  assert.equal(edited.links[0].target, 'file1.ts')
  assert.equal(first.links[0].target, 'file0.ts')
  assert.equal(edited.stats.parses, 1)
  await rename(join(root,'file1.ts'),join(root,'new.ts'))
  assert.equal((await run()).unresolved, 1)
  const other = await project(t, { ...files, 'z.ts':"import './file2'" })
  const switched = await buildGraph(other, state, cache)
  assert.equal(switched.links[0].target, 'file2.ts')
  assert.equal(switched.stats.cacheHits, 0)
})

test('relative imports follow indexed sibling main and preserve literal CommonJS hash directories', async t => {
  const root = await project(t, {
    'open.cjs': "require('./#/index.cjs'); require('./#/missing.cjs'); require('./folder')",
    'index.js':'', '#/index.cjs':'', 'folder/package.json':'{"main":"../util.js"}', 'util.js':'',
    'page.ts': "import './util.js?raw'; import './util.js#section'; import './only.js'",
    'util.ts':'', 'only.ts':'',
  })
  const g = await scan(root)
  assert.deepEqual(g.links.filter(l => l.source === 'open.cjs').map(l => l.target).sort(),['#/index.cjs','util.js'])
  assert.equal(g.unresolved,1)
  const script = g.links.find(l => l.source === 'page.ts' && l.target === 'util.js')
  assert.deepEqual(script.occurrences.map(r => r.sibling),['util.ts','util.ts'])
  assert.equal(g.links.find(l => l.target === 'only.ts').occurrences[0].sibling,undefined)
})
