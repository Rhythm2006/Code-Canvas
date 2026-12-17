// Use the same clean fixture checkouts as benchmark:resolution.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { resolve } from 'node:path'
import { buildGraph } from '../src/main/graph.mjs'
import { summarize } from '../src/renderer/src/lib/summary.mjs'
import { systemMap } from '../src/renderer/src/lib/system-map.mjs'
import { isDependency } from '../src/renderer/src/lib/impact.mjs'

const [, ,axios,vue] = process.argv
if (!axios || !vue) throw new Error('Provide Axios v1.7.9 and Vue Core v3.5.13 checkout paths.')
for (const [dir, revision, start, from, to] of [
  [axios,'b2cb45d5a533a5465c99559b16987e4d5fc08cbc','index.js','index.js','lib/axios.js'],
  [vue,'6eb29d345aa73746207f80c89ee8b37ff7b949c9','packages/vue/src/index.ts',
    'packages/vue/src/index.ts','packages/runtime-dom/src/index.ts'],
  ['.',null,'src/main/index.js','src/main/graph.mjs','src/shared/layout.mjs'],
]) {
  if (revision) assert.equal(execFileSync('git',['rev-parse','HEAD'],{ cwd:dir, encoding:'utf8' }).trim(),revision)
  const before = performance.now()
  const graph = await buildGraph(resolve(dir),{ links:[], positions:{} })
  assert.equal(graph.limited,false)
  const scanned = performance.now()
  const summary = summarize(graph)
  const view = systemMap(graph,summary)
  const elapsed = Math.round(performance.now() - scanned)
  const all = systemMap(graph,summary,[],true)
  assert.equal(all.owner.size,graph.nodes.length)
  assert.equal(all.dependencies,graph.links.filter(isDependency).length)
  assert.ok(view.groups.size <= 10)
  assert.equal(summary.entries[0],start)
  assert.ok(view.links.some(l => l.evidence.some(e => e.source === from && e.target === to)))
  for (const id of view.owner.keys()) assert.doesNotMatch(id,/(^|\/)(__tests__|test|tests|scripts|bin|docs)\/|\.spec\.|\.md$/)
  console.log(dir, { files:graph.nodes.length, source:view.owner.size, areas:view.groups.size,
    start, scanMs:Math.round(scanned - before), mapMs:elapsed })
}
