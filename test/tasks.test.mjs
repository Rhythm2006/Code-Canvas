import { test } from 'node:test'
import assert from 'node:assert/strict'
import { planIndex, planGraph, relatedFiles, removeTask } from '../src/shared/tasks.mjs'
import { validateWorkspace, remapWorkspace } from '../src/main/workspace.mjs'
import { analyzeImpact } from '../src/renderer/src/lib/impact.mjs'

const workspace = { version: 1, groups: [], layouts: [], boards: [] }
const base = { id: 'a', title: 'Define policy', files: ['notes/Policy.md'], requires: [],
  priority: 'High', description: 'Check rate', status: 'todo' }
const price = { ...base, id:'b', title:'Update prices', requires:['a'], files:['core/price.ts'], status:'doing' }
const review = { ...base, id:'c', title:'Verify totals', requires:['a','b'], files:['core/price.ts','cart.ts'] }
const tasks = [base,price,review]
const check = tasks => validateWorkspace({ ...workspace, tasks })
const done = task => ({ ...task, status:'done' })

test('old workspaces stay readable and invalid tasks never reach the renderer', () => {
  validateWorkspace(workspace)
  check(tasks)
  for (const value of [null,{},[base,base],[{...base, status:'toString'}],[{...base,title:' '}],
    [{...base, files:['../a.ts']}],[{...base, files:['/etc/file']}],[{...base, description:4}],
    [{...base, files:['a','a']}],[{...base, requires:['missing']}],[base,{...price, requires:['a','a']}],
    [{...base,priority:'later'}],[{...base,id:':test'}]]) assert.throws(() => check(value))
})

test('self-links, longer cycles and impossible completion are rejected', () => {
  assert.throws(() => check([{ ...base,requires:['a'] }]), /Circular/)
  assert.throws(() => check([{ ...base,requires:['c'] },price,{ ...review, requires:['b'] }]), /Circular/)
  assert.throws(() => check([base,done(price)]),/unfinished/)
  assert.throws(() => check([done(base),price,done(review)]),/unfinished/)
  check(tasks.map(done))
})

test('blocker state follows progress through a diamond, and file rings prefer unfinished work', () => {
  const first = planIndex(tasks)
  assert.equal(first.states.get('b'),'blocked')
  assert.deepEqual(first.dependents.get('a'),[price,review])
  const next = planIndex([done(base),price,review])
  assert.equal(next.states.get('b'),'doing')
  assert.equal(next.states.get('c'),'blocked')
  assert.equal(next.fileStates.get('core/price.ts'),'blocked')
  assert.equal(planIndex([done(base),done(price),review]).fileStates.get('core/price.ts'),'todo')
  assert.equal(planIndex(tasks.map(done)).fileStates.get('core/price.ts'),'done')
})

test('deletion cleans up prerequisites without deleting linked files or other tasks', () => {
  const next = removeTask(tasks,'a')
  check(next)
  assert.deepEqual(next.map(t => t.requires),[[],['b']])
  assert.deepEqual(next[0].files,price.files)
  assert.equal(planIndex(next).states.get('b'),'doing')
  assert.deepEqual(price.requires,['a'])
})

test('paths follow Explorer operations, including a rename onto a previously missing path', () => {
  const data = { ...workspace, tasks:[{ ...base,files:['notes/Policy.md','docs/Policy.md','notes2/a.md'] }] }
  const moved = remapWorkspace(data,'notes','docs')
  validateWorkspace(moved)
  assert.deepEqual(moved.tasks[0].files,['docs/Policy.md','notes2/a.md'])
  assert.deepEqual(remapWorkspace(moved,'docs').tasks[0].files,['notes2/a.md'])
  assert.deepEqual(remapWorkspace(workspace,'notes','docs'),workspace)
})

test('planning map omits unavailable files and planning links do not affect code impact', () => {
  const map = planGraph(tasks,new Set(['core/price.ts','notes/Policy.md']))
  assert.equal(map.groups.size,5)
  assert.ok(!map.groups.has('cart.ts'))
  assert.ok(map.links.some(l => l.source === ':c' && l.target === ':b' && l.kind === 'requires'))
  assert.equal(map.links.filter(l => l.kind === 'related').length,3)
  assert.deepEqual(analyzeImpact('core/price.ts',map.links).consumers,[])
})

test('task suggestions are optional, deduplicated and limited to available immediate neighbors', () => {
  const links = [
    { source:'note.md',target:'a.js',kind:'reference' },
    { source:'a.js',target:'b.js',kind:'import' },
    { source:'c.js',target:'b.js',kind:'require' },
    { source:'b.js',target:'next.js',kind:'manual' },
    { source:'c.js',target:'gone.js',kind:'import' },
  ]
  const selected = ['a.js','c.js']
  const suggested = relatedFiles(selected, links, new Set(['note.md','a.js','b.js','c.js','next.js']))
  assert.deepEqual(suggested.map(s => s.file),['b.js','note.md'])
  assert.equal(suggested[1].reason,'note.md → a.js · reference')
  assert.deepEqual(selected,['a.js','c.js'])
})
