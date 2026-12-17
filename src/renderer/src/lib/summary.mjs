import { projectProfile } from './project-profile.mjs'
import { isDependency } from './impact.mjs'

// Kosaraju's algorithm. A connected cycle group can contain several loops.
function components(forward, reverse) {
  const seen = new Set(), order = [], cycles = []
  function visit(id) {
    if (seen.has(id)) return
    seen.add(id)
    for (const child of forward.get(id)) visit(child)
    order.push(id)
  }
  function collect(id, group) {
    if (!seen.delete(id)) return
    group.push(id)
    for (const child of reverse.get(id)) collect(child, group)
  }
  for (const id of forward.keys()) visit(id)
  for (const id of order.reverse()) {
    const group = []
    collect(id, group)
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
