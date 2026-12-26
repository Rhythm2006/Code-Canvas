import { posix } from 'node:path'
import { isBuiltin } from 'node:module'
import JSON5 from 'json5'
import { load, JSON_SCHEMA } from 'js-yaml'

const extensions = ['.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs', '.mts', '.cts', '.json', '.d.ts']
const relative = /^\.{1,2}(\/|$)/
const strings = value => Array.isArray(value) ? value.filter(v => typeof v === 'string') : []
const object = value => value && typeof value === 'object' && !Array.isArray(value)
export const isMetadata = id => /^(?:package|[tj]sconfig(?:\..+)?)\.json$/.test(posix.basename(id)) ||
  posix.basename(id) === 'pnpm-workspace.yaml'

export function parseMetadata(id, text) {
  if (id.endsWith('.yaml')) return load(text, { schema: JSON_SCHEMA })
  if (posix.basename(id) === 'package.json') return JSON.parse(text.replace(/^\uFEFF/, ''))
  return JSON5.parse(text)
}

// All lookups use the scanned file index. Never follow a path on disk, load
// project code, or walk into node_modules when resolving an import.
function local(dir, path) {
  if (typeof path !== 'string' || !path || /^([/\\]|\w+:)/.test(path)) return
  const id = posix.join(dir,path.replaceAll('\\','/')).replace(/\/$/, '')
  if (id !== '..' && !id.startsWith('../')) return id
}

// A paths target can contain at most one wildcard.
function substitute(value, capture) {
  if (typeof value !== 'string' || value.indexOf('*') !== value.lastIndexOf('*')) return
  return value.replace('*', () => capture ?? '')
}

function matchKey(table, name) {
  if (!object(table)) return
  if (Object.hasOwn(table,name)) return { value:table[name] }
  let best
  for (const key of Object.keys(table)) {
    const star = key.indexOf('*')
    if (star < 0 || star !== key.lastIndexOf('*') || key.length - 1 > name.length) continue
    if (best && best.star >= star) continue
    const suffix = key.slice(star + 1)
    if (name.startsWith(key.slice(0,star)) && name.endsWith(suffix))
      best = { star, value:table[key], capture:name.slice(star,name.length-suffix.length) }
  }
  return best
}

function workspacePackages(metadata) {
  const roots = []
  for (const [id,data] of metadata) {
    if (!id.endsWith('.yaml') && posix.basename(id) !== 'package.json') continue
    const paths = id.endsWith('.yaml') ? data.packages : data.workspaces?.packages ?? data.workspaces
    if (Array.isArray(paths)) roots.push({
      root: posix.dirname(id),
      patterns: strings(paths).map(s => s.replace(/^(!?)\.\//,'$1').replace(/\/$/,'')),
      packages: new Map(),
    })
  }
  for (const [id,data] of metadata) {
    if (posix.basename(id) !== 'package.json' || typeof data.name !== 'string') continue
    const dir = posix.dirname(id)
    for (const {root,patterns,packages} of roots) {
      const path = posix.relative(root,dir)
      if (!path || path === '..' || path.startsWith('../')) continue
      const matches = p => p.length <= 256 && /^[\w@./*?-]+$/.test(p) && posix.matchesGlob(path,p)
      if (!patterns.some(matches) || patterns.some(p => p.startsWith('!') && matches(p.slice(1)))) continue
      packages.set(data.name, packages.has(data.name) ? null : { dir, data })
    }
  }
  roots.sort((a,b) => b.root.length - a.root.length)
  return (source, name) => roots.find(({root,packages}) =>
    (root === '.' || source.startsWith(root + '/')) && packages.has(name))?.packages.get(name)
}

function exportTarget(value, kind, typeOnly) {
  if (typeof value === 'string') return value
  if (!object(value)) return
  const conditions = ['source',kind === 'require' ? 'require' : 'import','default']
  if (typeOnly) conditions.unshift('types')
  for (const name of conditions) {
    if (Object.hasOwn(value,name)) return exportTarget(value[name],kind,typeOnly)
  }
}

export function createResolver(metadata, find, warn) {
  const lookup = workspacePackages(metadata)
  const configs = new Map()
  function options(id, seen = new Set()) {
    if (configs.has(id)) return configs.get(id)
    if (seen.has(id) || seen.size >= 32) { warn(id); return {} }
    const data = metadata.get(id), dir = posix.dirname(id)
    const result = {}
    seen.add(id)
    for (const parent of strings([].concat(data.extends ?? []))) {
      const base = relative.test(parent) && local(dir,parent)
      const config = base && find(base,['','.json','/tsconfig.json'])
      if (!config || !metadata.has(config)) { warn(id); continue }
      Object.assign(result,options(config,seen))
    }
    seen.delete(id)
    const compiler = data.compilerOptions
    if (compiler?.baseUrl != null) {
      result.base = local(dir,compiler.baseUrl)
      if (!result.base) warn(id)
    }
    if (object(compiler?.paths)) {
      result.paths = compiler.paths
      result.origin = dir
    }
    configs.set(id,result)
    return result
  }
  const dirs = new Map()
  function nearest(dir) {
    if (!dirs.has(dir)) {
      const config = find(posix.join(dir,'tsconfig.json')) || find(posix.join(dir,'jsconfig.json'))
      dirs.set(dir,metadata.has(config) ? options(config) : dir === '.' ? {} : nearest(posix.dirname(dir)))
    }
    return dirs.get(dir)
  }
  function file(base, relativeImport = false) {
    if (!base) return
    const stem = base.replace(/\.([mc]?)js(x?)$/, '.$1ts$2')
    const direct = find(base) || (base !== stem && (find(stem) || find(stem + 'x'))) || find(base,extensions)
    if (direct) return direct
    // CommonJS directory imports consult main before index. Resolve one
    // level in the scanned tree only. A relative folder import may name
    // a sibling via main. Keep workspace package targets package-local.
    const main = metadata.get(posix.join(base,'package.json'))?.main
    const target = local(base,main)
    if (target && target !== base && (relativeImport || base === '.' || target.startsWith(base + '/'))) {
      const entry = find(target) || find(target,extensions) || find(posix.join(target,'index'),extensions)
      if (entry) return entry
    }
    return find(posix.join(base,'index'),extensions)
  }
  function workspace(pkg, sub, ref) {
    if (!pkg) return
    const {data,dir} = pkg
    const target = spec => {
      const path = local(dir,spec)
      if (path?.startsWith(dir + '/')) return file(path)
    }
    if (data.exports !== undefined) {
      const table = data.exports
      const match = object(table) && Object.keys(table).some(key => key.startsWith('.'))
        ? matchKey(table,sub ? './'+sub : '.') : !sub && { value:table }
      if (!match) return
      const spec = exportTarget(match.value,ref.kind,ref.range.typeOnly)
      if (spec?.startsWith('./')) return target(substitute(spec,match.capture))
      return
    }
    if (sub) return target(sub)
    return target(data.source) || (ref.range.typeOnly && target(data.types)) ||
      (ref.kind !== 'require' && target(data.module)) || target(data.main) || target('index')
  }
  return (source,ref) => {
    const dir = posix.dirname(source)
    const name = ref.specifier.replace(/(?!^)[?#].*$/, '')
    if (!name || isBuiltin(name) || /^(?:[a-z]+:|\/)/i.test(name)) return
    if (relative.test(name)) {
      // CommonJS can address a literal '#' directory. Don't truncate it
      // to './' and accidentally resolve the containing package's index.
      const spec = ref.kind === 'require' && ref.specifier.includes('/#') ? ref.specifier : name
      const base = local(dir,spec)
      const target = file(base,true)
      // Preserve the explicitly named implementation. TypeScript may resolve
      // the same statement to a sibling source file by extension substitution.
      const sibling = target && target === base && /\.[cm]?js$/.test(base)
        ? find(base.slice(0,-2) + 'ts', base.endsWith('.js') ? ['', 'x'] : ['']) : undefined
      return { target, via:'relative', ...(sibling && { sibling }) }
    }
    const config = nearest(dir)
    const { base, paths, origin } = config
    const alias = matchKey(paths,name)
    if (alias && !(Object.hasOwn(config,'base') && !base)) {
      for (const value of strings(alias.value)) {
        const spec = substitute(value,alias.capture)
        const target = file(local(base ?? origin,spec))
        if (target) return { target, via:'paths' }
      }
    }
    const direct = base && file(local(base,name))
    if (direct) return { target:direct, via:'baseUrl' }
    const parts = name.split('/')
    const pkg = parts.splice(0,name.startsWith('@') ? 2 : 1).join('/')
    const member = lookup(source,pkg)
    if (member !== undefined) return { target:workspace(member,parts.join('/'),ref), via:'workspace' }
    // Plain package names normally refer to external dependencies.
    if (alias && alias.star !== 0) return { via:'paths' }
  }
}
