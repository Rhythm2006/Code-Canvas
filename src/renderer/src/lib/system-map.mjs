import { aggregate } from './architecture.mjs'

const name = id => id.split('/').pop()
const limit = 10
const title = part => part[0].toUpperCase() + part.slice(1).replaceAll(/[-_]/g, ' ')
const countBy = (items, key) => {
  const map = new Map()
  for (const item of items) {
    const id = key(item)
    if (!map.has(id)) map.set(id, [])
    map.get(id).push(item)
  }
  return map
}

// Large flat directories have no subfolders to navigate. Use a bounded
// breadth-first walk from the most connected remaining file. Disconnected
// files are paged separately, without suggesting a relationship.
function neighborhoods(files, { forward, reverse }) {
  const left = new Set(files)
  const neighbors = new Map(files.map(id => [id,
    [...new Set([...forward.get(id), ...reverse.get(id)])].filter(next => left.has(next)).sort()]))
  const ranked = [...files].sort((a,b) => neighbors.get(b).length - neighbors.get(a).length || a.localeCompare(b))
  const size = Math.max(8, Math.ceil(files.length / 6))
  const result = [], loose = []
  for (const seed of ranked) {
    if (!left.delete(seed)) continue
    const batch = [seed]
    for (const id of batch) {
      for (const next of neighbors.get(id)) {
        if (batch.length === size) break
        if (left.delete(next)) batch.push(next)
      }
    }
    if (batch.length < 3) loose.push(...batch)
    else result.push({ label: name(seed), reason: 'Grouped by nearby dependencies of ' + seed, files: batch })
  }
  loose.sort()
  for (let i = 0; i < loose.length; i += size) {
    result.push({ label: 'Files ' + (i + 1) + '–' + Math.min(i + size, loose.length),
      reason: 'Grouped by path for readability', files: loose.slice(i, i + size) })
  }
  return result
}

function partition(files, summary, root) {
  if (!files.length) return []
  let prefix = ''
  const first = files[0].split('/')
  for (const part of first.slice(0,-1)) {
    if (!files.every(id => id.startsWith(prefix + part + '/'))) break
    prefix += part + '/'
  }
  const children = countBy(files, id => {
    const path = id.slice(prefix.length)
    const parts = path.split('/')
    if (parts.length === 1) return ''
    // Expose the actual areas under common source and workspace wrappers.
    if (root && /^(src|lib|packages|apps|modules)$/.test(parts[0]) && parts.length > 2)
      return prefix + parts.slice(0,2).join('/') + '/'
    return prefix + parts[0] + '/'
  })
  const leaf = id => ({ label: name(id), files:[id], reason: id, leaf:true })
  if (children.size === 1 && children.has(''))
    return files.length <= limit ? files.map(leaf) : neighborhoods(files, summary)

  const groups = []
  for (const [dir, members] of children) {
    if (!dir && members.length === 1) groups.push(leaf(members[0]))
    else groups.push({ label: dir ? title(name(dir.slice(0,-1))) : 'Top level',
      reason: 'Inferred from ' + (dir || prefix || 'project root'), files: members, dir })
  }
  // Combine related package names (e.g. compiler-core and compiler-dom).
  if (groups.length <= limit) return groups
  const families = countBy(groups, g => g.dir ? g.dir.replace(/([^/])-[^/]+\/$/, '$1/') : '')
  return [...families].flatMap(([key, items]) => items.length < 2 ? items : [{
    label: title(name(key.slice(0,-1))), files: items.flatMap(g => g.files),
    reason: 'Shared folder prefix · ' + key.slice(0,-1),
  }])
}

function level(files, summary, root) {
  let areas = partition(files, summary, root)
  // Every drill must shrink the scope, including a whole family of packages.
  if (areas.length === 1 && files.length > 1) areas = neighborhoods(files, summary)
  if (areas.length > 2 * limit) {
    // Keep wide workspaces navigable without a long chain of "More" pages.
    areas.sort((a,b) => a.label.localeCompare(b.label))
    const size = Math.ceil(areas.length / limit)
    const pages = []
    for (let i = 0; i < areas.length; i += size) {
      const page = areas.slice(i, i + size)
      if (page.length === 1) pages.push(page[0])
      else pages.push({ label: page[0].label + ' – ' + page.at(-1).label,
        files: page.flatMap(g => g.files), reason: 'Areas grouped alphabetically' })
    }
    areas = pages
  } else if (areas.length > limit) {
    areas.sort((a,b) => b.files.length - a.files.length || a.label.localeCompare(b.label))
    const rest = areas.splice(limit - 1)
    areas.push({ label: 'More areas', files: rest.flatMap(g => g.files), reason: 'Smaller groups' })
  }
  const labels = countBy(areas, g => g.label)
  return areas.map(g => labels.get(g.label).length === 1 ? g :
    { ...g, label: g.dir?.slice(0,-1) || g.files[0] })
}

// A trail stores representative indexed paths. Validate each step after
// refresh so deleted or reclassified groups cannot leave a blank view.
export function systemMap(graph, summary, trail = [], support = false) {
  const roles = countBy([...summary.profile.roles.keys()], id => summary.profile.roles.get(id))
  const source = roles.get('Source') || []
  roles.delete('Source')
  let areas = level(source, summary, true)
  if (support || !source.length) {
    for (const [label, files] of roles) areas.push({ label, files, support:true, reason:'Inferred from file names and paths' })
  }
  const crumbs = []
  for (const id of trail) {
    const found = areas.find(g => g.files[0] === id && !g.leaf)
    if (!found) break
    crumbs.push(found)
    areas = level(found.files, summary, false)
  }
  const owner = new Map()
  for (const area of areas) for (const file of area.files) owner.set(file, area.files[0])
  const view = aggregate(graph.links, owner)
  for (const area of areas) Object.assign(view.groups.get(area.files[0]), area)
  return { ...view, crumbs, owner, sourceCount:source.length }
}
