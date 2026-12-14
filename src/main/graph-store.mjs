import { lstat, mkdir, readFile, rename, unlink, writeFile } from 'node:fs/promises'
import { join, posix } from 'node:path'
import { randomUUID } from 'node:crypto'

// Only user-authored data is versioned. Never overwrite an unreadable sidecar.
const validId = id => typeof id === 'string' && id && !id.startsWith('/') &&
  !id.includes('\\') && !id.includes(':') && posix.normalize(id) === id &&
  id !== '..' && !id.startsWith('../')
const point = p => Number.isFinite(p?.x) && Number.isFinite(p?.y)

export async function readGraphState(root) {
  const dir = join(root, '.sketch')
  const file = join(dir, 'graph.json')
  try {
    if (!(await lstat(dir)).isDirectory()) throw new Error('Expected a local .sketch directory.')
    const info = await lstat(file)
    if (!info.isFile() || info.size > 2_000_000) throw new Error('Invalid graph sidecar.')
    const data = JSON.parse(await readFile(file, 'utf8'))
    if (data.version !== 1 || !Array.isArray(data.links) ||
        !data.links.every(l => validId(l?.source) && validId(l?.target)) ||
        !data.positions || !Object.entries(data.positions).every(([id, p]) => validId(id) && point(p))) {
      throw new Error('Invalid graph sidecar.')
    }
    return data
  } catch (err) {
    if (err.code === 'ENOENT') return { version: 1, links: [], positions: {} }
    throw err
  }
}

export function updateState(data, { type, source, target, position }) {
  if (type === 'layout') return { ...data, positions: {} }
  if (!validId(source)) throw new Error('Invalid file path.')
  if (type === 'move' && point(position)) {
    return { ...data, positions: { ...data.positions, [source]: { x: position.x, y: position.y } } }
  }
  if (type === 'delete' || type === 'rename') {
    if (type === 'rename' && !validId(target)) throw new Error('Invalid destination.')
    const remap = id => id === source || id.startsWith(source + '/')
      ? (type === 'delete' ? null : target + id.slice(source.length)) : id
    const links = data.links.map(l => ({ source: remap(l.source), target: remap(l.target) }))
      .filter(l => l.source && l.target)
    const positions = Object.fromEntries(Object.entries(data.positions)
      .map(([id, p]) => [remap(id), p]).filter(([id]) => id))
    return { ...data, links, positions }
  }
  if (!validId(target) || source === target || !['link', 'unlink'].includes(type)) {
    throw new Error('Invalid graph link.')
  }
  const links = data.links.filter(l => l.source !== source || l.target !== target)
  if (type === 'link') links.push({ source, target })
  return { ...data, links }
}

// Serialize edits, including a rapid sequence of drags and filesystem changes.
let pending = Promise.resolve()
export function editGraph(root, edit) {
  const apply = async () => {
    const current = await readGraphState(root)
    const next = updateState(current, edit)
    const text = JSON.stringify(next)
    if (text === JSON.stringify(current)) return next
    if (Buffer.byteLength(text) > 2_000_000) throw new Error('Graph sidecar is full.')
    const dir = join(root, '.sketch')
    await mkdir(dir, { recursive: true })
    const temp = join(dir, randomUUID() + '.tmp')
    await writeFile(temp, text, { flag: 'wx' })
    try {
      await rename(temp, join(dir, 'graph.json'))
    } finally {
      await unlink(temp).catch(() => {})
    }
    return next
  }
  pending = pending.then(apply, apply)
  return pending
}
