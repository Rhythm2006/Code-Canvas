import { parentPort, workerData } from 'node:worker_threads'
import { buildGraph } from './graph.mjs'

buildGraph(workerData.root, workerData.state).then(graph => parentPort.postMessage(graph))
