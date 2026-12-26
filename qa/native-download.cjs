// Verify the existing review artifacts. Never rebuild or publish an installer.
// Only the API request gets a read token. Chrome receives a short-lived URL.
const { chromium } = require('playwright-core')
const { createHash } = require('node:crypto')
const { createReadStream } = require('node:fs')
const { mkdir, readFile, readdir, writeFile } = require('node:fs/promises')
const { execFileSync } = require('node:child_process')
const { join,resolve } = require('node:path')
const assert = require('node:assert/strict')

const release = 'https://github.com/Rhythm2006/Code-Canvas/releases/download/v1.0.0/'
const version = '1.1.0-beta.2'
const win = 'Code-Canvas-' + version + '-x64-Setup.exe'
const candidates = {
  win32: [17935748196,'18c80c628aacb18b64fe5e93b27bd2b4cefc136adb7dd3fc28c8545c76c9e1d2',
    win,'775a7937c2b90570424227b9bf03a1f7e8263e6f51e389319e37b52194e141bd'],
  darwin: [17934794969,'f347b7d953cfac1ef1453580df559f18d7791b7882d25970e1c0eab435cd7212',
    'Code-Canvas-'+version+'-arm64.dmg','9508951bb677bda21cebd0b0582e1cc64b8680de4ef3f66b7fb2f2ea1795af48'],
}
const prior = {
  win32: [17920779163,'2a40ade15e0a1a200e3313093e311363695849a0e95df360b438d856e419e957',
    'Code-Canvas-1.1.0-beta.1-x64-Setup.exe','6c99b29c7157a54f97eb27a80178bff8a98605cb4cbb1491e23e1e22ca5a6377'],
  darwin: [null,null,'Code-Canvas-1.0.0-arm64.dmg','b0606dbe35a1abe2cb575b8837924d9a089c1d7b9eeb5a290443b08869d4e688'],
}
async function digest(file) {
  const hash = createHash('sha256')
  for await (const bytes of createReadStream(file)) hash.update(bytes)
  return hash.digest('hex')
}

async function verifyInstaller(dir,name,expected) {
  assert.deepEqual((await readdir(dir)).sort(),[name,'SHA256SUMS.txt'].sort())
  const line = (await readFile(join(dir,'SHA256SUMS.txt'),'utf8')).trimEnd()
  assert.equal(line,expected+'  '+name,'Unexpected checksum manifest')
  assert.equal(await digest(join(dir,name)),expected,'Installer digest mismatch')
  console.log('Verified',name,expected)
}

async function download(browser,token,dir,[id,archiveHash,name,expected]) {
  await mkdir(dir,{recursive:true})
  if (id) {
    const api = 'https://api.github.com/repos/Rhythm2006/Code-Canvas/actions/artifacts/'+id+'/zip'
    const response = await fetch(api,{headers:{Authorization:'Bearer '+token},redirect:'manual'})
    assert.equal(response.status,302,'Expected an artifact download redirect, HTTP '+response.status)
    const url = response.headers.get('location')
    assert.equal(new URL(url).protocol,'https:')
    const context = await browser.newContext({acceptDownloads:true})
    const zip = dir+'.zip'
    try {
      const page = await context.newPage()
      await page.setContent('<a>Download review archive</a>')
      await page.locator('a').evaluate((a,url) => { a.href=url },url)
      const [file] = await Promise.all([
        page.waitForEvent('download',{timeout:90000}), page.locator('a').click({noWaitAfter:true}),
      ])
      await file.saveAs(zip)
      console.log('Fresh Chrome download',browser.version(),id)
    } catch {
      throw new Error('Chrome could not complete the artifact download for '+id)
    } finally { await context.close() }
    assert.equal(await digest(zip),archiveHash,'Unexpected archive digest')
    // Only extract the pinned ZIP after checking its independent workflow digest.
    if (process.platform==='win32') execFileSync('tar',['-xf',zip,'-C',dir])
    else execFileSync('unzip',['-q',zip,'-d',dir])
  } else {
    for (const file of [name,'SHA256SUMS.txt']) {
      const response = await fetch(release+file)
      assert.equal(response.status,200)
      await writeFile(join(dir,file),Buffer.from(await response.arrayBuffer()))
    }
  }
  await verifyInstaller(dir,name,expected)
}
async function main() {
  const token = process.env.GH_TOKEN
  delete process.env.GH_TOKEN
  assert.ok(token && candidates[process.platform])
  const browser = await chromium.launch({channel:'chrome'})
  try {
    await download(browser,token,resolve('release/candidate'),candidates[process.platform])
    if (process.argv.includes('--upgrade'))
      await download(browser,token,resolve('release/previous'),prior[process.platform])
  } finally { await browser.close() }
}
module.exports = {verifyInstaller,candidates,prior,digest,version}
if (require.main === module) main().catch(err => { console.error(err.message); process.exitCode=1 })
