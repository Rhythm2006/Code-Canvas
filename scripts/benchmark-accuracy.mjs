// Run against local checkouts of the revisions in docs/phase-9-readiness.md.
// Exercise the offline selection, including the IDs eligible for model review.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { resolve } from 'node:path'
import { buildGraph } from '../src/main/graph.mjs'
import { buildBrief } from '../src/renderer/src/lib/context.mjs'
import { summarize } from '../src/renderer/src/lib/summary.mjs'
import { systemMap } from '../src/renderer/src/lib/system-map.mjs'
import { checkAnswer } from '../src/renderer/src/lib/answers.mjs'

if (!process.argv[2]) throw new Error('Pass a directory containing kit, lit, vite, vitest and preact.')
const revisions = {
  kit:'7fdeddd2283edc46067fc08b8576da2182dee0c4',
  lit:'42d7d267dfecb5aeb5c72207a162b42027f9961a',
  vite:'e89f649086e1fe3b5a8fa73185bffafdae01ed41',
  vitest:'eb03e649296d7eb08716bb824542d7056e13d74d',
  preact:'de320a8d1ddda6a1b67713479366f9d66c236ff9',
}
let questions = 0
async function audit(name,entry) {
  const cwd = resolve(process.argv[2],name)
  const git = (...args) => execFileSync('git',args,{cwd,encoding:'utf8'}).trim()
  assert.equal(git('rev-parse','HEAD'),revisions[name])
  assert.equal(git('status','--porcelain'),'')
  const g = await buildGraph(cwd,{links:[],positions:{}},{},true)
  const s = summarize(g)
  assert.equal(s.entries[0],entry)
  const map = systemMap(g,s)
  assert.ok(map.groups.size <= 10 && !map.groups.get(map.owner.get(entry)).page)
  console.log(name,entry,s.profile.starts[0].reason)
  return g
}

function ask(graph,files,question,lines = [],ambiguous = false) {
  const b = buildBrief(graph,files,'explain',question,new Map(),true)
  assert.deepEqual(b.local.hits.map(r => [r.file,r.range.startLineNumber]),lines,question)
  assert.equal(!!b.local.ambiguous,ambiguous,question)
  assert.deepEqual(b.choices,ambiguous ? [] : b.local.hits.map(r => r.label))
  if (!lines.length) assert.match(b.local.caveat,/Unknown/)
  for (const r of b.local.hits) {
    assert.equal(checkAnswer(r.claim+' ['+r.label+']',b.refs)[0].status,'matched')
    assert.ok(b.prompt.includes('['+r.label+'] '+r.file+':'+r.range.startLineNumber))
  }
  questions++
  return b.local.hits
}

function duplicate(graph,symbol,first,second) {
  const files = [first[0],second[0]]
  const q = 'Where is '+symbol+' defined'
  ask(graph,files,q+'?',[first,second],true)
  ask(graph,files,q+' in '+second[0]+'?',[second])
  ask(graph,files,q+' in missing.ts?')
  ask(graph,files,'How many times does '+symbol+' run?')
}

const kit = await audit('kit','packages/kit/src/exports/index.js')
duplicate(kit,'handle_error',['packages/kit/src/cli.js',10],
  ['packages/kit/src/runtime/client/client.js',2491])
const lit = await audit('lit','packages/lit/src/index.ts')
duplicate(lit,'unreachable',['packages/labs/compiler/src/lib/template-transform.ts',37],
  ['packages/localize-tools/src/error.ts',18])
const vite = await audit('vite','packages/vite/src/node/index.ts')
duplicate(vite,'cleanUrl',['packages/vite/src/client/client.ts',128],
  ['packages/vite/src/shared/utils.ts',52])
const vitest = await audit('vitest','packages/vitest/src/public/index.ts')
const bundle = 'test/coverage-test/fixtures/src/pre-bundle/bundle.js'
for (const [file,line] of [['bundled-sources',3],['exclude-after-remap',2]]) {
  const test = 'test/coverage-test/test/'+file+'.test.ts'
  const [ref] = ask(vitest,[test,bundle],'Does '+test+' import bundle.js?',[[test,line]])
  assert.match(ref.claim,/TypeScript may resolve a sibling/)
  ask(vitest,[test,bundle],'Does bundle.js import '+test+'?')
}
const preact = await audit('preact','src/index.js')
const create = 'src/create-element.js', files = [create,'src/util.js','src/options.js']
ask(preact,files,'Where is createElement defined?',[[create,16]])
ask(preact,files,'Does create-element.js import util.js?',[[create,1]])
ask(preact,files,'Does create-element.js import options.js?',[[create,2]])
ask(preact,files,'Does util.js import create-element.js?')
ask(preact,files,'Does create-element.js import unknownFeature?')
console.log(questions,'offline questions passed')
