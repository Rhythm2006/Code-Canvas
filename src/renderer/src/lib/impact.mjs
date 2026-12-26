// Reverse breadth-first traversal gives one shortest explanation per consumer.
// Notes and hand-drawn relationships never count as code dependencies.
const dependencies = new Set(['import', 're-export', 'require', 'include'])
export const isDependency = link => dependencies.has(link.kind) && !link.typeOnly

function walk(start, adjacency) {
  const queue = [start]
  const distance = new Map([[start, 0]])
  const parent = new Map()
  for (const id of queue) {
    for (const next of adjacency.get(id) || []) {
      if (distance.has(next)) continue
      parent.set(next, id)
      distance.set(next, distance.get(id) + 1)
      queue.push(next)
    }
  }
  return { distance, parent }
}

// Reuse adjacency across selections, scoped to the current link array.
export function indexImpact(links) {
  const forward = new Map()
  const reverse = new Map()
  for (const link of links) {
    if (!isDependency(link)) continue
    const { source, target } = link
    if (!forward.has(source)) forward.set(source, [])
    if (!reverse.has(target)) reverse.set(target, [])
    forward.get(source).push(target)
    reverse.get(target).push(source)
  }
  const analyze = start => traceImpact(start, forward, reverse)
  // Selection only needs a count. Visit each dependent once and leave path,
  // cycle and distance allocation to the explicit Impact view.
  analyze.count = start => {
    const seen = new Set([start])
    for (const id of seen) {
      const callers = reverse.get(id)
      if (callers) for (const caller of callers) seen.add(caller)
    }
    return seen.size - 1
  }
  return analyze
}

export function analyzeImpact(start, links) {
  return indexImpact(links)(start)
}

function traceImpact(start, forward, reverse) {
  const { distance, parent } = walk(start, reverse)
  const reachable = walk(start, forward).distance
  const cycle = new Set()
  const consumers = []
  for (const [id, hops] of distance) {
    if (!hops) continue
    consumers.push({ id, hops })
    if (reachable.has(id)) cycle.add(id)
  }
  const pathToStart = id => {
    if (!distance.has(id)) return []
    const path = [id]
    while (parent.has(id)) {
      id = parent.get(id)
      path.push(id)
    }
    return path
  }
  // Shortest cycle containing start, including the closing edge.
  const first = (forward.get(start) || []).filter(id => distance.has(id))
    .sort((a, b) => distance.get(a) - distance.get(b))[0]
  return { consumers, distance, cycle, pathToStart, loop: first ? [start, ...pathToStart(first)] : [] }
}
