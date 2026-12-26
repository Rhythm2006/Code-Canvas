// Only disposable profiles. Pass --stable <built v1.0.0 tree> for an actual
// source-to-source upgrade. Installed smoke runs use the same profile format.
const { _electron } = require('playwright-core')
const assert = require('node:assert/strict')
const { mkdir, mkdtemp, copyFile, readFile, writeFile, rm, readdir } = require('node:fs/promises')
const { tmpdir } = require('node:os')
const { join, resolve } = require('node:path')
const { once } = require('node:events')

async function recovery(executable, stable) {
  const temp = await mkdtemp(join(tmpdir(),'canvas-recovery-'))
  const root = join(temp,'Class project')
  const profile = join(temp,'Profile')
  const settings = join(profile,'settings.json')
  const entry = join(root,'entry.ts')
  const drawings = join(root,'.sketch','drawings.json')
  const paths = [entry,drawings,settings]
  const backup = i => join(temp,'backup-'+i)
  const errors = []
  let app, page
  const button = name => page.getByRole('button',{name,exact:true})
  async function launch(previous = false) {
    app = await _electron.launch({
      executablePath: executable ? resolve(executable) : require('electron'),
      args: ['--user-data-dir='+profile,
        ...(process.platform === 'linux' ? ['--ozone-platform=headless','--disable-gpu','--no-sandbox'] : []),
        ...(executable ? [] : [previous ? resolve(stable) : '.'])],
    })
    page = await app.firstWindow()
    page.setDefaultTimeout(30000)
    page.on('pageerror',e => errors.push(e.message))
    if (previous) assert.equal(await app.evaluate(({app}) => app.getVersion()),'1.0.0')
  }
  async function quit() {
    await app.close()
    app = null
  }
  async function draw(file) {
    await button('Draw').click()
    await page.waitForTimeout(650)
    const area = await page.locator('.workspace').boundingBox()
    await page.keyboard.press('r')
    await page.mouse.move(area.x+area.width*.46,area.y+area.height*.48)
    await page.mouse.down()
    await page.mouse.move(area.x+area.width*.66,area.y+area.height*.64,{steps:6})
    await page.mouse.up()
    await page.locator('.tree-row').filter({hasText:file}).locator('.tree-pencil').waitFor()
  }
  async function edit(value) {
    await page.locator('.monaco-editor .view-lines').first().click({position:{x:20,y:9}})
    await page.keyboard.press('ControlOrMeta+a')
    await page.keyboard.insertText(value)
    await page.locator('.tab-dot.on').waitFor()
  }
  try {
    await mkdir(root)
    await mkdir(profile)
    // Suppress migration from any real legacy profile on the test machine.
    await writeFile(settings,'{}')
    await writeFile(entry,"import './helper'\n")
    await writeFile(join(root,'helper.ts'),'export const total = 1')
    await launch(!!stable)
    const welcome = page.locator('.welcome-open')
    await welcome.waitFor()
    await app.evaluate(({dialog}) => {
      dialog.showOpenDialog = async () => ({ canceled:true, filePaths:[] })
    })
    await welcome.click()
    await welcome.waitFor()
    await app.evaluate(({dialog},folder) => {
      dialog.showOpenDialog = async () => ({ canceled:false, filePaths:[folder] })
    },root)
    await welcome.click()
    const tree = page.locator('.file-tree')
    await tree.getByText('entry.ts',{exact:true}).waitFor()
    if (!stable) {
      await page.locator('.project-intro').getByText('Where should I start?').click()
      await page.getByText('System overview',{exact:true}).waitFor()
      await button('Code').click()
    }
    await tree.getByText('helper.ts',{exact:true}).click()
    await tree.getByText('entry.ts',{exact:true}).click()
    await page.locator('.monaco-editor').first().waitFor()
    await draw('entry.ts')
    await button('Code').click()
    // Wait for the previous version's debounced writes on disk before
    // closing it. A visible pencil can precede the actual sidecar.
    for (let i=0;i<100;i++) {
      await page.waitForTimeout(100)
      const saved = await readFile(drawings,'utf8').catch(() => '')
      const state = await readFile(settings,'utf8').catch(() => '')
      if (saved.includes('rectangle') && state.includes('entry.ts') && state.includes('"code"')) break
    }
    assert.ok((await readFile(drawings,'utf8')).includes('rectangle'))
    await quit()
    assert.equal(JSON.parse(await readFile(settings,'utf8')).openFiles.length,2)
    assert.ok(Object.values(JSON.parse(await readFile(drawings,'utf8'))).some(s => s.elements.length))
    for (const [i,path] of paths.entries()) await copyFile(path,backup(i))
    console.log('First open, cancellation, tabs, sketch and backup passed.',stable ? 'Source version 1.0.0' : 'Current build')

    await launch()
    await page.locator('.tab.active').getByText('entry.ts').waitFor()
    await page.locator('.tree-pencil').first().waitFor()
    assert.equal(await page.locator('.tab-name').count(),2)
    for (const i of [0,1]) assert.deepEqual(await readFile(paths[i]),await readFile(backup(i)))
    await page.evaluate(async () => {
      const root = await window.api.getProjectRoot()
      await window.api.editGraph(root,{type:'move',source:'entry.ts',position:{x:7,y:11}})
      const {data,revision} = await window.api.loadWorkspace(root)
      data.groups.push({id:':core/',name:'Core',files:['entry.ts']})
      await window.api.saveWorkspace(root,revision,data)
    })
    await edit('// last committed edit')
    await button('Save all').click()
    await page.locator('.tab-dot.on').waitFor({state:'detached'})
    assert.equal(await readFile(entry,'utf8'),'// last committed edit')

    // Pause only this test process at the final rename. A marker in memory
    // lets the parent terminate it at a deterministic point in the save.
    await app.evaluate(({app},file) => {
      const fs = process.getBuiltinModule('node:fs/promises')
      const rename = fs.rename
      fs.rename = (from,to) => {
        if (to !== file) return rename(from,to)
        app.stagedFile = from
        return new Promise(() => {})
      }
    },entry)
    await edit('// interrupted edit')
    await button('Save all').click()
    let staged
    for (let i=0; i<100 && !staged; i++) {
      await page.waitForTimeout(50)
      staged = await app.evaluate(({app}) => app.stagedFile)
    }
    assert.ok(staged,'Save did not reach the rename boundary')
    assert.equal(await readFile(staged,'utf8'),'// interrupted edit')
    // On Windows Playwright launches through cmd.exe. Killing only that
    // wrapper leaves Electron running with the profile lock still held.
    const mainPid = await app.evaluate(() => process.pid)
    const child = app.process()
    const exited = once(child,'exit',{signal:AbortSignal.timeout(20000)})
    process.kill(mainPid,'SIGKILL')
    await exited
    console.log('Terminated the test Electron process at the save boundary.')
    app = null
    assert.equal(await readFile(entry,'utf8'),'// last committed edit')
    await launch()
    await page.locator('.tab.active').getByText('entry.ts').waitFor()
    await page.locator('.view-lines').getByText(/last.committed.edit/).first().waitFor()
    assert.equal(await page.locator('.tab-name').count(),2)
    await page.locator('.tree-pencil').first().waitFor()
    assert.deepEqual(await readFile(drawings),await readFile(backup(1)))
    const graph = JSON.parse(await readFile(join(root,'.sketch','graph.json'),'utf8'))
    assert.deepEqual(graph.positions['entry.ts'],{x:7,y:11})
    const workspace = await page.evaluate(async () => window.api.loadWorkspace(await window.api.getProjectRoot()))
    assert.equal(workspace.data.groups[0].name,'Core')
    await page.locator('.file-tree').getByText('Recovery copy · entry.ts',{exact:true}).click()
    await page.locator('.view-lines').getByText(/interrupted.edit/).first().waitFor()
    assert.equal(await readFile(entry,'utf8'),'// last committed edit')
    await page.locator('.tab.active .tab-close').click()
    await page.locator('.tabs-strip').getByText('entry.ts',{exact:true}).click()
    await edit('// edit after restart')
    await button('Save all').click()
    await page.locator('.tab-dot.on').waitFor({state:'detached'})
    assert.equal(await readFile(entry,'utf8'),'// edit after restart')
    await page.locator('.tabs-strip').getByText('helper.ts',{exact:true}).click()
    await quit()
    assert.match(JSON.parse(await readFile(settings,'utf8')).activePath,/helper\.ts$/)
    console.log('Forced stop during save, restart, saved project data, retry and immediate quit passed.')

    await writeFile(settings,'{truncated')
    await launch()
    await page.locator('.tab.active').getByText('helper.ts').waitFor()
    assert.equal(await page.locator('.tab-name').count(),2)
    assert.ok((await readdir(profile)).includes('settings.backup.json'))
    // A second tool changes the scene after the beta has loaded it.
    await writeFile(drawings,'{"keep":{}}')
    await draw('helper.ts')
    const modal = page.getByRole('dialog')
    await modal.getByText(/Drawings changed on disk/).waitFor()
    const [copy] = (await modal.innerText()).match(/drawings-conflict-[a-f0-9-]+\.json/)
    const local = JSON.parse(await readFile(join(root,'.sketch',copy),'utf8'))
    assert.ok(local[entry.replaceAll('\\','/')].elements.length)
    assert.ok(local[join(root,'helper.ts').replaceAll('\\','/')].elements.length)
    await modal.getByText('OK',{exact:true}).click()
    await quit()
    assert.equal(await readFile(drawings,'utf8'),'{"keep":{}}')
    console.log('Concurrent drawing change preserved both versions.')
    assert.deepEqual(errors,[])
    for (const [i,path] of paths.entries()) await copyFile(backup(i),path)
    assert.equal(await readFile(entry,'utf8'),"import './helper'\n")
    console.log('Damaged settings fallback and restore from backup passed.')
  } finally {
    if (app) {
      await app.evaluate(({BrowserWindow}) => {
        for (const win of BrowserWindow.getAllWindows()) win.destroy()
      }).catch(() => {})
      await app.close().catch(() => {})
    }
    await rm(temp,{recursive:true,force:true,maxRetries:5})
  }
}
module.exports = recovery
if (require.main === module) {
  const stable = process.argv[2] === '--stable'
  recovery(stable ? null : process.argv[2],stable && process.argv[3])
    .catch(err => { console.error(err); process.exitCode=1 })
}
