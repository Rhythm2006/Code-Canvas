// Two hand-checked paths. Do not run or install either project's code.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { resolve } from 'node:path'
import { findStarts, changePlan, suggestedTasks } from '../src/renderer/src/lib/change-plan.mjs'
import { buildGraph } from '../src/main/graph.mjs'
import { featureIndex, routesFrom, searchFeatures } from '../src/renderer/src/lib/features.mjs'

const [, ,axios,vue] = process.argv
if (!axios || !vue) throw new Error('Provide Axios v1.7.9 and Vue Core v3.5.13 checkout paths.')
for (const [dir, revision, query, destination, expected, lines] of [
  [axios,'b2cb45d5a533a5465c99559b16987e4d5fc08cbc','request','getAdapter',[
    ['Axios.request','lib/core/Axios.js',38],
    ['Axios._request','lib/core/Axios.js',65],
    ['dispatchRequest','lib/core/dispatchRequest.js',34],
    ['getAdapter','lib/adapters/adapters.js',29],
  ],[40,178,49]],
  [vue,'6eb29d345aa73746207f80c89ee8b37ff7b949c9','createApp','createAppAPI',[
    ['createApp','packages/runtime-dom/src/index.ts',98],
    ['ensureRenderer','packages/runtime-dom/src/index.ts',74],
    ['createRenderer','packages/runtime-core/src/renderer.ts',312],
    ['baseCreateRenderer','packages/runtime-core/src/renderer.ts',341],
    ['createAppAPI','packages/runtime-core/src/apiCreateApp.ts',251],
  ],[99,77,316,2403]],
]) {
  assert.equal(execFileSync('git',['rev-parse','HEAD'],{ cwd:dir, encoding:'utf8' }).trim(),revision)
  const graph = await buildGraph(resolve(dir),{links:[],positions:{}},{},true)
  assert.equal(graph.features.limited,false)
  assert.equal(graph.features.skipped,0)
  const index = featureIndex(graph)
  const first = searchFeatures(index,query)[0]
  const routes = routesFrom(index,first.id)
  const last = searchFeatures(index,destination,false,n => routes.depths.has(n.id))[0]
  const path = routes.path(last.id)
  const chain = [first,...path.map(edge => index.get(edge.to))]
  assert.deepEqual(chain.map(n => [n.display,n.file,n.range.startLineNumber]),expected)
  assert.deepEqual(path.map(e => e.range.startLineNumber),lines)
  if (dir === vue) assert.equal(path[1].hops.length,2)
  else {
    assert.deepEqual(path.map(edge => edge.inferred),[true,false,true])
    const timeout = searchFeatures(index,'timeout')[0]
    assert.equal(timeout.file,'lib/defaults/index.js')
    assert.equal(timeout.range.startLineNumber,132)
    for (const goal of ['Change the default timeout','Change how the browser handles timeouts']) {
      const { choices } = findStarts(index,goal)
      assert.equal(choices[0].node.id,timeout.id)
    }
  }
  const goal = 'Change ' + query + ' to ' + destination
  const {choices,terms} = findStarts(index,goal)
  const plan = changePlan(graph,index,choices[0],terms)
  assert.deepEqual(plan.chain.map(n => n.id),chain.map(n => n.id))
  assert.deepEqual(plan.trace.map(t => t.range.startLineNumber),lines)
  assert.ok(plan.files.length <= 12 && plan.routeFiles.every(id => plan.files.includes(id)))
  assert.deepEqual(suggestedTasks(plan,goal).map(s => s.key),['review','implement','impact','test'])
  assert.equal(plan.tests[0].id,dir === vue ? 'packages/runtime-dom/__tests__/createApp.spec.ts' : 'test/unit/core/Axios.js')
  assert.equal(findStarts(index,'Add quasarsimulation').choices.length,0)
  console.log('Plan:',goal,'· first test:',plan.tests[0].id,'·',plan.consumers.length,'possible dependents')
  console.log(chain.map(n => n.display).join(' → '), '· call lines',lines.join(', '))
}
