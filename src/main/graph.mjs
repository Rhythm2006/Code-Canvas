import { readFile, readdir, lstat } from 'node:fs/promises'
import { posix, join } from 'node:path'
import { analyzeScript, isScript } from './script-analysis.mjs'
import { forceSimulation, forceLink, forceManyBody, forceCollide, forceX, forceY } from 'd3-force'

import { IGNORED } from './ignored.mjs'

const skip = new Set([...IGNORED, 'build', 'release', 'target', 'coverage', '.next', '__pycache__', '.venv', 'venv', 'vendor'])
const textFile = /\.(?:py|md|mdx|markdown|css|scss|html?|json|ya?ml|c|cc|cpp|cxx|hpp|h|java|go|rs|rb|php|sh|txt|sql|xml|toml|vue|svelte)$/i
const extensions = ['.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs', '.mts', '.cts', '.json']
const maxFiles = 1000

async function scan(root) {
  const paths = []
  const dirs = ['']
  let skipped = 0
  let limited = false
  for (const dir of dirs) {
    let entries
    try {
      entries = await readdir(join(root, dir), { withFileTypes: true })
    } catch (err) {
      if (!dir) throw err
      skipped++
      continue
    }
    for (const e of entries.sort((a, b) => a.name.localeCompare(b.name))) {
      if (skip.has(e.name) || e.isSymbolicLink()) continue
      const id = posix.join(dir, e.name)
      if (e.isDirectory()) {
        if (dirs.length < 3000) dirs.push(id)
        else limited = true
      } else if (e.isFile() && (isScript(id) || textFile.test(id)) &&
          !/(^|\/)(package-lock\.json|pnpm-lock\.yaml|.*\.min\.js)$/.test(id)) {
        if (paths.length === maxFiles) return { paths, skipped, limited: true }
        paths.push(id)
      }
    }
  }
  return { paths, skipped, limited }
}

function resolveScript(id, specifier, find) {
  const base = posix.join(posix.dirname(id), specifier.split(/[?#]/)[0])
  const stem = base.replace(/\.([mc]?)js(x?)$/, '.$1ts$2')
  return find(base) || (base !== stem && (find(stem) || find(stem + 'x'))) ||
    find(base, extensions) || find(posix.join(base, 'index'), extensions)
}

function references(id, text, find, uniqueName, link) {
  const dir = posix.dirname(id)
  const local = name => posix.join(dir, name)
  if (/\.py$/i.test(id)) {
    const module = name => {
      const dots = name.match(/^\.+/)?.[0].length || 0
      const sub = name.slice(dots).replaceAll('.', '/')
      const base = dots ? local('../'.repeat(dots - 1) + sub) : sub
      const suffixes = ['.py', '/__init__.py']
      return find(base, suffixes) || (!dots && find(local(base), suffixes))
    }
    for (const [, from, names] of text.matchAll(/^[ \t]*(?:from\s+([.\w]+)\s+)?import\s+([^#\n]+)/gm)) {
      for (const part of names.split(',')) {
        const name = part.trim().split(/\s/)[0]
        if (!name) continue
        link(from ? module(from + (from.endsWith('.') ? '' : '.') + name) || module(from) : module(name), 'import')
      }
    }
  } else if (/\.m(d|dx|arkdown)$/i.test(id)) {
    const prose = text.replace(/^```[^]*?^```[ \t]*$/gm, '').replace(/`[^`\n]*`/g, '')
    for (const [, wiki, url] of prose.matchAll(/\[\[([^\]\n]+)\]\]|\]\(([^)\n]+)\)/g)) {
      let name = (wiki || url).split(/[|#?]/)[0].trim()
      if (!name || /^(?:\w+:|\/\/)/.test(name)) continue
      try { name = decodeURIComponent(name) } catch { continue }
      const suffixes = ['', '.md', '.mdx', '.markdown']
      const base = name.startsWith('/') ? name.slice(1) : local(name)
      link(find(base, suffixes) || (wiki && (find(name, suffixes) ||
        uniqueName(name) || uniqueName(name + '.md'))), 'reference')
    }
  } else if (/\.(c|cc|cpp|cxx|h|hpp)$/i.test(id)) {
    for (const [, name] of text.matchAll(/^\s*#\s*include\s*"([^"\n]+)"/gm)) {
      link(find(local(name)) || find(name), 'include')
    }
  } else if (/\.s?css$/i.test(id)) {
    for (const [, name] of text.matchAll(/@(?:import|use)\s+['"]([^'"]+)['"]/g)) {
      link(find(local(name), ['', '.css', '.scss']), 'import')
    }
  }
}

// The worker computes a deterministic initial layout off the UI thread.
export function layout(paths, edges, positions, frames = []) {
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

// Each project worker owns one cache. Keep extracted facts, never Babel
// trees or resolved targets. Rebuilding the map drops deleted files.
export async function buildGraph(root, state, cache = {}) {
  const previous = cache.root === root ? cache.files : null
  const files = new Map()
  const stats = { reads: 0, parses: 0, cacheHits: 0, layoutReused: false }
  const result = await scan(root)
  const { paths } = result
  const byName = new Map()
  const ids = new Map()
  const key = id => process.platform === 'win32' ? id.toLowerCase() : id
  for (const id of paths) {
    ids.set(key(id), id)
    const name = key(posix.basename(id))
    byName.set(name, byName.has(name) ? null : id)
  }
  const uniqueName = name => byName.get(key(name))
  const find = (base, suffixes = ['']) => {
    for (const ext of suffixes) {
      const id = ids.get(key(base + ext))
      if (id) return id
    }
  }
  const edges = new Map()
  const revisions = {}
  const symbols = {}
  let remainingSymbols = 24000
  let remainingCachedRefs = 24000
  let unresolved = 0
  let computed = 0
  let occurrenceCount = 0
  let bytes = 0
  let errors = 0
  for (const source of paths) {
    if (!isScript(source) && !/\.(py|md|mdx|markdown|c|cc|cpp|cxx|h|hpp|s?css)$/i.test(source)) continue
    const file = join(root, source)
    try {
      const info = await lstat(file, { bigint: true })
      const size = Number(info.size)
      if (!info.isFile() || size > 512 * 1024 || bytes + size > 24 * 1024 * 1024) {
        result.skipped++
        continue
      }
      bytes += size
      const stamp = [info.ino, size, info.mtimeNs, info.ctimeNs].join(':')
      let entry = previous?.get(source)
      if (entry?.stamp === stamp) {
        stats.cacheHits++
      } else {
        stats.reads++
        const text = await readFile(file, 'utf8')
        if (text.includes('\0')) { result.skipped++; continue }
        if (isScript(source)) {
          stats.parses++
          entry = { stamp, analysis: analyzeScript(source, text) }
        } else {
          entry = { stamp, text }
        }
      }
      // Don't retain unbounded symbol or occurrence lists beyond scan limits.
      if (!entry.analysis || (entry.analysis.symbols.length <= remainingSymbols &&
          entry.analysis.refs.length <= remainingCachedRefs)) {
        files.set(source, entry)
        remainingCachedRefs -= entry.analysis?.refs.length || 0
      }
      const link = (target, kind, location) => {
        if (!target || source === target) return
        const key = source + '\0' + target + '\0' + kind
        if (!edges.has(key)) {
          if (edges.size >= 6000) { result.limited = true; return }
          edges.set(key, { source, target, kind, origin: location ? 'parsed' : 'pattern', occurrences: [] })
        }
        if (location) {
          if (++occurrenceCount > 24000) result.limited = true
          else edges.get(key).occurrences.push(location)
        }
      }
      const { analysis } = entry
      if (analysis) {
        if (analysis.invalid) errors++
        revisions[source] = analysis.revision
        if (analysis.symbols.length > remainingSymbols) result.limited = true
        symbols[source] = analysis.symbols.slice(0, remainingSymbols)
        remainingSymbols -= symbols[source].length
        computed += analysis.computed
        for (const ref of analysis.refs) {
          const target = resolveScript(source, ref.specifier, find)
          if (!target) unresolved++
          else link(target, ref.kind, ref.range)
        }
      } else {
        references(source, entry.text, find, uniqueName, link)
      }
    } catch (err) {
      if (err instanceof SyntaxError || err instanceof RangeError) errors++
      else if (err.code) result.skipped++
      else throw err
    }
  }
  const manual = state.links.filter(l => ids.has(key(l.source)) && ids.has(key(l.target)))
    .map(l => ({ source: find(l.source), target: find(l.target), kind: 'manual', origin: 'manual' }))
  const links = [...edges.values(), ...manual]
  // Keep the current map stable across source edits and manual links.
  // Include manual edges in fresh layouts and explicit Auto layout requests.
  const layoutKey = JSON.stringify([paths, Array.from(edges.values(), l => [l.source, l.target])])
  const pins = Object.keys(state.positions)
  stats.layoutReused = cache.root === root && cache.layoutKey === layoutKey &&
    cache.pins.every(id => Object.hasOwn(state.positions, id))
  const frames = []
  // Applying a new pin must not rearrange unrelated files on the next scan.
  const nodes = stats.layoutReused
    ? cache.nodes.map(n => {
        const pin = state.positions[n.id]
        return pin ? { id: n.id, x: pin.x, y: pin.y } : n
      })
    : layout(paths, links, state.positions, frames)
  Object.assign(cache, { root, files, layoutKey, nodes, pins })
  return { nodes, links, frames, pins, stats, revisions, symbols, computed, unresolved, errors, skipped: result.skipped, limited: result.limited }
}
