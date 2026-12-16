// Hand-checked source expectations for the same pinned checkouts as benchmark:resolution.
// This exercises the offline answer and citation path. It does not score an LLM.
import { readFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { join,resolve } from 'node:path'
import { buildGraph } from '../src/main/graph.mjs'
import { buildBrief } from '../src/renderer/src/lib/context.mjs'
import { indexSource } from '../src/renderer/src/lib/retrieval.mjs'
import { checkAnswer } from '../src/renderer/src/lib/answers.mjs'

const [, ,axios,vue] = process.argv
if (!axios || !vue) throw new Error('Provide Axios v1.7.9 and Vue Core v3.5.13 checkout paths.')
const defaults = 'lib/defaults/index.js', transitional = 'lib/defaults/transitional.js'
const dispatch = 'lib/core/dispatchRequest.js', client = 'lib/core/Axios.js'
const path = 'lib/core/buildFullPath.js', adapters = 'lib/adapters/adapters.js'
const url = 'lib/helpers/buildURL.js', cancel = 'lib/cancel/isCancel.js'
const dom = 'packages/runtime-dom/src/index.ts', core = 'packages/runtime-core/src/index.ts'
const api = 'packages/runtime-core/src/apiCreateApp.ts', ops = 'packages/runtime-dom/src/nodeOps.ts'
const renderer = 'packages/runtime-core/src/renderer.ts', entry = 'packages/vue/src/index.ts'

// Each positive row fixes a question, source file, statement line and the expected content.
// Link questions include a second selected file. Negative cases have no expected line.
const cases = [
  ['literal',[
    ['What is the default timeout?',defaults,132,'defaults.timeout = 0'],
    ['What is the adapter list in order?',defaults,40,'defaults.adapter = ["xhr", "http", "fetch"]'],
    ['What is maxContentLength?',defaults,137,'defaults.maxContentLength = -1'],
    ['Give the maxBodyLength setting.',defaults,138,'defaults.maxBodyLength = -1'],
    ['What is the xsrfCookieName value?',defaults,134,'defaults.xsrfCookieName = "XSRF-TOKEN"'],
    ['What is xsrfHeaderName set to?',defaults,135,'defaults.xsrfHeaderName = "X-XSRF-TOKEN"'],
    ['Is silentJSONParsing enabled?',transitional,4,'silentJSONParsing = true'],
    ['Is forcedJSONParsing enabled?',transitional,5,'forcedJSONParsing = true'],
    ['What value is assigned to clarifyTimeoutError?',transitional,6,'clarifyTimeoutError = false'],
    ['What is the initial value of enabledHydration?',dom,72,'enabledHydration = false'],
    ['What URI is used for svgNS?',ops,37,'svgNS = "http://www.w3.org/2000/svg"'],
    ['What URI is used for mathmlNS?',ops,38,'mathmlNS = "http://www.w3.org/1998/Math/MathML"'],
  ]],
  ['symbol',[
    ['Where is Axios defined?',client,21,'class Axios'],
    ['Where is dispatchRequest declared?',dispatch,34,'function dispatchRequest'],
    ['Find the declaration of throwIfCancellationRequested.',dispatch,17,'function throwIfCancellationRequested'],
    ['Where is buildFullPath declared?',path,16,'function buildFullPath'],
    ['Where is buildURL defined?',url,33,'function buildURL'],
    ['Where is stringifySafely defined?',defaults,21,'function stringifySafely'],
    ['Which line defines createApp?',dom,98,'value createApp'],
    ['Which line defines createSSRApp?',dom,148,'value createSSRApp'],
    ['Where is ensureRenderer declared?',dom,74,'function ensureRenderer'],
    ['Where is createAppAPI declared?',api,251,'function createAppAPI'],
    ['Where is currentApp defined?',api,484,'value currentApp'],
    ['Where is createRenderer declared?',renderer,312,'function createRenderer'],
    ['Where is getSequence defined?',renderer,2491,'function getSequence'],
    ['Which file defines normalizeContainer?',dom,228,'function normalizeContainer'],
  ]],
  ['call',[
    ['Which function calls getAdapter?',dispatch,49,'In dispatchRequest, call to adapters.getAdapter()'],
    ['Which function calls isCancel?',dispatch,65,'In onAdapterRejection, call to isCancel()'],
    ['Which function calls combineURLs?',path,18,'In buildFullPath, call to combineURLs()'],
    ['Which function calls isAbsoluteURL?',path,17,'In buildFullPath, call to isAbsoluteURL()'],
    ['Who calls createRenderer?',dom,77,'In ensureRenderer, call to createRenderer()'],
    ['Who calls createHydrationRenderer?',dom,84,'In ensureHydrationRenderer, call to createHydrationRenderer()'],
    ['Who calls injectNativeTagCheck?',dom,102,'In createApp, call to injectNativeTagCheck()'],
    ['Who calls normalizeContainer?',dom,108,'In app.mount, call to normalizeContainer()'],
    ['Which method calls insertBefore?',ops,46,'In nodeOps.insert, call to parent.insertBefore()'],
    ['Which function calls createAppAPI?',renderer,2403,'In baseCreateRenderer, call to createAppAPI()'],
  ]],
  ['link',[
    ['Which file imports dispatchRequest?',client,6,'imports '+dispatch,dispatch],
    ['Which file imports isCancel?',dispatch,4,'imports '+cancel,cancel],
    ['Which file imports adapters?',dispatch,8,'imports '+adapters,adapters],
    ['Which file imports defaults?',dispatch,5,'imports '+defaults,defaults],
    ['Which file imports buildURL?',client,4,'imports '+url,url],
    ['Which file imports nodeOps?',dom,18,'imports '+ops,ops],
    ['Which file imports createAppAPI?',renderer,60,'imports '+api,api],
    ['Which file imports version?',api,26,'imports '+core,core],
    ['Which file re-exports runtime-dom?',entry,107,'re-exports from '+dom,dom],
    ['Which file re-exports types from apiCreateApp?',core,239,'re-exports types only from '+api,api],
  ]],
  ['unknown',[
    ['What is the default retryInterval?',defaults],
    ['What is the default timeout?',client],
    ['Where is fetchAdapter defined?',dispatch],
    ['What is the runtime latency in milliseconds?',client],
    ['What is the deployed server address?',defaults],
    ['Which file imports a paymentProvider?',dispatch],
    ['What is the initial value of maxRenderDepth?',dom],
    ['Where is createAppAPI defined?',dom],
    ['What does the live DOM contain right now?',ops],
    ['Which file imports ReactDOM?',api],
    ['Where is a router declared?',core],
    ['What is the production error rate?',renderer],
  ]],
]

const stats = { questions:0, expectedEvidence:0, found:0, unknown:0, abstained:0, badCitations:0, failed:[] }
for (const [directory,commit] of [[axios,'b2cb45d5a533a5465c99559b16987e4d5fc08cbc'],[vue,'6eb29d345aa73746207f80c89ee8b37ff7b949c9']]) {
  const root = resolve(directory)
  const git = (...args) => execFileSync('git',args,{cwd:root,encoding:'utf8'}).trim()
  if (git('rev-parse','HEAD') !== commit || git('status','--porcelain','--untracked-files=no'))
    throw new Error('Expected a clean checkout at '+commit)
  const graph = await buildGraph(root,{positions:{},links:[]})
  const sources = new Map()
  for (const [kind,rows] of cases) for (const [question,file,line,expected,target] of rows) {
    if (file.startsWith('lib/') !== (directory === axios)) continue
    stats.questions++
    const files = target ? [file,target] : [file]
    const excerpts = new Map()
    if (!target && kind !== 'symbol' && !question.startsWith('Where is ')) {
      if (!sources.has(file)) sources.set(file,indexSource(file,readFileSync(join(root,file),'utf8')))
      excerpts.set(file,sources.get(file))
    }
    const brief = buildBrief(graph,files,'explain',question,excerpts)
    const hits = brief.local.hits
    let pass
    if (kind === 'unknown') {
      stats.unknown++
      pass = !hits.length && brief.local.caveat.startsWith('Unknown')
      if (pass) stats.abstained++
    } else {
      stats.expectedEvidence++
      pass = hits.some(h => h.kind === kind && h.file === file && h.range?.startLineNumber === line &&
        (kind === 'literal' || kind === 'call' ? h.claim === expected : h.claim.endsWith(expected)))
      if (pass) stats.found++
    }
    for (const h of hits) {
      const result = checkAnswer(h.claim+' ['+h.label+']',brief.refs)
      if (!brief.prompt.includes('['+h.label+'] '+h.file+':'+h.range?.startLineNumber) ||
          result[0]?.status !== 'matched' || checkAnswer('Unrelated text ['+h.label+']',brief.refs)[0].status === 'matched')
        stats.badCitations++
    }
    if (!pass) stats.failed.push({question,file,hits:hits.map(h => h.claim)})
  }
}
console.log(JSON.stringify(stats,null,2))
if (stats.failed.length || stats.badCitations || stats.questions<50) process.exitCode=1
