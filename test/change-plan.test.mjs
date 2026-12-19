import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { join, dirname } from 'node:path'
import { tmpdir } from 'node:os'
import { buildGraph } from '../src/main/graph.mjs'
import { featureIndex } from '../src/renderer/src/lib/features.mjs'
import { appendPlan, changePlan, findStarts, suggestedTasks } from '../src/renderer/src/lib/change-plan.mjs'
import { buildBrief } from '../src/renderer/src/lib/context.mjs'
import { planIndex } from '../src/shared/tasks.mjs'

async function fixture(t) {
  const dir = await mkdtemp(join(tmpdir(),'change-plan-'))
  t.after(() => rm(dir,{recursive:true,force:true}))
  const files = {
    'login.ts':"import { session } from './api'\nexport function login(){ return session() }\nexport const other = 1",
    'api.ts':"export {session} from './user'",
    'user.ts':'export function session(){ return true }',
    'page.ts':"import { login } from './login'\nexport function submit(){ return login() }",
    'view.ts':"import './page'",
    'form.ts':"import type { Login } from './login'",
    'manual.ts':'export const manual = 1',
    'tests/other.spec.ts':"import { other } from '../login'",
    'tests/signin.spec.ts':"import { login } from '../login'",
    'tests/login.spec.ts':'export function login(){}',
    'Guide.md':'[[login.ts]]',
  }
  for (const [file,source] of Object.entries(files)) {
    await mkdir(dirname(join(dir,file)),{recursive:true})
    await writeFile(join(dir,file),source)
  }
  const graph = await buildGraph(dir,{links:[],positions:{}},{},true)
  graph.links.push({kind:'manual',source:'manual.ts',target:'login.ts'})
  const index = featureIndex(graph)
  function generate(goal) {
    const {choices,terms} = findStarts(index,goal)
    return changePlan(graph,index,choices[0],terms)
  }
  return {graph,index,generate}
}

test('plain change requests mark synonyms and absent terms, with no invented fallback',async t => {
  const {index} = await fixture(t)
  const {choices,missing} = findStarts(index,'I want to add Google authentication')
  assert.equal(choices[0].node.name,'login')
  assert.equal(choices[0].hits[0].alias,'login')
  assert.deepEqual(missing,['google','authentication'])
  assert.ok(choices.every(c => !c.node.support))
  assert.equal(findStarts(index,'Improve logins').choices[0].node.name,'login')
  for (const q of ['','how do I change this?','add quasarsimulation']) assert.deepEqual(findStarts(index,q).choices,[])
})

test('call evidence survives re-exports and stays distinct from impact and tests',async t => {
  const {graph,generate} = await fixture(t)
  const p = generate('Change login to session')
  assert.equal(p.node.file,'login.ts')
  assert.deepEqual(p.chain.map(n => n.name),['login','session'])
  assert.deepEqual(p.routeFiles,['login.ts','user.ts','api.ts'])
  assert.equal(p.trace[0].range.startLineNumber,2)
  assert.match(buildBrief(graph,p.files,'change','',new Map(),false,p.trace).prompt,/login contains session/)
  assert.deepEqual(p.consumers,[{id:'page.ts',hops:1},{id:'view.ts',hops:2}])
  assert.deepEqual(p.impact.pathToStart('view.ts'),['view.ts','page.ts','login.ts'])
  assert.equal(p.tests[0].id,'tests/signin.spec.ts')
  assert.equal(p.tests[0].reason,'imports login')
  assert.equal(p.tests.find(n=>n.id==='tests/login.spec.ts').reason,'filename only')
  for (const file of ['form.ts','manual.ts','Guide.md','tests/login.spec.ts']) assert.ok(!p.files.includes(file))
  assert.ok(p.links.every(l => !l.typeOnly && l.kind !== 'manual'))
  assert.deepEqual(generate('Change view').trace,[])
})

test('reviewed checklist appends a valid chain without mutating or duplicating the board', async t => {
  const {generate} = await fixture(t)
  const goal = 'Add Google authentication'
  const p = generate(goal)
  const suggestions = suggestedTasks(p,goal)
  assert.deepEqual(suggestions.map(s=>s.key),['review','implement','impact','test'])
  assert.match(suggestions.at(-1).detail,/expired session/)
  const selected = suggestions.filter(s => s.key !== 'implement')
  const old = []
  const tasks = appendPlan(old,selected,goal,p.node)
  assert.deepEqual(old,[])
  assert.equal(tasks.length,3)
  assert.deepEqual(tasks.map(t=>t.requires),[[],[tasks[0].id],[tasks[1].id]])
  assert.deepEqual([...planIndex(tasks).states.values()],['todo','blocked','blocked'])
  assert.throws(()=>appendPlan(tasks,selected,goal,p.node),/already exists/)
  assert.throws(()=>appendPlan([],[],goal,p.node),/Select/)
  assert.throws(()=>appendPlan([], [{...selected[0],title:' '}],goal,p.node),/Invalid task/)
  assert.equal(tasks.length,3)
})

test('large cycles have a bounded, closed map and no fabricated call path', () => {
  const nodes = Array.from({length:52},(_,i) => ({id:'component'+i+'.ts'}))
  const links = nodes.map(({id},i) => ({source:id,target:nodes[(i+1)%nodes.length].id,kind:'import'}))
  const graph = {nodes,links}
  const index = featureIndex(graph)
  const {terms,choices} = findStarts(index,'Change component0')
  const p = changePlan(graph,index,choices[0],terms)
  assert.equal(p.consumers.length,51)
  assert.ok(p.files.length<=12)
  assert.ok(p.links.every(l=>p.files.includes(l.source) && p.files.includes(l.target)))
  assert.equal(p.trace.length,0)
  assert.match(suggestedTasks(p,'Change component0').at(-1).detail,/Add a regression/)
})

test('ordinary requests distinguish common verbs, source names and bundled strings',async t => {
  const dir = await mkdtemp(join(tmpdir(),'change-verbs-'))
  t.after(() => rm(dir,{recursive:true,force:true}))
  await mkdir(join(dir,'locales'))
  await writeFile(join(dir,'locales/en.js'),'export default { preview: "hello", editor: "edit" }')
  await writeFile(join(dir,'board.ts'),'export function save(){}; export function open(){}')
  await writeFile(join(dir,'tasks.ts'),'export const tasks = []')
  await writeFile(join(dir,'planning.ts'),"import { tasks } from './tasks'; export function save(){return tasks}")
  await writeFile(join(dir,'ui.ts'),'export function openFile(){}; export function previewContext(){}')
  const index = featureIndex(await buildGraph(dir,{links:[],positions:{}},{},true))
  const first = q => findStarts(index,q).choices[0].node
  assert.equal(first('Change how tasks are saved').file,'planning.ts')
  assert.equal(first('Change how the editor opens files').name,'openFile')
  assert.equal(first('Improve the AI context preview').name,'previewContext')
  assert.equal(first('Improve preview').file,'ui.ts')
})
