import { projectProfile } from './project-profile.mjs'
import { isDependency } from './impact.mjs'

// Kosaraju's algorithm. A connected cycle group can contain several loops.
function components(forward, reverse) {
  const seen = new Set(), order = [], cycles = []
  // An import chain can exceed the JS stack. Track the current iterator
  // for each ancestor so the first pass still records DFS finish order.
  for (const root of forward.keys()) {
    if (seen.has(root)) continue
    seen.add(root)
    const stack = [[root, forward.get(root).values()]]
    while (stack.length) {
      const [id, children] = stack.at(-1)
      const child = children.next()
      if (child.done) {
        order.push(id)
        stack.pop()
      } else if (!seen.has(child.value)) {
        seen.add(child.value)
        stack.push([child.value, forward.get(child.value).values()])
      }
    }
  }
  for (const id of order.reverse()) {
    if (!seen.delete(id)) continue
    const group = [id]
    for (const parent of group) {
      for (const child of reverse.get(parent)) if (seen.delete(child)) group.push(child)
    }
    if (group.length > 1 || forward.get(id).has(id)) cycles.push(group.sort())
  }
  return cycles.sort((a, b) => b.length - a.length)
}

export function summarize(graph) {
  const ids = graph.nodes.map(n => n.id)
  const index = () => new Map(ids.map(id => [id, new Set()]))
  const forward = index(), reverse = index()
  const folders = new Set()
  for (const id of ids) if (id.includes('/')) folders.add(id.split('/')[0])
  for (const link of graph.links) {
    if (!isDependency(link) || !forward.has(link.source) || !reverse.has(link.target)) continue
    forward.get(link.source).add(link.target)
    reverse.get(link.target).add(link.source)
  }
  const rank = map => ids.filter(id => map.get(id).size)
    .sort((a, b) => map.get(b).size - map.get(a).size || a.localeCompare(b))
  const profile = projectProfile(graph, forward, reverse)
  const recent = ids.filter(id => graph.modified?.[id]).sort((a, b) => graph.modified[b] - graph.modified[a])
  return {
    folders: folders.size, forward, reverse, recent,
    profile, entries: profile.starts.map(item => item.id),
    hubs: rank(reverse), notes: ids.filter(id => /\.(md|mdx|markdown)$/i.test(id)),
    cycles: components(forward, reverse),
  }
}
