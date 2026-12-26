import { randomUUID } from 'node:crypto'
import { constants, readFileSync, renameSync, unlinkSync, writeFileSync } from 'node:fs'
import { access, link, lstat, mkdir, open, readFile, realpath, rename, unlink } from 'node:fs/promises'
import { basename, dirname, isAbsolute, join, relative, sep } from 'node:path'

function temporary(path) {
  // Keep enough of the name for manual recovery without exceeding the
  // common 255-byte component limit, even with four-byte characters.
  const name = Array.from(basename(path))
  const hint = name.length <= 44 ? name.join('') : name.slice(0,43).join('') + '…'
  return join(dirname(path), '.code-canvas-' + randomUUID() + '-' + hint + '.tmp')
}

async function inspect(path) {
  try {
    const info = await lstat(path)
    if (!info.isFile() || info.nlink !== 1) throw new Error('Cannot replace a linked file or directory. Save a separate copy.')
    return info
  } catch (err) {
    if (err.code === 'ENOENT') return null
    throw err
  }
}

// Serialize commits within this app. Check the original again after flushing
// the new bytes so edits made while a large snapshot is written are detected.
let pending = Promise.resolve()
export function saveProjectFile(root, path, content, expected) {
  const task = pending.then(() => commit(root,path,content,expected))
  pending = task.catch(() => {})
  return task
}

async function commit(root,path,content,expected) {
  const drawings = path === join(root,'.sketch','drawings.json')
  if (typeof content !== 'string' || (typeof expected !== 'string' && !(drawings && expected === null)))
    throw new Error('Missing file snapshot.')
  if (drawings) {
    await mkdir(dirname(path),{ recursive:true })
    if (!(await lstat(dirname(path))).isDirectory()) throw new Error('Expected a local .sketch directory.')
  }
  const dir = relative(await realpath(root),await realpath(dirname(path)))
  if (dir === '..' || dir.startsWith('..' + sep) || isAbsolute(dir)) throw new Error('Folder outside the open project.')
  const original = await inspect(path)
  if (original) await access(path,constants.W_OK)
  const temp = temporary(path)
  const handle = await open(temp,'wx',0o600)
  try {
    try {
      await handle.writeFile(content,'utf8')
      if (original && process.platform !== 'win32') await handle.chmod(original.mode & 0o777)
      await handle.sync()
    } finally {
      await handle.close()
    }
    const current = await inspect(path)
    const disk = current ? await readFile(path,'utf8') : null
    if (disk === content) return true
    if (disk !== expected || current?.ino !== original?.ino || current?.mode !== original?.mode) {
      if (!drawings) throw new Error('File changed on disk. Copy your edits, then reopen the file to compare versions.')
      // Do not overwrite an externally edited drawing or trap users in a
      // failed autosave loop. Preserve both versions and report the copy.
      const copy = 'drawings-conflict-' + randomUUID() + '.json'
      await rename(temp,join(dirname(path),copy))
      return { copy }
    }
    if (current) await rename(temp,path)
    else await link(temp,path) // exclusive publication of the first snapshot
    return true
  } finally {
    await unlink(temp).catch(() => {})
  }
}

// Settings contain session paths and UI preferences, never editor buffers.
// A malformed profile must not become the fallback for the next launch.
function readProfile(path) {
  try {
    const data = JSON.parse(readFileSync(path,'utf8'))
    if (!data || typeof data !== 'object' || Array.isArray(data)) return
    for (const key of ['openFiles','recentProjects']) {
      if (key in data && (!Array.isArray(data[key]) || data[key].some(p => typeof p !== 'string'))) return
    }
    if (data.lastRoot != null && typeof data.lastRoot !== 'string') return
    if (data.windowBounds && !['x','y','width','height'].every(k =>
      data.windowBounds[k] == null || Number.isSafeInteger(data.windowBounds[k]))) return
    return data
  } catch { return undefined }
}

const backup = path => join(dirname(path),'settings.backup.json')
export function readSettings(path) {
  return readProfile(path) ?? readProfile(backup(path)) ?? {}
}

function replaceProfile(path,data) {
  const temp = temporary(path)
  try {
    writeFileSync(temp,JSON.stringify(data,null,2),{flag:'wx',mode:0o600,flush:true})
    renameSync(temp,path)
  } finally {
    try { unlinkSync(temp) } catch { /* already moved */ }
  }
}

export function writeSettings(path,data) {
  const previous = readProfile(path)
  if (previous) replaceProfile(backup(path),previous)
  replaceProfile(path,data)
}
