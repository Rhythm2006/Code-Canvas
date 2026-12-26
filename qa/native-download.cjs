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
const version = '1.1.0-beta.1'
const win = 'Code-Canvas-' + version + '-x64-Setup.exe'
const candidates = {
  win32: [17920779163,'2a40ade15e0a1a200e3313093e311363695849a0e95df360b438d856e419e957',
    win,'6c99b29c7157a54f97eb27a80178bff8a98605cb4cbb1491e23e1e22ca5a6377'],
  darwin: [17920729286,'a261ee9cd0bf5d2332f74fe96a51ff30351ffdc9156551e625d21083548ae6a4',
    'Code-Canvas-'+version+'-arm64.dmg','d446985c0aa9b9fd29034e0344489324f0201e483e2fdf0b4d9f7a8b702f971d'],
}
const prior = {
  win32: [17917413813,'0a0f98c6348cd4c7187f0f25067c38cd8b3c2252bc29a266c575f7894f1eb7c0',
    win,'9963b071dde9530e1accafdd8c706232b19a47fe58511439686a0d00c0ecb61f'],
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
