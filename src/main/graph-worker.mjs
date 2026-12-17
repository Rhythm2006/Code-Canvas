import { parentPort, workerData } from 'node:worker_threads'
import { buildGraph } from './graph.mjs'

const cache = {}
parentPort.on('message', async ({ state, resetLayout, withFeatures }) => {
  if (resetLayout) {
    cache.layoutKey = null
    return
  }
  try {
    const graph = await buildGraph(workerData.root, state, cache, withFeatures)
    parentPort.postMessage({ graph })
  } catch (err) {
    parentPort.postMessage({ error: err.message })
  }
})
