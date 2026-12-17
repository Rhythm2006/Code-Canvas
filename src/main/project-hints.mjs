import { posix } from 'node:path'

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
  for (const [manifest, data] of metadata) {
    if (posix.basename(manifest) !== 'package.json') continue
    const dir = posix.dirname(manifest)
    const entries = new Map()
    function record(spec, field) {
      if (typeof spec !== 'string' || !spec || /^(?:[/\\]|\w+:)/.test(spec)) return
      const path = posix.join(dir, spec.replaceAll('\\', '/'))
      if (path.startsWith('../') || (dir !== '.' && !path.startsWith(dir + '/'))) return
      const id = find(path)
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
    packages.push({ manifest, entries: [...entries], stack })
  }
  return packages
}
