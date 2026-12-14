import assert from 'node:assert/strict'
import test from 'node:test'
import { firstExecutable, runCommand, terminal, uiPath } from '../src/main/platform.mjs'

test('normalizes drive and network paths for renderer keys', () => {
  assert.equal(uiPath('D:\\School work\\src\\a.js', 'win32'), 'D:/School work/src/a.js')
  assert.equal(uiPath('\\\\server\\share\\a.js', 'win32'), '//server/share/a.js')
  assert.equal(uiPath('/src/a\\b', 'darwin'), '/src/a\\b')
})

test('Windows tools skip Python Store aliases and handle CRLF', () => {
  assert.equal(firstExecutable('C:\\User\\Microsoft\\WindowsApps\\python.exe\r\nD:\\Tools\\python.exe\r\n', 'win32'),
    'D:\\Tools\\python.exe')
  assert.equal(firstExecutable('', 'win32'), null)
  assert.equal(terminal('win32', {}).enter, '\r')
  assert.match(terminal('win32', {}).shell, /powershell\.exe$/)
  assert.equal(terminal('win32').suffix, '.exe')
})

test('Windows PowerShell plans quote literal paths and guard each step', () => {
  const command = runCommand("D:\\Sam's [project]", [
    ['C:\\Program Files\\g++.exe', 'a & $b.cpp', '-o', 'out.exe'], ['out.exe'],
  ], 'win32')
  assert.equal(command, "Set-Location -LiteralPath 'D:\\Sam''s [project]'; if ($?) { & 'C:\\Program Files\\g++.exe' 'a & $b.cpp' '-o' 'out.exe'; if ($?) { & 'out.exe' } }")
})

test('macOS retains POSIX quoting, shell and success chaining', () => {
  assert.equal(terminal('darwin', {}).shell, '/bin/zsh')
  assert.equal(runCommand('/My Folder', [['/bin/node', "it's.js"]], 'darwin'),
    "cd '/My Folder' && '/bin/node' 'it'\\''s.js'")
})
