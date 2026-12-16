import { validateTasks } from '../shared/tasks.mjs'
import { lstat, mkdir, readFile, rename, unlink, writeFile } from 'node:fs/promises'
import { join, posix } from 'node:path'
import { createHash, randomUUID } from 'node:crypto'

const limit = 16 * 1024 * 1024
const digest = text => createHash('sha256').update(text).digest('hex')
const text = s => typeof s === 'string' && !!s.trim() && s.length <= 4096
const path = s => text(s) && s !== '.' && !s.endsWith('/') && !s.startsWith('/') && !/[\\:\0]/.test(s) &&
  posix.normalize(s) === s && !s.startsWith('../') && s !== '..'
const number = n => Number.isFinite(n) && Math.abs(n) < 1e8
const point = p => number(p?.x) && number(p?.y)
const camera = c => c == null || (point(c) && number(c.k) && c.k > 0 && c.k <= 4)
const distinct = (items, key) => new Set(items.map(key)).size === items.length
function validShape(s) {
  if (!text(s?.id) || !point(s) || typeof s.color !== 'string' || !/^#[a-f0-9]{6}$/i.test(s.color)) return false
  if (s.type !== 'sticky' && s.type !== 'text' && s.text != null) return false
  if (s.type === 'pen') return Array.isArray(s.points) && s.points.length && s.points.every(point)
  if (s.type === 'card') return path(s.file)
  if (s.type === 'group') return text(s.group) && text(s.name)
  if (s.type === 'sticky' || s.type === 'text') return text(s.text)
  if (s.type === 'arrow') return number(s.w) && number(s.h) && (!s.from || text(s.from)) && (!s.to || text(s.to))
  return ['rect','ellipse'].includes(s.type) && number(s.w) && number(s.h)
}

export function validateWorkspace(data) {
  const valid = data?.version === 1 && Array.isArray(data.groups) && Array.isArray(data.layouts) &&
    Array.isArray(data.boards) && data.groups.every(g => text(g?.id) && /^:[a-z0-9-]+\/$/i.test(g?.id) &&
      text(g.name) && Array.isArray(g.files) && g.files.every(path)) &&
    distinct(data.groups, g => g.id) && distinct(data.groups, g => g.name.toLowerCase()) &&
    distinct(data.groups.flatMap(g => g.files), f => f) &&
    data.layouts.every(l => text(l?.name) && typeof l.custom === 'boolean' && Array.isArray(l.expanded) && l.expanded.every(text) &&
      Array.isArray(l.positions) && l.positions.every(p => Array.isArray(p) && text(p[0]) && point(p[1])) &&
      camera(l.camera) && typeof l.options?.arrows === 'boolean' && typeof l.options?.colors === 'boolean') &&
    distinct(data.layouts, l => l.name.toLowerCase()) &&
    data.boards.every(b => text(b?.id) && (b.file === null || path(b.file)) &&
      (b.symbol == null || (b.file && text(b.symbol.name) && ['class','function','value'].includes(b.symbol.kind))) &&
      Array.isArray(b.items) && b.items.every(validShape) && distinct(b.items, s => s.id)) &&
    distinct(data.boards, b => b.id) &&
    distinct(data.boards.filter(b => !b.detached), b => JSON.stringify([b.file,b.symbol?.name,b.symbol?.kind]))
  if (!valid) throw new Error('Invalid workspace data. Check .sketch/workspace.json.')
  if (data.tasks !== undefined) validateTasks(data.tasks, path)
}

export async function loadWorkspace(root) {
  const dir = join(root, '.sketch')
  const file = join(dir, 'workspace.json')
  try {
    if (!(await lstat(dir)).isDirectory()) throw new Error('Expected a local .sketch folder.')
    const info = await lstat(file)
    if (!info.isFile() || info.size > limit) throw new Error('Invalid workspace file.')
    const raw = await readFile(file, 'utf8')
    const data = JSON.parse(raw)
    validateWorkspace(data)
    return { data, revision: digest(raw) }
  } catch (err) {
    if (err.code !== 'ENOENT') throw err
    return { data: { version: 1, groups: [], layouts: [], boards: [] }, revision: null }
  }
}

// Keep all user-authored paths portable. Missing drawings remain available
// in Overview after deletion, so the user can recover or reattach them.
export function remapWorkspace(data, source, target) {
  const matches = id => id === source || id?.startsWith(source + '/')
  const move = id => matches(id) ? target && target + id.slice(source.length) : id
  return {
    ...data,
    ...(data.tasks && { tasks: data.tasks.map(t => ({
      ...t, files: [...new Set(t.files.map(move).filter(Boolean))],
    })) }),
    groups: data.groups.map(g => ({ ...g, files: g.files.map(move).filter(Boolean) })),
    layouts: data.layouts.map(l => ({ ...l, expanded: l.expanded.map(move).filter(Boolean),
      positions: l.positions.map(([id, p]) => [move(id), p]).filter(([id]) => id) })),
    boards: data.boards.map(b => ({
      ...b, file: move(b.file) || b.file, detached: b.detached || (!target && matches(b.file)) || undefined,
      items: b.items.map(s => s.type === 'card' && matches(s.file)
        ? { ...s, file: move(s.file) || s.file, detached: s.detached || !target } : s),
    })),
  }
}

let pending = Promise.resolve()
export function changeWorkspace(root, change) {
  async function apply() {
    const current = await loadWorkspace(root)
    const data = change(current)
    validateWorkspace(data)
    const raw = JSON.stringify(data)
    if (raw === JSON.stringify(current.data)) return current
    if (Buffer.byteLength(raw) > limit) throw new Error('Workspace exceeds 16 MiB. Export or simplify your board.')
    const dir = join(root, '.sketch')
    await mkdir(dir, { recursive: true })
    const tmp = join(dir, randomUUID() + '.tmp')
    try {
      await writeFile(tmp, raw, { flag: 'wx' })
      await rename(tmp, join(dir, 'workspace.json'))
    } finally {
      await unlink(tmp).catch(() => {})
    }
    return { data, revision: digest(raw) }
  }
  pending = pending.then(apply, apply)
  return pending
}

export function saveWorkspace(root, revision, data) {
  return changeWorkspace(root, current => {
    if (current.revision !== revision) throw new Error('Workspace changed on disk. Refresh before saving.')
    return data
  })
}
