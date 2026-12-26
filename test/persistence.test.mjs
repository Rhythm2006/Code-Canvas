import test from 'node:test'
import assert from 'node:assert/strict'
import { join,basename } from 'node:path'
import { tmpdir } from 'node:os'
import { syncBuiltinESMExports } from 'node:module'
import fs from 'node:fs/promises'
import { readSettings, saveProjectFile, writeSettings } from '../src/main/persistence.mjs'
import { recoveryLabel } from '../src/shared/recovery.mjs'

async function project(t) {
  const root = await fs.mkdtemp(join(tmpdir(),'canvas-save-'))
  t.after(() => fs.rm(root,{recursive:true,force:true,maxRetries:3}))
  return root
}

test('an interrupted replacement keeps the original and a retry preserves executable permissions',async t => {
  const root = await project(t)
  const file = join(root,'run-me.js')
  await fs.writeFile(file,'original',{mode:0o750})
  const before = await fs.stat(file)
  const injected = t.mock.method(fs,'rename',async (temp,target) => {
    assert.equal(target,file)
    assert.equal(recoveryLabel(basename(temp)),'Recovery copy · run-me.js')
    assert.equal(await fs.readFile(temp,'utf8'),'draft')
    assert.equal(await fs.readFile(file,'utf8'),'original')
    throw Object.assign(new Error('No space left'),{code:'ENOSPC'})
  })
  syncBuiltinESMExports()
  try {
    await assert.rejects(saveProjectFile(root,file,'draft','original'),{code:'ENOSPC'})
  } finally {
    injected.mock.restore()
    syncBuiltinESMExports()
  }
  assert.deepEqual(await fs.readdir(root),['run-me.js'])
  assert.equal(await fs.readFile(file,'utf8'),'original')
  await saveProjectFile(root,file,'retry','original')
  assert.equal(await fs.readFile(file,'utf8'),'retry')
  assert.equal((await fs.stat(file)).mode,before.mode)
  assert.equal(recoveryLabel('notes.tmp'),null)
})

test('concurrent saves use the latest committed baseline and never resurrect deleted sources',async t => {
  const root = await project(t)
  const file = join(root,'index.ts')
  await fs.writeFile(file,'initial')
  const first = saveProjectFile(root,file,'first','initial')
  const second = saveProjectFile(root,file,'second','initial')
  await first
  await assert.rejects(second,/changed on disk/)
  assert.equal(await fs.readFile(file,'utf8'),'first')
  await fs.unlink(file)
  await assert.rejects(saveProjectFile(root,file,'third','first'),/changed on disk/)
  assert.deepEqual(await fs.readdir(root),[])
})

test('external drawings and the local edits survive a collision in separate files',async t => {
  const root = await project(t)
  const dir = join(root,'.sketch'), file = join(dir,'drawings.json')
  await saveProjectFile(root,file,'{}',null)
  await fs.writeFile(file,'{"external":1}')
  for (const expected of ['{}',null]) {
    const {copy} = await saveProjectFile(root,file,'{"local":2}',expected)
    assert.match(copy,/^drawings-conflict-[a-f\d-]+\.json$/)
    assert.equal(await fs.readFile(join(dir,copy),'utf8'),'{"local":2}')
    assert.equal(await fs.readFile(file,'utf8'),'{"external":1}')
  }
})

test('failed or linked saves never redirect edits outside the project',async t => {
  const root = await project(t), outside = await project(t)
  const target = join(outside,'target.txt'), alias = join(root,'alias.txt')
  await fs.writeFile(target,'original')
  await fs.link(target,alias)
  await assert.rejects(saveProjectFile(root,alias,'edited','original'),/linked/)
  await fs.symlink(outside,join(root,'folder'),'junction')
  await assert.rejects(saveProjectFile(root,join(root,'folder','target.txt'),'edited','original'),/outside/)
  await fs.symlink(outside,join(root,'.sketch'),'junction')
  await assert.rejects(saveProjectFile(root,join(root,'.sketch','drawings.json'),'{}',null),/local/)
  assert.equal(await fs.readFile(target,'utf8'),'original')
  assert.deepEqual(await fs.readdir(outside),['target.txt'])
})

test('an unreadable session falls back to the last valid settings without rotating bad data',async t => {
  const root = await project(t), path = join(root,'settings.json')
  const stable = {lastRoot:root,openFiles:[join(root,'one.js')],mode:'code'}
  writeSettings(path,stable)
  writeSettings(path,{...stable,mode:'graph'})
  assert.equal(readSettings(path).mode,'graph')
  for (const damaged of ['{broken','null','[]','{"recentProjects":[null]}','{"windowBounds":{"width":"bad"}}']) {
    await fs.writeFile(path,damaged)
    assert.deepEqual(readSettings(path),stable)
  }
  writeSettings(path,{...stable,openFiles:[]})
  assert.deepEqual(readSettings(join(root,'settings.backup.json')),stable)
  assert.deepEqual(readSettings(path).openFiles,[])
})
