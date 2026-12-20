// A single 50,001-file cycle. The first import cannot resolve until the
// final expansion. Never execute or install anything in the fixture.
import assert from 'node:assert/strict'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { buildGraph } from '../src/main/graph.mjs'
import { summarize } from '../src/renderer/src/lib/summary.mjs'
import { graphPage } from '../src/shared/graph-page.mjs'

const root = await mkdtemp(join(tmpdir(), 'canvas-progressive-'))
const path = i => 'src' + String(Math.floor(i/500)).padStart(3,'0') + '/f' + String(i%500).padStart(3,'0')
try {
  await writeFile(join(root,'entry.ts'), "import './" + path(49999) + "'")
  for (let dir = 0; dir < 100; dir++) {
    await mkdir(join(root, 'src' + String(dir).padStart(3,'0')))
    for (let offset = 0; offset < 500; offset += 25) {
      await Promise.all(Array.from({length:25}, (_,index) => {
        const i = dir * 500 + offset + index
        return writeFile(join(root,path(i)+'.ts'), "import '../" + (i ? path(i-1) : 'entry') + "'")
      }))
    }
  }
  const cache = {}, state = { positions:{}, links:[] }
  let previous = 0
  for (let step=1; step<=5; step++) {
    const start = performance.now()
    const graph = await buildGraph(root,state,cache,false,step)
    const ms = Math.round(performance.now()-start)
    const count = Math.min(50001,step*12000)
    const complete = step === 5
    assert.equal(graph.nodes.length,count)
    assert.equal(graph.limited,!complete)
    assert.equal(graph.expansion?.step,complete ? undefined : step+1)
    assert.equal(graph.stats.cacheHits,previous)
    assert.equal(graph.stats.parses,count-previous)
    assert.equal(graph.links.length,complete ? count : count-1)
    assert.equal(graph.unresolved,complete ? 0 : 1)
    assert.equal(graph.skipped + graph.errors,0)
    if (complete) {
      assert.equal(graph.links.find(l => l.source==='entry.ts').target,path(49999)+'.ts')
      const summary = summarize(graph)
      assert.equal(summary.cycles.length,1)
      assert.equal(summary.cycles[0].length,50001)
      assert.equal(graphPage(graph.nodes,graph.links,9999).nodes.at(-1).id,path(49999)+'.ts')
    }
    console.log('Expansion',JSON.stringify({ step,count,ms,links:graph.links.length,unresolved:graph.unresolved,
      rssMiB:Math.round(process.memoryUsage().rss/1048576),...graph.stats }))
    previous = count
  }
} finally {
  await rm(root,{recursive:true,force:true,maxRetries:3})
}
