import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { once } from 'node:events'
import { buildBrief } from '../src/renderer/src/lib/context.mjs'
import { allowedPath, excerptFor, assertPrompt, maxPrompt } from '../src/shared/context.mjs'
import { askLocal, installedModels, localRequest } from '../src/main/ollama.mjs'

const range = { startLineNumber: 7, startColumn: 5, endLineNumber: 7, endColumn: 9 }
const ids = ['core.ts','api.ts','app.ts','design.md']
const graph = {
  nodes: [...ids,'other.ts','credentials.json'].map(id => ({ id })),
  symbols: {
    'core.ts': [{ name:'rate', kind:'function', exported:true, range }, { name:'apiKey',kind:'value',range }],
    'other.ts': [{ name:'internalOnly', kind:'class', range }],
  },
  links: [
    { source:'api.ts', target:'core.ts', kind:'re-export', occurrences:[range] },
    { source:'app.ts', target:'api.ts', kind:'import', occurrences:[range] },
    { source:'other.ts', target:'app.ts', kind:'require' },
    { source:'design.md', target:'core.ts', kind:'reference' },
    { source:'core.ts', target:'other.ts', kind:'manual' },
  ],
}

test('brief limits evidence, citations and impact to the current selection', () => {
  const extras = new Map([['other.ts',excerptFor('other.ts','unselected text')]])
  const b = buildBrief(graph,ids,'change','What should I review?',extras)
  assert.match(b.prompt,/\[S2\] core.ts:7 · exported function rate/)
  assert.equal(b.refs[1].range,range)
  assert.match(b.prompt,/api.ts:7 re-exports from core.ts/)
  assert.match(b.prompt,/app.ts → api.ts → core.ts/)
  assert.equal(b.routes.length,2)
  assert.equal(b.links.length,3)
  assert.doesNotMatch(b.prompt,/other.ts|unselected|apiKey|credentials|internalOnly/)
  const subset = buildBrief(graph,['app.ts','core.ts'])
  assert.deepEqual(subset.routes,[])
  assert.doesNotMatch(subset.prompt,/api.ts|design.md/)
  assert.throws(() => buildBrief(graph,['credentials.json']))
  assert.throws(() => buildBrief(graph,['removed.ts']))
  assert.throws(() => buildBrief(graph,[]))
})

test('sensitive paths and tokens are excluded, including secrets beyond excerpt bounds', () => {
  for (const file of ['../data.ts','/system/a.ts','.env.local','src/.keys/pass.ts','credentials.json',
    'id_rsa.txt','client.key.js','auth/config.ts','keys/dev.json','a\nfile.ts','nested/.git/config','vault.json']) {
    assert.equal(allowedPath(file),false,file)
  }
  for (const line of ['token = "value"','const password = 123','Authorization: Bearer value',
    '-----BEGIN PRIVATE KEY-----','https://name:pass@example.test','export const API_KEY = 1']) {
    assert.throws(() => excerptFor('app.ts','safe\n'.repeat(31)+line))
    assert.throws(() => assertPrompt(line))
  }
  assert.throws(() => assertPrompt('a '.repeat(maxPrompt)))
  assert.throws(() => buildBrief(graph,ids,'test','secret = abc'))
  assert.throws(() => buildBrief(graph,ids,'unknown'))
})

test('optional excerpts are bounded and scoped, with verifiable line citations', () => {
  const excerpt = excerptFor('design.md','Scope\r\n'.repeat(40))
  assert.equal(excerpt.clipped,true)
  assert.equal(excerpt.lines.length,30)
  const b = buildBrief(graph,['design.md'],'explain','',new Map([['design.md',excerpt]]))
  assert.match(b.prompt,/30 \| Scope/)
  assert.equal(b.refs.at(-1).range.endLineNumber,30)
  assert.throws(() => excerptFor('app.ts','x '.repeat(1400)))
})

const models = [{ name:'example:latest', size:1000 },{ name:'hosted:cloud',size:100 },
  { name:'aliased',size:200,remote_host:'remote' },{ name:'foo',size:200,remote_model:'remote' }]
const options = { model:'example:latest',prompt:'Explain this selection.',approved:true }
test('approval and model checks precede any prompt delivery', async () => {
  const calls = []
  const fake = async (path,body) => {
    calls.push([path,body])
    return path === '/api/tags' ? { models } : { remote_model:'elsewhere',details:{ format:'gguf' } }
  }
  const signal = new AbortController().signal
  await assert.rejects(askLocal({ ...options, approved:false },signal,fake),/Confirm/)
  await assert.rejects(askLocal({ ...options, prompt:'api_key=abc' },signal,fake),/sensitive/)
  assert.equal(calls.length,0)
  assert.deepEqual(await installedModels(fake),['example:latest'])
  await assert.rejects(askLocal({ ...options, model:'hosted:cloud' },signal,fake),/installed/)
  await assert.rejects(askLocal(options,signal,fake),/verify/)
  assert.ok(!calls.some(([,body]) => body?.prompt))
})

test('local HTTP client delivers exact preview, rejects redirects and supports cancellation', async t => {
  const requests = []
  const server = createServer(async (req,res) => {
    let raw = ''
    for await (const chunk of req) raw += chunk
    requests.push([req.url,raw && JSON.parse(raw)])
    if (req.url === '/redirect') { res.writeHead(307,{ Location:'/elsewhere' }); res.end(); return }
    if (req.url === '/wait') return
    const replies = { '/api/tags':{models}, '/api/show':{details:{format:'gguf'}}, '/api/generate':{response:'See [S1].'} }
    res.end(JSON.stringify(replies[req.url]))
  })
  server.listen(0,'127.0.0.1')
  await once(server,'listening')
  t.after(() => { server.closeAllConnections(); server.close() })
  const call = (path,body,signal) => localRequest(path,body,signal,server.address().port)
  const signal = AbortSignal.timeout(5000)
  assert.equal(await askLocal(options,signal,call),'See [S1].')
  assert.deepEqual(requests.map(r => r[0]),['/api/tags','/api/show','/api/generate'])
  assert.equal(requests[2][1].prompt,options.prompt)
  assert.equal(requests[2][1].model,options.model)
  await assert.rejects(call('/redirect',null,signal),/rejected/)
  assert.equal(requests.length,4)
  await assert.rejects(call('/wait',null,AbortSignal.timeout(50)),/cancelled/)
})
