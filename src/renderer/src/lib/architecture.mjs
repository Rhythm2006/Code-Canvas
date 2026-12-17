import { isDependency } from './impact.mjs'

// Folder IDs end in a slash, so neither a file nor a saved pin can alias one.
// Keep root files together until expanded. Flat projects start at file level.
export function architecture(graph, expanded, custom = []) {
  const membership = new Map()
  for (const group of custom) for (const id of group.files) membership.set(id, group.id)
  const owner = new Map()
  const hasFolder = graph.nodes.some(n => n.id.includes('/'))
  for (const { id } of graph.nodes) {
    let group = !id.includes('/') && hasFolder && !expanded.has('./') ? './' : id
    for (let i = id.indexOf('/'); i !== -1; i = id.indexOf('/', i + 1)) {
      const folder = id.slice(0, i + 1)
      if (!expanded.has(folder)) { group = folder; break }
    }
    const assigned = membership.get(id)
    if (assigned) group = expanded.has(assigned) ? id : assigned
    owner.set(id, group)
  }
  return aggregate(graph.links, owner)
}

export function aggregate(links, owner) {
  const ranked = new Map()
  const groups = new Map()
  for (const [id, group] of owner) {
    if (!groups.has(group)) groups.set(group, { id: group, files: [], internal: 0, incoming: [], outgoing: [] })
    groups.get(group).files.push(id)
  }

  const pairs = new Map()
  let dependencies = 0
  for (const link of links) {
    if (!isDependency(link)) continue
    const source = owner.get(link.source), target = owner.get(link.target)
    if (!source || !target) continue
    dependencies++
    if (!ranked.has(link.target)) ranked.set(link.target, new Set())
    ranked.get(link.target).add(link.source)
    if (source === target) {
      groups.get(source).internal++
      continue
    }
    const key = source + '\0' + target
    if (!pairs.has(key)) {
      const pair = { source, target, kind: 'dependency', evidence: [] }
      pairs.set(key, pair)
      groups.get(source).outgoing.push(pair)
      groups.get(target).incoming.push(pair)
    }
    pairs.get(key).evidence.push(link)
  }
  const hubs = [...ranked].map(([id, sources]) => ({ id, count: sources.size }))
    .sort((a, b) => b.count - a.count || a.id.localeCompare(b.id))
  return { groups, links: [...pairs.values()], hubs, dependencies }
}

export function toggleFolder(expanded, folder) {
  if (!expanded.has(folder)) return new Set([...expanded, folder])
  return new Set([...expanded].filter(id => !id.startsWith(folder)))
}

// Avoid an overview dominated by a single wrapper. Stop before expanding a
// large directory into dozens of files, and always honor manual collapse.
export function initialFolders(nodes) {
  const expanded = new Set()
  let prefix = ''
  while (nodes.length) {
    const children = new Set(nodes.map(({ id }) => id.slice(prefix.length).split('/')[0]))
    const child = children.size === 1 ? [...children][0] : 'src'
    const folder = prefix + child + '/'
    const inside = nodes.filter(({ id }) => id.startsWith(folder))
    if (!inside.length) break
    const next = new Set(inside.map(({ id }) => id.slice(folder.length).split('/')[0]))
    if (next.size > 12 || (children.size > 1 && inside.length < nodes.length / 2)) break
    expanded.add(folder)
    prefix = folder
    nodes = inside
  }
  return expanded
}
