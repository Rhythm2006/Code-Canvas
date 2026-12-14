import { readFile, readdir, lstat } from 'node:fs/promises'
import { posix, join } from 'node:path'
import { parse } from '@babel/parser'
import { forceSimulation, forceLink, forceManyBody, forceCollide, forceX, forceY } from 'd3-force'

import { IGNORED } from './ignored.mjs'

const skip = new Set([...IGNORED, 'build', 'release', 'target', 'coverage', '.next', '__pycache__', '.venv', 'venv', 'vendor'])
const script = /\.[cm]?[jt]sx?$/i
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
      } else if (e.isFile() && (script.test(id) || textFile.test(id)) &&
          !/(^|\/)(package-lock\.json|pnpm-lock\.yaml|.*\.min\.js)$/.test(id)) {
        if (paths.length === maxFiles) return { paths, skipped, limited: true }
        paths.push(id)
      }
    }
  }
  return { paths, skipped, limited }
}

// Only inspect literal references. Never execute or import project code.
function scripts(id, text, add) {
  const plugins = []
  if (/\.[cm]?tsx?$/i.test(id)) plugins.push('typescript')
  if (!/\.[cm]?ts$/i.test(id)) plugins.push('jsx')
  const ast = parse(text, {
    sourceType: 'unambiguous', plugins, errorRecovery: true,
    createImportExpressions: true, attachComment: false,
  })
  const visit = node => {
    if (!node || typeof node !== 'object') return
    if (node.type === 'ImportDeclaration' || node.type === 'ImportExpression') {
      add(node.source, 'import')
    } else if (node.type === 'ExportAllDeclaration' || node.type === 'ExportNamedDeclaration') {
      add(node.source, 're-export')
    } else if (node.type === 'CallExpression' && node.callee.name === 'require') {
      add(node.arguments[0], 'require')
    } else if (node.type === 'TSExternalModuleReference') {
      add(node.expression, 'require')
    }
    for (const child of Object.values(node)) {
      if (Array.isArray(child)) child.forEach(visit)
      else if (child?.type) visit(child)
    }
  }
  visit(ast.program)
  return ast.errors.length
}

function references(id, text, find, uniqueName, link) {
  const dir = posix.dirname(id)
  const local = name => posix.join(dir, name)
  if (script.test(id)) {
    return scripts(id, text, (node, kind) => {
      if (node?.type !== 'StringLiteral' || !/^\.{1,2}(\/|$)/.test(node.value)) return
      const base = local(node.value.split(/[?#]/)[0])
      const stem = base.replace(/\.([mc]?)js(x?)$/, '.$1ts$2')
      link(find(base) || (base !== stem && (find(stem) || find(stem + 'x'))) ||
        find(base, extensions) || find(posix.join(base, 'index'), extensions), kind)
    })
  }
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
export function layout(paths, edges, positions) {
  const nodes = paths.map(id => ({ id, fx: positions[id]?.x, fy: positions[id]?.y }))
  const links = edges.map(({ source, target }) => ({ source, target }))
  forceSimulation(nodes).stop()
    .force('links', forceLink(links).id(n => n.id).distance(128))
    .force('charge', forceManyBody().strength(-550))
    .force('spacing', forceCollide(51))
    .force('x', forceX().strength(0.055))
    .force('y', forceY().strength(0.095))
    .tick(120)
  return nodes.map(({ id, x, y }) => ({ id, x, y }))
}

export async function buildGraph(root, state) {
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
  let bytes = 0
  let errors = 0
  for (const source of paths) {
    if (!script.test(source) && !/\.(py|md|mdx|markdown|c|cc|cpp|cxx|h|hpp|s?css)$/i.test(source)) continue
    const file = join(root, source)
    try {
      const info = await lstat(file)
      if (!info.isFile() || info.size > 512 * 1024 || bytes + info.size > 24 * 1024 * 1024) {
        result.skipped++
        continue
      }
      bytes += info.size
      const text = await readFile(file, 'utf8')
      if (text.includes('\0')) { result.skipped++; continue }
      const invalid = references(source, text, find, uniqueName, (target, kind) => {
        if (!target || source === target) return
        const key = source + '\0' + target + '\0' + kind
        if (edges.size < 6000) edges.set(key, { source, target, kind })
        else result.limited = true
      })
      if (invalid) errors++
    } catch (err) {
      if (err instanceof SyntaxError || err instanceof RangeError) errors++
      else if (err.code) result.skipped++
      else throw err
    }
  }
  const manual = state.links.filter(l => ids.has(key(l.source)) && ids.has(key(l.target)))
    .map(l => ({ source: find(l.source), target: find(l.target), kind: 'manual' }))
  const links = [...edges.values(), ...manual]
  const nodes = layout(paths, links, state.positions)
  return { nodes, links, errors, skipped: result.skipped, limited: result.limited }
}
