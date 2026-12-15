import test from 'node:test'
import assert from 'node:assert/strict'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { mkdtemp, readFile, writeFile, rm, symlink, cp } from 'node:fs/promises'
import { buildGraph } from '../src/main/graph.mjs'
import { createNote } from '../src/main/notes.mjs'
import { architecture, toggleFolder, initialFolders } from '../src/renderer/src/lib/architecture.mjs'
import { symbolConnections } from '../src/renderer/src/lib/symbol-connections.mjs'

const link = (source, target, kind = 'import') => ({ source, target, kind })
const scan = root => buildGraph(root, { links: [], positions: {} })
async function temp(t) {
  const dir = await mkdtemp(join(tmpdir(), 'canvas-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  return dir
}

test('folder map preserves direction, internal counts, evidence, and expand/collapse', () => {
  const graph = {
    nodes: ['ui/page.js','ui/widgets/row.js','lib/total.js','info.md'].map(id => ({ id })),
    links: [
      link('ui/page.js','ui/widgets/row.js'), link('ui/page.js','lib/total.js'),
      link('ui/widgets/row.js','lib/total.js','re-export'), link('lib/total.js','ui/page.js'),
      link('info.md','lib/total.js','reference'), link('ui/page.js','info.md','manual'),
    ],
  }
  const view = architecture(graph, new Set())
  assert.equal(view.dependencies, 4)
  assert.equal(view.groups.get('ui/').internal, 1)
  assert.equal(view.groups.get('./').outgoing.length, 0)
  assert.deepEqual(view.links.map(l => [l.source,l.target,l.evidence.length]), [['ui/','lib/',2],['lib/','ui/',1]])
  assert.deepEqual(view.hubs[0], { id:'lib/total.js', count:2 })
  const open = new Set(['ui/', 'ui/widgets/', 'lib/'])
  assert.equal(architecture(graph, open).links.length, 4)
  assert.deepEqual([...toggleFolder(open, 'ui/')], ['lib/'])
  assert.equal(architecture({ nodes:[{id:'page.js'}],links:[] }, new Set()).groups.has('page.js'), true)
})

test('explicit symbol consumers follow default, named aliases and re-exports without guessing', async t => {
  const root = await temp(t)
  await writeFile(join(root,'prices.ts'), 'function total() {}\nexport { total as price }\nexport default class Product {}')
  await writeFile(join(root,'index.ts'), "export { price as subtotal } from './prices'")
  await writeFile(join(root,'ui.ts'), "import { subtotal as cost } from './index'\nimport Item from './prices'")
  await writeFile(join(root,'other.ts'), "import * as all from './prices'\nimport type { price } from './prices'\nexport * from './prices'")
  const graph = await scan(root)
  const [total, product] = graph.symbols['prices.ts']
  const matches = symbolConnections(graph, 'prices.ts', total).imports
  assert.deepEqual(matches.map(m => m.file), ['index.ts','ui.ts'])
  assert.equal(matches[1].binding.local, 'cost')
  assert.equal(matches[1].range.startLineNumber, 1)
  assert.deepEqual(symbolConnections(graph, 'prices.ts', product).imports.map(m => m.binding.local), ['Item'])
})

test('symbol notes survive copying and never overwrite an existing file', async t => {
  const root = await temp(t)
  const file = 'cost #2.ts'
  await writeFile(join(root,file),'export const total = 5')
  const request = { file, title:'Rounding.md', symbol:'total' }
  const note = await createNote(root, request)
  assert.equal(note.id, 'notes/Rounding.md')
  assert.match(note.content, /\[\[\/cost%20%232.ts#total\]\]/)
  await assert.rejects(createNote(root, request), /already exists/)
  assert.equal(await readFile(join(root,note.id),'utf8'), note.content)
  const copy = await temp(t)
  await cp(root, copy, {recursive:true})
  const graph = await scan(copy)
  assert.deepEqual(symbolConnections(graph, file, graph.symbols[file][0]).notes, [note.id])
  await writeFile(join(copy,file),'export const totalPrice = 5')
  const changed = await scan(copy)
  assert.deepEqual(symbolConnections(changed, file, changed.symbols[file][0]).notes, [])
})

test('notes reject invalid titles and symlinked directories', async t => {
  const root = await temp(t)
  await writeFile(join(root,'file.js'),'')
  for (const title of ['../outside','CON','x:y','.md']) {
    await assert.rejects(createNote(root,{ file:'file.js',title }), /filename/)
  }
  await symlink(await temp(t),join(root,'notes'),'junction')
  await assert.rejects(createNote(root,{ file:'file.js', title:'Doc' }), /local notes/)
})

test('first overview opens common wrappers but keeps wide folders compact', () => {
  const ids = paths => paths.map(id => ({ id }))
  assert.deepEqual([...initialFolders(ids(['src/main/a.js','src/ui/b.js','README.md']))], ['src/'])
  assert.deepEqual([...initialFolders(ids(['app/src/lib/a.js','app/src/lib/b.js']))], ['app/','app/src/','app/src/lib/'])
  assert.equal(initialFolders(ids(Array.from({length: 60}, (_,i) => 'src/file' + i + '.ts'))).size, 0)
})
