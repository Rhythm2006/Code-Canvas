import { posix } from 'node:path'
import { fileRole } from '../shared/file-role.mjs'

const known = {
  react: 'React', vue: 'Vue', next: 'Next.js', nuxt: 'Nuxt', svelte: 'Svelte',
  '@angular/core': 'Angular', electron: 'Electron', express: 'Express',
  fastify: 'Fastify', '@nestjs/core': 'NestJS', 'react-native': 'React Native',
  '@sveltejs/kit': 'SvelteKit', astro: 'Astro',
}

// Keep the renderer payload small and independent of arbitrary package metadata.
// Resolve only indexed, package-local paths. Never load a package or run scripts.
export function projectHints(metadata, find) {
  const packages = []
  // Pass a ranking hint, never the raw package name or other metadata.
  const root = metadata.get('package.json')?.name
  const tokens = typeof root === 'string' ? root.toLowerCase().split(/[^a-z0-9]+/)
    .filter(s => s.length > 2 && !['root','monorepo','workspace','packages'].includes(s)) : []
  // Count once per consuming manifest. Ignore dev dependencies and examples
  // so a test harness cannot promote its tools over the library itself.
  const consumers = new Map()
  for (const [manifest, data] of metadata) {
    if (posix.basename(manifest) !== 'package.json' || fileRole(manifest) !== 'Configuration & data') continue
    const seen = new Set()
    for (const deps of [data.dependencies, data.peerDependencies]) {
      if (!deps || typeof deps !== 'object' || Array.isArray(deps)) continue
      for (const [name, spec] of Object.entries(deps)) {
        if (name !== data.name && typeof spec === 'string') seen.add(name)
      }
    }
    for (const name of seen) consumers.set(name, (consumers.get(name) || 0) + 1)
  }
  for (const [manifest, data] of metadata) {
    if (posix.basename(manifest) !== 'package.json') continue
    const dir = posix.dirname(manifest)
    const entries = new Map()
    let indexOutput = false
    function record(spec, field) {
      if (typeof spec !== 'string' || !spec || /^(?:[/\\]|\w+:)/.test(spec)) return
      const path = posix.join(dir, spec.replaceAll('\\', '/'))
      if (path.startsWith('../') || (dir !== '.' && !path.startsWith(dir + '/'))) return
      const id = find(path)
      if (!id && field !== 'bin' && /^(?:\.\/)?(?:dist\/|lib\/)?index\.[cm]?js$/.test(spec)) indexOutput = true
      if (id && !entries.has(id)) entries.set(id, field)
    }
    function conditions(value, depth = 0) {
      if (depth > 8) return
      if (typeof value === 'string') return record(value, 'exports')
      if (!value || typeof value !== 'object') return
      for (const [key, child] of Object.entries(value)) {
        if (!key.startsWith('.') && key !== 'types') conditions(child, depth + 1)
      }
    }
    record(data.source, 'source')
    conditions(data.exports && Object.hasOwn(data.exports, '.') ? data.exports['.'] : data.exports)
    for (const key of ['module', 'main', 'browser']) record(data[key], key)
    if (typeof data.bin === 'object' && data.bin) {
      for (const spec of Object.values(data.bin)) record(spec, 'bin')
    } else record(data.bin, 'bin')
    const stack = []
    for (const [name, label] of Object.entries(known)) {
      const field = ['dependencies', 'peerDependencies', 'devDependencies'].find(k =>
        typeof data[k]?.[name] === 'string')
      if (field) stack.push({ label, field })
    }
    const primary = dir !== '.' && (tokens.includes(posix.basename(dir).toLowerCase()) ||
      (tokens.length > 0 && root === data.name))
    const usedBy = consumers.get(data.name)
    packages.push({ manifest, entries: [...entries], stack, ...(primary && { primary }),
      ...(indexOutput && { indexOutput }), ...(usedBy && { usedBy }) })
  }
  return packages
}
