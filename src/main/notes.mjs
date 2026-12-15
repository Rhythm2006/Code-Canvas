import { lstat, mkdir, writeFile } from 'node:fs/promises'
import { join, posix } from 'node:path'

// Notes are portable Markdown inside the project. Create exclusively, even
// if two windows submit the same title or a symlink occupies the filename.
export async function createNote(root, { title, file, symbol }) {
  if (typeof title !== 'string') throw new Error('Enter a note title.')
  const name = title.trim().replace(/\.md$/i, '').trim()
  if (!name || name.length > 100 || /[<>:"/\\|?*\x00-\x1f]/.test(name) || name.endsWith('.') ||
      /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\.|$)/i.test(name)) {
    throw new Error('Use a valid filename of up to 100 characters for the title.')
  }
  if (!file || posix.normalize(file) !== file || file.startsWith('/') || file.startsWith('../') ||
      /[\\:\x00-\x1f]/.test(file) || !(await lstat(join(root, file))).isFile()) throw new Error('Invalid note target.')
  if (symbol && !/^[$_\p{ID_Start}][$\u200C\u200D\p{ID_Continue}]*$/u.test(symbol)) throw new Error('Invalid declaration name.')
  const path = file.split('/').map(encodeURIComponent).join('/')
  const content = '# ' + name + '\n\n[[/' + path + (symbol ? '#' + symbol : '') + ']]\n\n'
  const dir = join(root, 'notes')
  await mkdir(dir, { recursive: true })
  if (!(await lstat(dir)).isDirectory()) throw new Error('Expected a local notes folder.')
  const id = 'notes/' + name + '.md'
  try {
    await writeFile(join(root, id), content, { flag: 'wx' })
  } catch (err) {
    if (err.code === 'EEXIST') throw new Error('This note already exists. Choose a different title.')
    throw err
  }
  return { id, content }
}
