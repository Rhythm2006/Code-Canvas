import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { indexSource } from '../src/renderer/src/lib/retrieval.mjs'
import { buildGraph } from '../src/main/graph.mjs'
import { featureIndex, searchFeatures, routesFrom } from '../src/renderer/src/lib/features.mjs'

async function project(t, files) {
  const dir = await mkdtemp(join(tmpdir(),'canvas-features-'))
  t.after(() => rm(dir,{ recursive:true,force:true }))
  for (const [id,text] of Object.entries(files)) {
    await mkdir(dirname(join(dir,id)),{recursive:true})
    await writeFile(join(dir,id),text)
  }
  const cache = {}
  const scan = (enabled = true) => buildGraph(dir,{links:[],positions:{}},cache,enabled)
  return { dir, scan }
}
const find = (index,q) => searchFeatures(index,q)[0]

test('trace multiple renamed imports through re-exports and retain statement coordinates', async t => {
  const {scan} = await project(t,{
    'tsconfig.json':JSON.stringify({compilerOptions:{paths:{'@/*':['src/*']}}}),
    'src/index.ts':"import { start as begin } from '@/api'\nexport function login(){ return begin() }",
    'src/api.ts':"export { default as start } from './session'",
    'src/session.ts':"export default function session(){ return validate() }\nconst validate = () => true",
    'tests/login.ts':"export function login() {}",
  })
  assert.equal((await scan(false)).features,undefined)
  const graph = await scan()
  const index = featureIndex(graph)
  const start = find(index,'how does login work')
  assert.equal(start.file,'src/index.ts')
  const path = routesFrom(index,start.id).path(find(index,'validate').id)
  assert.deepEqual(path.map(e => e.verb),['begin()','validate()'])
  assert.equal(path[0].range.startLineNumber,2)
  assert.deepEqual(path[0].hops.map(h => h.file),['src/index.ts','src/api.ts'])
  assert.equal(path[0].hops[0].range.via,'paths')
  assert.equal(searchFeatures(index,'login').some(n => n.support),false)
  assert.equal(searchFeatures(index,'login',true).some(n => n.support),true)
  assert.equal((await scan()).stats.parses,0)
})

test('stop at shadowed names, type imports, computed members, reassigned variables and callbacks', async t => {
  const {scan} = await project(t,{
    'api.ts':"export function send() {}",
    'app.ts':`import { send } from './api'
      import type { send as typeFn } from './api'
      let mutable = () => 0
      mutable = () => 1
      function shadow(send) { send() }
      function run(obj, key) {
        obj.send()
        obj[key]()
        typeFn()
        mutable()
        setTimeout(() => send(),100)
      }`,
  })
  const index = featureIndex(await scan())
  for (const name of ['shadow','run']) assert.equal(find(index,name).outgoing.length,0)
  assert.equal(find(index,'send').incoming.length,0)
  assert.ok(find(index,'run').unresolved.length)
  assert.deepEqual(searchFeatures(index,'nonexistent'),[])
})

test('separate methods, .call, namespace bindings, recursion and file-only dependencies', async t => {
  const {scan} = await project(t,{
    'app.ts':`import * as api from './api'
      import adapters from './adapters'
      class Client {
        request(){ this.start() }
        start(){ api.send.call(null); adapters.getAdapter() }
      }
      class Other { start() {} }`,
    'api.ts':"export function send(){ send() }",
    'adapters.ts':"export default { getAdapter: () => 1 }",
  })
  const index = featureIndex(await scan())
  const start = find(index,'request')
  const routes = routesFrom(index,start.id)
  assert.equal(routes.depths.size,4)
  assert.deepEqual(routes.path(find(index,'send').id).map(e => e.inferred),[true,false])
  assert.equal(routes.path(find(index,'getAdapter').id).at(-1).inferred,true)
  assert.equal(routes.depths.has(find(index,'Other.start').id),false)
  assert.equal(routes.depths.has(find(index,'api.ts').id),false)
  const app = searchFeatures(index,'app.ts').find(n => n.kind === 'file')
  assert.equal(routesFrom(index,app.id).depths.size,3)
})

test('saved edits invalidate calls and property matches without caching source bodies', async t => {
  const {dir,scan} = await project(t,{
    'main.js':"const settings = { timeout: 1234567 }; function run(){send()} function send(){}",
  })
  const graph = await scan()
  const index = featureIndex(graph)
  assert.equal(find(index,'timeout').kind,'property')
  assert.equal(find(index,'run').outgoing.length,1)
  assert.doesNotMatch(JSON.stringify(graph.features),/1234567/)
  await writeFile(join(dir,'main.js'),"function run() {}")
  const fresh = featureIndex(await scan())
  assert.equal(find(fresh,'run').outgoing.length,0)
  assert.equal(find(fresh,'timeout'),undefined)
})

test('cyclic re-exports never become a call path', async t => {
  const {scan} = await project(t,{
    'a.js':"export {login} from './b'",
    'b.js':"export {login} from './a'",
    'start.js':"import {login} from './a'; function begin(){ login() }",
  })
  const index = featureIndex(await scan())
  assert.equal(find(index,'begin').outgoing.length,0)
})

test('context includes cited, reviewed steps and drops the path if a file is removed', async t => {
  const {buildBrief} = await import('../src/renderer/src/lib/context.mjs')
  const {traceEvidence} = await import('../src/renderer/src/lib/features.mjs')
  const {scan} = await project(t,{
    'entry.ts':"import { submit } from './api'\nexport function save(){ submit() }",
    'api.ts':"export function submit() {}",
  })
  const graph = await scan()
  const index = featureIndex(graph)
  const path = routesFrom(index,find(index,'save').id).path(find(index,'submit').id)
  const trace = traceEvidence(index,path)
  const brief = ids => buildBrief(graph,ids,'explain','',new Map(),true,trace)
  const result = brief(['entry.ts','api.ts'])
  assert.match(result.prompt,/Selected static path/)
  assert.match(result.local.hits[0].claim,/save contains submit/)
  assert.equal(result.local.hits[0].range.startLineNumber,2)
  assert.doesNotMatch(brief(['entry.ts']).prompt,/Selected static path|submit/)
  trace[0].claim = 'privateKey'
  assert.doesNotMatch(brief(['entry.ts','api.ts']).prompt,/privateKey/)
})

test('a reassignable exported function with a later replacement stays unresolved', async t => {
  const {scan} = await project(t,{
    'helper.ts':"export let helper = () => 1; helper = () => 2",
    'app.ts':"import { helper } from './helper'; function run(){ helper() }",
  })
  assert.equal(find(featureIndex(await scan()),'run').outgoing.length,0)
})

test('TypeScript parameter decorators preserve imports and source facts', async t => {
  const code = `import { Service } from './service'
    const timeout = 20
    export class Client { constructor(@Service private readonly service: Service) {} }`
  const { scan } = await project(t, {
    'client.ts': code,
    'service.ts': 'export function Service() {}',
  })
  const graph = await scan()
  assert.equal(graph.errors, 0)
  assert.ok(graph.links.some(l => l.source === 'client.ts' && l.target === 'service.ts' && l.kind === 'import'))
  assert.ok(indexSource('client.ts',code).facts.some(f => f.key === 'timeout' && f.detail === 'timeout = 20'))
})

test('ambient constants need no initializer only in TypeScript declaration files', async t => {
  const declaration = 'export const version: "2.1.9-pre"'
  const { scan } = await project(t, {
    'index.d.ts': declaration,
    'other.d.mts': declaration,
    'more.d.cts': declaration,
  })
  assert.equal((await scan()).errors, 0)
  const implementation = await project(t, { 'index.ts': declaration })
  assert.equal((await implementation.scan()).errors, 1)
})

test('decorated JavaScript and current computed field decorators retain graph and excerpt evidence', async t => {
  const js = "import { register } from './api'; const count = 2; @register() export class Widget {}"
  const ts = "import { register } from './api'; const count = 2; class Form { @register() [fieldName]: string }"
  const { scan } = await project(t, { 'widget.js':js, 'form.ts':ts, 'api.ts':'export function register() {}' })
  const graph = await scan()
  assert.equal(graph.errors,0)
  for (const [id, code] of [['widget.js',js], ['form.ts',ts]]) {
    assert.ok(graph.links.some(link => link.source === id && link.target === 'api.ts'))
    assert.ok(indexSource(id,code).facts.some(f => f.key === 'count'))
  }
})
