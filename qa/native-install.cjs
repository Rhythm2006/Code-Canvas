// Run on a disposable hosted machine, once per installation scenario.
const assert = require('node:assert/strict')
const { execFileSync } = require('node:child_process')
const { mkdir, mkdtemp, readFile, writeFile, copyFile, rename } = require('node:fs/promises')
const { join,resolve } = require('node:path')
const { tmpdir } = require('node:os')
const { _electron } = require('playwright-core')
const { candidates,prior,verifyInstaller,digest,version } = require('./native-download.cjs')

const mac = process.platform === 'darwin'
const dest = resolve('release/installed')
const bundle = join(dest,'Code Canvas.app')
const exe = mac ? join(bundle,'Contents/MacOS/Code Canvas') : join(dest,'Code Canvas.exe')
const asar = mac ? join(bundle,'Contents/Resources/app.asar') : join(dest,'resources/app.asar')
const run = (command,args) => execFileSync(command,args,{encoding:'utf8',timeout:150000}).trim()

async function install(previous,upgrade) {
  const dir = resolve(previous ? 'release/previous' : 'release/candidate')
  const [,,name,expected] = (previous ? prior : candidates)[process.platform]
  await verifyInstaller(dir,name,expected)
  const file = join(dir,name)
  if (mac) {
    run('hdiutil',['verify',file])
    const mount = await mkdtemp(join(tmpdir(),'canvas-dmg-'))
    run('hdiutil',['attach','-readonly','-nobrowse','-mountpoint',mount,file])
    try {
      await mkdir(dest,{recursive:true})
      // Reproduce replacing the entire .app, retaining the old bundle.
      if (upgrade && !previous) await rename(bundle,join(dest,'Old.app'))
      run('ditto',[join(mount,'Code Canvas.app'),bundle])
    } finally { run('hdiutil',['detach',mount]) }
    const info = key => run('plutil',['-extract',key,'raw','-o','-',join(bundle,'Contents/Info.plist')])
    assert.equal(info('CFBundleIdentifier'),'com.codecanvas.app')
    assert.equal(info('CFBundleShortVersionString'),previous ? '1.0.0' : version)
    assert.equal(run('lipo',['-archs',exe]),'arm64')
    if (!previous) {
      run('codesign',['--verify','--deep','--strict','--verbose=2',bundle])
      execFileSync('codesign',['--display','--verbose=2',bundle],{stdio:'inherit'})
      try {
        run('spctl',['--assess','--type','execute','--verbose=4',bundle])
        console.log('Gatekeeper assessment accepted')
      } catch (err) {
        console.log('Gatekeeper assessment did not pass',err.status,err.stderr?.trim())
      }
    }
  } else {
    const result = execFileSync('pwsh',['-NoProfile','-NonInteractive','-Command',`
      $ErrorActionPreference = 'Stop'
      $setup = Get-Item -LiteralPath $env:SETUP
      $signature = Get-AuthenticodeSignature $setup.FullName
      Write-Output "Installer Authenticode $($signature.Status)"
      $proc = Start-Process -FilePath $setup.FullName -ArgumentList '/S', ("/D=" + $env:DESTINATION) -Wait -PassThru
      if ($proc.ExitCode -ne 0) { throw "Installer failed $($proc.ExitCode)" }
      $app = Get-Item -LiteralPath (Join-Path $env:DESTINATION 'Code Canvas.exe')
      if ($app.VersionInfo.ProductName -ne 'Code Canvas') { throw "Unexpected product name" }
      Write-Output "Installed product $($app.VersionInfo.ProductName) $($app.VersionInfo.ProductVersion)"
    `],{env:{...process.env,SETUP:file,DESTINATION:dest},encoding:'utf8',timeout:180000})
    console.log(result.trim())
  }
  return digest(asar)
}

async function check(executable,profile,root,previous,upgrade) {
  const app = await _electron.launch({executablePath:executable,args:['--user-data-dir='+profile]})
  try {
    const page = await app.firstWindow()
    page.setDefaultTimeout(30000)
    const id = await app.evaluate(({app}) => ({
      name:app.getName(), version:app.getVersion(), arch:process.arch, packaged:app.isPackaged,
    }))
    console.log('Installed identity',id)
    assert.deepEqual(id,{name:'Code Canvas',version:previous ? (mac ? '1.0.0' : '1.1.0-beta.1') : version,
      arch:mac ? 'arm64' : 'x64',packaged:true})
    if (previous || !upgrade) {
      await page.locator('.welcome-open').waitFor()
      if (!previous) return
      await app.evaluate(({dialog},root) => { dialog.showOpenDialog = async () => ({filePaths:[root]}) },root)
      await page.locator('.welcome-open').click()
      for (const file of ['helper.js','entry.js'])
        await page.locator('.file-tree').getByText(file,{exact:true}).click()
      await page.locator('.tab.active').getByText('entry.js').waitFor()
      await page.getByRole('button',{name:'Draw',exact:true}).click()
      await page.waitForTimeout(700)
      const area = await page.locator('.workspace').boundingBox()
      await page.keyboard.press('r')
      await page.mouse.move(area.x+area.width*.42,area.y+area.height*.46)
      await page.mouse.down()
      await page.mouse.move(area.x+area.width*.65,area.y+area.height*.62,{steps:6})
      await page.mouse.up()
      await page.locator('.tree-pencil').first().waitFor()
      await page.getByRole('button',{name:'Code',exact:true}).click()
      for (let i=0; i<100; i++) {
        await page.waitForTimeout(100)
        const scene = await readFile(join(root,'.sketch/drawings.json'),'utf8').catch(() => '')
        const settings = await readFile(join(profile,'settings.json'),'utf8')
        if (scene.includes('rectangle') && settings.includes('"code"') && settings.includes('entry.js')) break
      }
    } else {
      await page.locator('.tab.active').getByText('entry.js').waitFor()
      await page.locator('.tree-pencil').first().waitFor()
      assert.equal(await page.locator('.tab-name').count(),2)
      await page.getByRole('button',{name:'Graph',exact:true}).click()
      await page.getByText(/2 files · 1 links?\b/).first().waitFor()
    }
  } finally { await app.close() }
}

async function main() {
  const upgrade = process.argv.includes('--upgrade')
  const temp = await mkdtemp(join(tmpdir(),'canvas-review-'))
  const profile = join(temp,'profile'), root = join(temp,'Upgrade project')
  await mkdir(profile)
  await mkdir(root)
  await writeFile(join(profile,'settings.json'),'{}')
  const paths = [join(root,'entry.js'),join(root,'helper.js'),join(root,'.sketch/drawings.json'),join(profile,'settings.json')]
  const backup = i => join(temp,'backup-'+i)
  let previous
  if (upgrade) {
    await writeFile(paths[0],"import './helper.js'\n")
    await writeFile(paths[1],"export const total = 42\n")
    previous = await install(true,true)
    await check(exe,profile,root,true,true)
    for (const [i,path] of paths.entries()) await copyFile(path,backup(i))
    assert.equal(JSON.parse(await readFile(backup(3),'utf8')).openFiles.length,2)
    assert.match(await readFile(backup(2),'utf8'),/rectangle/)
    console.log('Backed up two sources, a drawing and the previous session',previous)
  }
  const current = await install(false,upgrade)
  assert.notEqual(current,previous,'Installer left the prior application in place')
  console.log('Installed candidate app.asar SHA-256',current)
  await check(exe,profile,root,false,upgrade)
  if (upgrade) {
    for (let i=0;i<3;i++) assert.deepEqual(await readFile(paths[i]),await readFile(backup(i)))
    console.log('Upgrade restored both tabs, active file, sketch and graph. Source and drawing bytes unchanged.')
  } else {
    execFileSync(process.execPath,['scripts/desktop-smoke.cjs',exe],{stdio:'inherit',timeout:420000})
  }
}
main().catch(error => { console.error(error); process.exitCode=1 })
