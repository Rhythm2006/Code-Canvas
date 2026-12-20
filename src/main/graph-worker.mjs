import { parentPort, workerData } from 'node:worker_threads'
import { buildGraph } from './graph.mjs'

const cache = {}
parentPort.on('message', async ({ state, resetLayout, withFeatures, step }) => {
  if (resetLayout) {
    cache.layoutKey = null
    return
  }
  try {
    const graph = await buildGraph(workerData.root, state, cache, withFeatures, step)
    parentPort.postMessage({ graph })
  } catch (err) {
    parentPort.postMessage({ error: err.message })
  }
})
