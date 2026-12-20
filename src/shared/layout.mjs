import { pagePoint, pageSize } from './graph-page.mjs'
import { forceSimulation, forceLink, forceManyBody, forceCollide, forceX, forceY } from 'd3-force'

// The worker computes a deterministic initial layout off the UI thread.
export function layout(paths, edges, positions, frames = []) {
  // Never run a global force simulation for a paged map.
  if (paths.length > pageSize) {
    return paths.map((id, i) => {
      const { x, y } = positions[id] ?? pagePoint(i % pageSize)
      return { id, x, y }
    })
  }
  const degree = new Map(paths.map(id => [id, 0]))
  for (const { source, target } of edges) {
    degree.set(source, degree.get(source) + 1)
    degree.set(target, degree.get(target) + 1)
  }
  // Seed hubs near the center of a golden-angle spiral. Keep paths in
  // their original order for stable file identities and frame indexing.
  const order = [...paths].sort((a, b) => degree.get(b) - degree.get(a))
  const rank = new Map(order.map((id, i) => [id, i]))
  const nodes = paths.map(id => {
    const i = rank.get(id)
    const a = i * Math.PI * (3 - Math.sqrt(5))
    const r = 32 * Math.sqrt(i)
    return { id, x: r * Math.cos(a), y: r * Math.sin(a), fx: positions[id]?.x, fy: positions[id]?.y }
  })
  const links = edges.map(({ source, target }) => ({ source, target }))
  // Limit the combined pull of many spokes. A barrel module with hundreds
  // of imports should settle as smoothly as a pair of connected files.
  const springs = forceLink(links).id(n => n.id).distance(128).strength(({ source, target }) => {
    const a = degree.get(source.id), b = degree.get(target.id)
    return Math.min(1 / Math.min(a, b), .85 / Math.sqrt(Math.max(a, b)))
  })
  const simulation = forceSimulation(nodes).stop().velocityDecay(.55)
    .force('links', springs)
    .force('charge', forceManyBody().strength(-450).distanceMin(50))
    .force('spacing', forceCollide(51))
    .force('x', forceX().strength(0.055))
    .force('y', forceY().strength(0.095))
  // Sample actual force ticks for the entrance. Keep the full simulation in
  // the worker and send only packed x/y pairs in the same order as paths.
  for (const ticks of [1, 2, 4, 7, 12, 20, 30]) {
    simulation.tick(ticks)
    const frame = new Float32Array(nodes.length * 2)
    nodes.forEach((n, i) => { frame[2 * i] = n.x; frame[2 * i + 1] = n.y })
    frames.push(frame)
  }
  simulation.tick(44)
  return nodes.map(({ id, x, y }) => ({ id, x, y }))
}
