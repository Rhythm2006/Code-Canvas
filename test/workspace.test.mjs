import test from 'node:test'
import assert from 'node:assert/strict'
import { cp, mkdir, mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { loadWorkspace, saveWorkspace, validateWorkspace, remapWorkspace } from '../src/main/workspace.mjs'
import { summarize } from '../src/renderer/src/lib/summary.mjs'
import { architecture } from '../src/renderer/src/lib/architecture.mjs'
import { cardLinks, connect, extent, historyStep, placeCard, resolveBoard, starterCards } from '../src/renderer/src/lib/board.mjs'

const a = 'shop/cart.ts', b = 'core/price.ts', c = 'core/rate.ts', note = 'notes/Details.md'
const graph = {
  nodes: [a,b,c,note].map(id => ({ id })),
  links: [
    { source: a, target: b, kind: 'import' },
    { source: a, target: b, kind: 'require' },
    { source: b, target: c, kind: 'import' },
    { source: c, target: b, kind: 're-export' },
    { source: note, target: a, kind: 'reference' },
    { source: b, target: a, kind: 'manual' },
  ],
  modified: { [b]: 200, [a]: 100 },
  symbols: { [b]: [{ name: 'price', kind: 'function', range: { startLineNumber: 6 } }] },
}
const group = { id: ':cart/', name: 'Checkout', files: [a,b] }
const layout = { name: 'Planning', expanded: ['core/',group.id], custom: true,
  positions: [[b,{x:1,y:2}]], camera: {x:2,y:4,k:0.8}, options: { colors: true, arrows: false } }
const board = { id: 'price', file: b, symbol: { name: 'price', kind: 'function' },
  items: [{ id: 'one', type: 'card', x: 0, y: 0, color: '#444444', file: c }] }
const data = { version: 1, groups: [group], boards: [board], layouts: [layout] }

async function fixture(t) {
  const dir = await mkdtemp(join(tmpdir(),'cc-workspace-'))
  t.after(() => rm(dir,{ recursive: true, force: true, maxRetries: 3 }))
  const root = join(dir,'Root')
  await mkdir(root)
  return { root, dir }
}

test('workspace travels with the project and serializes competing writes', async t => {
  const { root,dir } = await fixture(t)
  const empty = await loadWorkspace(root)
  assert.equal(empty.revision,null)
  await assert.rejects(readFile(join(root,'.sketch/workspace.json')), { code:'ENOENT' })
  const [one,two] = await Promise.allSettled([saveWorkspace(root,null,data), saveWorkspace(root,null,empty.data)])
  assert.equal(one.status,'fulfilled')
  assert.match(two.reason.message,/changed on disk/)
  const copy = join(dir,'Copy')
  await cp(root,copy,{recursive:true})
  assert.deepEqual((await loadWorkspace(copy)).data,data)
  const path = join(root,'.sketch/workspace.json')
  await writeFile(path,'{')
  await assert.rejects(saveWorkspace(root,one.value.revision,data))
  assert.equal(await readFile(path,'utf8'),'{')
})

test('invalid paths, overlapping groups, malformed sketches and symbolic link folders are rejected', async t => {
  const { root, dir } = await fixture(t)
  for (const bad of ['../secret','C:/x','/abs','src/../a','a\\b']) {
    assert.throws(() => validateWorkspace({ ...data, boards:[{ ...board,file:bad }] }))
  }
  assert.throws(() => validateWorkspace({ ...data, groups:[group,{ ...group,id:':other/',name:'Other' }] }))
  assert.throws(() => validateWorkspace({ ...data, boards:[board,{ ...board,id:'dup' }] }))
  assert.throws(() => validateWorkspace({ ...data, boards:[{ ...board,items:[{ ...board.items[0], x:Infinity }] }] }))
  const outside = join(dir,'other')
  await mkdir(outside)
  await symlink(outside,join(root,'.sketch'),process.platform === 'win32' ? 'junction' : 'dir')
  await assert.rejects(saveWorkspace(root,null,data), /local .sketch/)
  await assert.rejects(readFile(join(outside,'workspace.json')), { code:'ENOENT' })
})

test('Explorer moves update cards, attachments, layouts and groups, deletion preserves sketches', () => {
  const next = remapWorkspace(data,'core','lib')
  validateWorkspace(next)
  assert.equal(next.boards[0].items[0].file,'lib/rate.ts')
  assert.equal(next.boards[0].file,'lib/price.ts')
  assert.deepEqual(next.groups[0].files,[a,'lib/price.ts'])
  assert.deepEqual(next.layouts[0].expanded,['lib/',group.id])
  assert.equal(next.layouts[0].positions[0][0],'lib/price.ts')
  const removed = remapWorkspace(data,'core')
  validateWorkspace(removed)
  assert.equal(removed.boards[0].detached,true)
  assert.equal(removed.boards[0].items[0].detached,true)
  assert.equal(resolveBoard(graph,removed.boards[0]),null)
  assert.equal(resolveBoard(graph,board).range.startLineNumber,6)
  assert.equal(resolveBoard({ ...graph, symbols:{[b]:[...graph.symbols[b],...graph.symbols[b]]} },board),null)
  assert.deepEqual(removed.layouts[0].positions,[])
})

test('summary isolates cycles from manual and note links, ranks distinct importers and timestamps', () => {
  const s = summarize(graph)
  assert.deepEqual(s.cycles,[[b,c]])
  assert.deepEqual(s.entries,[a])
  assert.deepEqual(s.notes,[note])
  assert.deepEqual(s.recent,[b,a])
  assert.equal(s.hubs[0],b)
  assert.equal(s.reverse.get(b).size,2)
  const map = architecture(graph,new Set(),[group])
  assert.equal(map.groups.get(group.id).internal,2)
  assert.equal(map.groups.get(group.id).outgoing[0].target,'core/')
  const open = architecture(graph,new Set([group.id]),[group])
  assert.equal(open.groups.get(a).outgoing[0].evidence.length,2)
  assert.ok(open.groups.has(b))
})

test('automatic cards map real neighbors and arrows follow moved endpoints', () => {
  const cards = starterCards(graph)
  assert.equal(cards[0].file,b)
  assert.equal(cards.length,3)
  assert.equal(cardLinks(cards,graph,[]).length,4)
  const box = extent(cards)
  assert.ok(box.x < 0 && box.w > 900)
  const first = { ...board.items[0], file:a }
  const next = { ...first,id:'two',file:b,x:400 }
  const arrow = { id:'arrow',type:'arrow',from:'one',to:'two' }
  assert.equal(connect([first,next,arrow])[2].w,154)
  assert.equal(connect([first,{ ...next,x:600 },arrow])[2].w,354)
  assert.notDeepEqual(placeCard([first],0,0),{x:0,y:0})
  const linked = cardLinks([{ ...first,type:'group',group:group.id },{ ...next,file:c }],graph,[group])
  assert.equal(linked.length,2)
  assert.equal(cardLinks([first,{ ...next,detached:true }],graph,[]).length,0)
})

test('undo, redo and editing from an older board version', () => {
  const initial = { past:[],present:board,future:[] }
  const changed = historyStep(initial,'edit',{...board,items:[]})
  const undo = historyStep(changed,'undo')
  assert.equal(undo.present,board)
  assert.deepEqual(historyStep(undo,'redo'),changed)
  assert.deepEqual(historyStep(undo,'edit',{...board,file:a}).future,[])
})
