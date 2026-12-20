// Time the scanner and layout only. Each fixture starts with a fresh cache.
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { buildGraph } from '../src/main/graph.mjs'

for (const count of [100, 1000, 10001]) {
  const root = await mkdtemp(join(tmpdir(), 'canvas-benchmark-'))
  try {
    const cache = {}
    const state = { positions: {}, links: [] }
    const file = i => join(root, 'item' + i + '.ts')
    const data = i => (i ? `import './item${i - 1}'\n` : '') + `export const value = ${i}\n`
    for (let i = 0; i < count; i++) await writeFile(file(i), data(i))
    const measure = async phase => {
      const start = performance.now()
      const graph = await buildGraph(root, state, cache)
      const ms = Math.round(performance.now() - start)
      if (graph.limited || graph.skipped || graph.errors || graph.unresolved ||
          graph.nodes.length !== count || graph.links.length !== count - 1) throw new Error('Incomplete scan')
      if (phase === 'one edit' && (graph.stats.parses !== 1 || !graph.stats.layoutReused ||
          graph.stats.cacheHits !== count - 1)) throw new Error('Cache regression')
      console.log('Scanner', JSON.stringify({ count, phase, ms, ...graph.stats }))
    }
    await measure('cold')
    await writeFile(file(0), data(0) + '// saved\n')
    await measure('one edit')
  } finally {
    await rm(root, { recursive: true, force: true })
  }
}
