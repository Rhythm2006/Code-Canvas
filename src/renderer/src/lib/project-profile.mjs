import { fileRole, script } from '../../../shared/file-role.mjs'

const conventional = /^(?:(?:src\/)?(?:main|index|app|server|__main__|cli)|(?:src\/)?main\/index|(?:src\/)?app\/(?:page|layout)|(?:src\/)?pages\/index)\.[^.]+$/i

export function projectProfile(graph, forward, reverse) {
  const ids = [...forward.keys()]
  const declared = new Map(), packages = new Set(), stack = new Map()
  for (const pkg of graph.packages || []) {
    if (fileRole(pkg.manifest) !== 'Configuration & data') continue
    const prefix = pkg.manifest.slice(0, -'package.json'.length)
    packages.add(prefix)
    for (const [id, field] of pkg.entries) declared.set(id, { field, manifest: pkg.manifest })
    for (const item of pkg.stack) {
      const old = stack.get(item.label)
      if (!old || (old.field === 'devDependencies' && item.field !== old.field))
        stack.set(item.label, { ...item, manifest: pkg.manifest })
    }
  }
  const primary = new Set((graph.packages || []).filter(p => p.primary).map(p => p.manifest.slice(0, -'package.json'.length)))
  const roles = new Map(ids.map(id => [id, fileRole(id, declared.has(id))]))
  const source = id => roles.get(id) === 'Source'
  const counts = new Map()
  for (const role of roles.values()) counts.set(role, (counts.get(role) || 0) + 1)
  // Compare package boundaries using the nearest indexed manifest, including
  // nested packages. A public re-export is stronger evidence than file degree.
  function nearest(id) {
    let dir = id.slice(0, id.lastIndexOf('/') + 1)
    while (dir && !packages.has(dir)) dir = dir.slice(0, -1).replace(/[^/]+$/, '')
    return dir
  }
  const roots = new Map(ids.map(id => [id, nearest(id)]))
  const sourceRoots = new Set(ids.filter(id => source(id) && id.startsWith(roots.get(id) + 'src/'))
    .map(id => roots.get(id)))
  const facades = new Set(graph.links.filter(l => l.kind === 're-export' && !l.typeOnly &&
    source(l.target) && roots.get(l.source) !== roots.get(l.target)).map(l => l.source))
  const starts = []
  const importance = new Map()
  for (const id of ids.filter(source)) {
    const incoming = [...reverse.get(id)].filter(source).length
    const outgoing = [...forward.get(id)].filter(source).length
    importance.set(id, incoming)
    if (!script.test(id)) continue
    const entry = declared.get(id)
    const prefix = roots.get(id)
    const relative = id.slice(prefix.length)
    const otherPackages = new Set([...forward.get(id)].filter(source).map(target => roots.get(target)))
    otherPackages.delete(prefix)
    const publicIndex = /^src\/(?:index|public|node)\/index\.[cm]?[jt]sx?$/i.test(relative)
    const conventionalName = conventional.test(relative) || publicIndex ||
      /^(?:src\/)?[^/]+\/__init__\.py$/i.test(relative)
    if (!entry && !conventionalName && (incoming || !outgoing)) continue
    // Prefer connected source over a workspace's stub that only loads dist.
    // Keep direct root declarations ahead of any filename guesses.
    let score = prefix ? Math.min(8, incoming) : Math.min(10, outgoing) - Math.min(10, incoming)
    if (!prefix) score += 20
    // A root source entry is a stronger starting point than an unrelated
    // example website or adapter's index inside a nested package.
    if (!prefix && /^src\/(?:index|main|app)\.[cm]?[jt]sx?$/i.test(relative) && outgoing) score += 50
    if (!prefix && publicIndex && outgoing) score += 32
    if (primary.has(prefix) && conventionalName && outgoing) score += 30
    if (/^(website|playground|examples?)\//.test(id) && !entry) score -= 45
    if (entry) score += entry.manifest === 'package.json' ? 120 : 32
    if (conventionalName) score += 30
    if (outgoing) score += 18
    if (prefix) score += 4 * Math.min(4, otherPackages.size)
    if (prefix && facades.has(id)) score += 12
    if (prefix && conventionalName && relative.startsWith('src/') && outgoing) score += 44
    if (prefix && !relative.startsWith('src/') && sourceRoots.has(prefix)) score -= 15
    if (/^(src\/)?main[/.]/i.test(relative)) score += 8
    const reason = entry ? entry.manifest + ' · ' + entry.field :
      conventionalName ? (facades.has(id) ? 'Re-exports from another package' :
        prefix ? 'Package source convention' : 'Entry filename convention') :
      'No detected source importers'
    starts.push({ id, reason, declared: !!entry, score, outgoing })
  }
  starts.sort((a,b) => b.score - a.score || a.id.localeCompare(b.id))
  return { starts, roles, counts, stack: [...stack.values()], importance }
}
