import { fileRole } from '../shared/file-role.mjs'
import { projectHints } from './project-hints.mjs'
import { readFile, readdir } from 'node:fs/promises'
import { lstat, lstatSync } from 'node:fs'
import { posix, join } from 'node:path'
import { analyzeScript, isScript, revisionOf } from './script-analysis.mjs'
import { pageSize } from '../shared/graph-page.mjs'
import { layout } from '../shared/layout.mjs'
import { IGNORED } from './ignored.mjs'
import { createResolver, isMetadata, parseMetadata } from './module-resolution.mjs'

export { layout }

const skip = new Set([...IGNORED, 'build', 'release', 'target', 'coverage', '.next', '__pycache__', '.venv', 'venv', 'vendor'])
const textFile = /\.(?:py|md|mdx|markdown|css|scss|html?|json|ya?ml|c|cc|cpp|cxx|hpp|h|java|go|rs|rb|php|sh|txt|sql|xml|toml|vue|svelte)$/i
const filesPerStep = 12000
const maxSteps = 5
const maxLinks = 100000
const maxReferences = 125000
const detailBytes = 24 * 1024 * 1024
const extraScriptBytes = 128 * 1024 * 1024

function metadataFor(filePath, info) {
  return {
    filePath, file:info.isFile(), size:Number(info.size), modified:Number(info.mtimeMs),
    ino:info.ino, mtime:info.mtimeNs, ctime:info.ctimeNs,
    stamp:info.ino + ':' + info.size + ':' + info.mtimeNs + ':' + info.ctimeNs,
  }
}

function unchanged(old, info) {
  return info.isFile() && old.ino === info.ino && old.mtime === info.mtimeNs &&
    old.ctime === info.ctimeNs && old.size === Number(info.size)
}

// Only the scanner worker calls this in the app. Check every path, including
// external edits. On a warm local tree, synchronous metadata reads avoid
// queuing thousands of native callbacks. Fall back to parallel reads as
// soon as a block encounters slow storage or the file list changes.
function statFiles(root, paths, snapshot) {
  const stats = new Array(paths.length)
  let cursor = 0
  if (snapshot && paths.length === snapshot.paths.length) {
    let since = performance.now()
    while (cursor < paths.length && paths[cursor] === snapshot.paths[cursor]) {
      const old = snapshot.stats[cursor]
      if (!old?.file) break
      let info
      try { info = lstatSync(old.filePath, {bigint:true}) }
      catch { break }
      stats[cursor++] = unchanged(old, info) ? old : metadataFor(old.filePath, info)
      // Limit serial work on network volumes. A 4 ms block projects to
      // over 150 ms for 10,000 files before discovery and parsing.
      if (cursor % 256 === 0) {
        const now = performance.now()
        if (now - since > 4) break
        since = now
      }
    }
  }
  if (cursor === paths.length) return stats
  return new Promise(resolve => {
    let remaining = paths.length - cursor
    function next() {
      if (cursor >= paths.length) return
      const index = cursor++
      const id = paths[index]
      const old = snapshot?.paths[index] === id ? snapshot.stats[index] : null
      const filePath = old?.filePath ?? join(root, id)
      lstat(filePath, { bigint: true }, (error, info) => {
        if (error) stats[index] = { error }
        else if (old?.file && unchanged(old, info)) {
          // Preserve nanosecond precision without allocating a new timestamp
          // string, normalized path and metadata record for unchanged files.
          stats[index] = old
        } else {
          stats[index] = metadataFor(filePath, info)
        }
        if (--remaining === 0) resolve(stats)
        else next()
      })
    }
    for (let i = 0; i < Math.min(64, remaining); i++) next()
  })
}

// Reuse a verified graph only for edits that preserve every import and its
// exact source location. A changed path, config, parser mode or budget falls
// back to normal resolution. All metadata is checked again on every scan.
async function refreshBodies(root, cache, paths, stats, stateKey) {
  const snapshot = cache.snapshot
  if (!snapshot || !cache.layoutKey || snapshot.stateKey !== stateKey ||
      snapshot.paths.length !== paths.length) return
  const changed = []
  let bytes = snapshot.bytes, symbolCount = snapshot.symbolCount
  for (let i = 0; i < paths.length; i++) {
    const id = paths[i]
    if (snapshot.paths[i] !== id) return
    const stat = stats[i]
    const old = snapshot.stats[i]
    if (!stat.file || !old.file) return
    if (stat === old) continue
    const entry = cache.files.get(id)
    if (!entry?.analysis || stat.size > 512 * 1024 || changed.length >= 32) return
    bytes += stat.size - old.size
    changed.push(i)
  }
  if (bytes > detailBytes) return
  const updates = new Map()
  for (const index of changed) {
    const id = paths[index]
    const previous = cache.files.get(id).analysis
    let analysis
    try {
      const text = await readFile(join(root,id),'utf8')
      if (text.includes('\0')) return
      analysis = analyzeScript(id,text)
    } catch { return } // The normal scan reports parse and I/O errors.
    if (analysis.invalid || analysis.computed !== previous.computed ||
        JSON.stringify(analysis.refs) !== JSON.stringify(previous.refs)) return
    symbolCount += analysis.symbols.length - previous.symbols.length
    updates.set(index, analysis)
  }
  if (symbolCount > 24000) return
  const old = snapshot.graph
  const graph = { ...old, modified:{...old.modified}, revisions:{...old.revisions}, symbols:{...old.symbols},
    stats:{ reads:changed.length, parses:changed.length, cacheHits:cache.files.size - changed.length, layoutReused:true } }
  for (const [index,analysis] of updates) {
    const id = paths[index]
    const stat = stats[index]
    cache.files.set(id, { stamp:stat.stamp + ':false', analysis })
    graph.modified[id] = stat.modified
    graph.revisions[id] = analysis.revision
    graph.symbols[id] = analysis.symbols
  }
  cache.snapshot = { graph, stats, paths, bytes, symbolCount, stateKey }
  return graph
}

async function scan(root, step) {
  const maxFiles = filesPerStep * step
  const paths = []
  // Traverse source directories before tests, docs and examples so a
  // large support tree cannot consume the entire file budget up front.
  const dirs = [''], support = []
  let skipped = 0
  let limited = false
  let primaryIndex = 0, supportIndex = 0
  while (primaryIndex < dirs.length || supportIndex < support.length) {
    const deferred = primaryIndex === dirs.length
    const dir = deferred ? support[supportIndex++] : dirs[primaryIndex++]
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
      const id = dir ? dir + '/' + e.name : e.name
      if (e.isDirectory()) {
        if (dirs.length + support.length >= 3000 * step) { limited = true; continue }
        const role = fileRole(id + '/file.ts')
        if (deferred || role !== 'Source' || e.name === 'website') support.push(id)
        else dirs.push(id)
      } else if (e.isFile() && (isScript(id) || textFile.test(id)) &&
          !/(^|\/)(package-lock\.json|pnpm-lock\.yaml|.*\.min\.js)$/.test(id)) {
        if (paths.length === maxFiles) return { paths, skipped, limited: true }
        paths.push(id)
      }
    }
  }
  return { paths, skipped, limited }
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
      const edge = link(find(base, suffixes) || (wiki && !name.startsWith('/') && (find(name, suffixes) ||
        uniqueName(name) || uniqueName(name + '.md'))), 'reference')
      const anchor = (wiki || url).split('|')[0].split('#')[1]
      if (edge && anchor) {
        edge.anchors ??= new Set()
        edge.anchors.add(anchor.trim())
      }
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

// Each worker owns one project's extracted facts and, for clean large maps,
// one validated result. No syntax trees are retained.
export async function buildGraph(root, state, cache = {}, withFeatures = false, step = 1) {
  if (!Number.isInteger(step) || step < 1 || step > maxSteps) throw new RangeError('Invalid scan step.')
  const previous = cache.root === root ? cache.files : null
  const files = new Map()
  const stats = { reads: 0, parses: 0, cacheHits: 0, layoutReused: false }
  const result = await scan(root, step)
  // Only discovery limits can be relieved by expanding. A symbol, byte
  // or reference limit must never advertise a misleading "scan more".
  const expansion = result.limited && step < maxSteps
    ? { step:step + 1, fileLimit:filesPerStep * (step + 1) } : null
  const { paths } = result
  const fileStats = await statFiles(root, paths, previous && cache.snapshot)
  const eligible = paths.length > pageSize && !withFeatures && !result.limited && !result.skipped
  const stateKey = eligible ? JSON.stringify([state.positions, state.links]) : null
  if (eligible && previous && cache.snapshot) {
    const updated = await refreshBodies(root, cache, paths, fileStats, stateKey)
    if (updated) return updated
  }
  cache.snapshot = null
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
  const modified = {}
  const symbols = {}
  const features = withFeatures ? { files:{}, limited:false, skipped:0 } : undefined
  let featureBudget = 48000
  let remainingSymbols = 24000
  let remainingCachedRefs = maxReferences
  let unresolved = 0
  let computed = 0
  let occurrenceCount = 0
  let bytes = 0, extraBytes = 0, linksOnlyCount = 0
  let errors = 0
  const metadata = new Map()
  const configIssues = new Set()
  const missingImports = []
  let resolver
  // Read configuration first. Recreate resolution from cached facts on every
  // scan so edits to paths or manifests never require reparsing importers.
  const configs = [], sources = []
  paths.forEach((id,i) => (isMetadata(id) ? configs : sources).push(i))
  for (const index of configs.concat(sources)) {
    const source = paths[index]
    const config = isMetadata(source)
    try {
      const info = fileStats[index]
      if (info.error) throw info.error
      modified[source] = info.modified
      if (!config && !isScript(source) && !/\.(py|md|mdx|markdown|c|cc|cpp|cxx|h|hpp|s?css)$/i.test(source)) continue
      const size = info.size
      if (!info.file || size > 512 * 1024) {
        result.skipped++
        continue
      }
      // Keep the full-detail budget fixed. Beyond it, parse scripts one at
      // a time, retaining file references and locations only. Never keep
      // their source, AST, symbols, binding tables or feature records.
      const linksOnly = bytes + size > detailBytes
      if (linksOnly) {
        result.limited = true
        if (config || !isScript(source) || extraBytes + size > extraScriptBytes) {
          result.skipped++
          continue
        }
        extraBytes += size
        if (features) features.limited = true
      } else bytes += size
      const stamp = info.stamp + ':' + linksOnly
      const wantsFeatures = withFeatures && isScript(source) && fileRole(source) === 'Source'
      const trace = wantsFeatures && !linksOnly && featureBudget > 0
      if (wantsFeatures && !trace) features.limited = true
      let entry = previous?.get(source)
      if (entry?.stamp === stamp && entry.syntaxError) {
        files.set(source, entry)
        stats.cacheHits++
        errors++
        continue
      }
      if (entry?.stamp === stamp && !(trace && !entry.analysis?.features)) {
        stats.cacheHits++
      } else {
        stats.reads++
        const text = await readFile(info.filePath, 'utf8')
        if (text.includes('\0')) { result.skipped++; continue }
        if (config) {
          try {
            const data = parseMetadata(source,text)
            if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error()
            entry = { stamp, data }
          } catch {
            configIssues.add(source)
            continue
          }
        } else if (isScript(source)) {
          stats.parses++
          try {
            entry = { stamp, analysis: analyzeScript(source, text, trace ? featureBudget : undefined, linksOnly) }
          } catch (error) {
            if (!(error instanceof SyntaxError)) throw error
            // Avoid retrying thousands of intentionally malformed fixtures
            // on every expansion. A file edit invalidates this marker.
            files.set(source, { stamp, syntaxError:true })
            errors++
            continue
          }
        } else {
          entry = { stamp, text, revision: revisionOf(text) }
        }
      }
      if (linksOnly) linksOnlyCount++
      const facts = entry.analysis?.features
      if (facts) {
        const size = facts.items.length + facts.calls.length
        if (features) {
          if (facts.skipped) features.skipped++
          if (facts.limited || size > featureBudget) features.limited = true
          if (size <= featureBudget) features.files[source] = facts
        }
        featureBudget -= size
      }
      // Don't retain unbounded symbol or occurrence lists beyond scan limits.
      if (!entry.analysis || (!facts?.limited && featureBudget >= 0 && entry.analysis.symbols.length <= remainingSymbols &&
          entry.analysis.refs.length <= remainingCachedRefs)) {
        files.set(source, entry)
        remainingCachedRefs -= entry.analysis?.refs.length || 0
      }
      if (config) {
        metadata.set(source,entry.data)
        continue
      }
      const link = (target, kind, location) => {
        if (!target || source === target) return
        const key = source + '\0' + target + '\0' + kind
        if (!edges.has(key)) {
          if (edges.size >= maxLinks) { result.limited = true; return }
          edges.set(key, { source, target, kind, origin: location ? 'parsed' : 'pattern', occurrences: [] })
        }
        if (location) {
          if (++occurrenceCount > maxReferences) result.limited = true
          else edges.get(key).occurrences.push(location)
        }
        return edges.get(key)
      }
      const { analysis } = entry
      if (analysis) {
        if (analysis.invalid) errors++
        revisions[source] = analysis.revision
        if (analysis.symbols.length > remainingSymbols) result.limited = true
        symbols[source] = analysis.symbols.slice(0, remainingSymbols)
        remainingSymbols -= symbols[source].length
        computed += analysis.computed
        resolver ??= createResolver(metadata, find, id => configIssues.add(id))
        for (const ref of analysis.refs) {
          const resolved = resolver(source,ref)
          if (!resolved) continue
          const { target, via, sibling } = resolved
          if (!target) {
            unresolved++
            if (missingImports.length < 100) missingImports.push({
              source, via, range: ref.range, specifier: ref.specifier.slice(0,160),
            })
          } else {
            const edge = link(target,ref.kind,{ ...ref.range, via, ...(sibling && { sibling }) })
            if (edge) edge.typeOnly = (edge.typeOnly ?? true) && !!ref.range.typeOnly
          }
        }
      } else {
        revisions[source] = entry.revision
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
  for (const edge of edges.values()) if (edge.anchors) edge.anchors = [...edge.anchors]
  const links = [...edges.values(), ...manual]
  // Keep the current map stable across source edits and manual links.
  // Include manual edges in fresh layouts and explicit Auto layout requests.
  const layoutKey = paths.length > pageSize ? JSON.stringify(paths)
    : JSON.stringify([paths, Array.from(edges.values(), l => [l.source, l.target])])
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
  const coverage = { analyzed: Object.keys(revisions).length, linksOnly: linksOnlyCount }
  const graph = { expansion, coverage, features, packages: projectHints(metadata, find), nodes, links, frames, pins, stats, modified, revisions, symbols, computed, unresolved, missingImports,
    configIssues: [...configIssues], errors, skipped: result.skipped, limited: result.limited }
  if (eligible && !graph.limited && !graph.errors && !graph.skipped && !graph.configIssues.length) {
    cache.snapshot = { graph, stats:fileStats, paths, bytes, symbolCount:24000 - remainingSymbols, stateKey }
  }
  return graph
}
