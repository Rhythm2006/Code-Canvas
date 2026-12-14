// Exercise the built app with a disposable project and Electron profile.
// Pass the packaged executable path to verify the actual distributed files.
const assert = require('node:assert/strict')
const { mkdtemp, mkdir, writeFile, readFile, rm } = require('node:fs/promises')
const { tmpdir } = require('node:os')
const { join, resolve } = require('node:path')
const { _electron } = require('playwright-core')

async function testDesktop() {
  const profile = await mkdtemp(join(tmpdir(), 'code-canvas-test-'))
  const root = join(profile, "Sam's test project")
  const executable = process.argv[2]
  let app
  try {
    await mkdir(root)
    await writeFile(join(root, 'index.cjs'), `require('./helper')
      require('node:fs').writeFileSync('result.txt', 'OK')`)
    await writeFile(join(root, 'helper.js'), 'module.exports = {}')
    await writeFile(join(root, 'Guide.md'), '[[Notes]] [entry](index.cjs)')
    await writeFile(join(root, 'Notes.md'), '# Notes')
    await writeFile(join(profile, 'settings.json'), JSON.stringify({ lastRoot: root, mode: 'graph' }))
    app = await _electron.launch({
      executablePath: executable ? resolve(executable) : require('electron'),
      args: [
        '--user-data-dir=' + profile,
        ...(process.platform === 'linux' ? ['--ozone-platform=headless', '--disable-gpu', '--no-sandbox'] : []),
        ...(executable ? [] : ['.']),
      ],
    })
    const page = await app.firstWindow()
    const button = name => page.getByRole('button', { name, exact: true })
    const select = async id => {
      await page.getByRole('searchbox').fill(id)
      await page.getByRole('searchbox').press('Enter')
      await page.locator('.graph-inspector-title').getByText(id, { exact: true }).waitFor()
    }
    await page.getByText('4 files · 3 links').waitFor()
    await select('index.cjs')
    await button('Focus').click()
    assert.equal(await page.locator('[data-node]').count(), 3)
    await page.locator('.graph-actions select').selectOption('Notes.md')
    await button('Link').click()
    await page.getByText('4 files · 4 links').waitFor()
    await button('Open file').click()
    await page.waitForSelector('.monaco-editor')
    await button('Run').click()
    // The real terminal must start at the project, pass the quoted filename,
    // and successfully run the fixture with the host Node toolchain.
    const deadline = Date.now() + 30000
    while (Date.now() < deadline) {
      if (await readFile(join(root, 'result.txt'), 'utf8').catch(() => '') === 'OK') break
      await new Promise(done => setTimeout(done, 200))
    }
    assert.equal(await readFile(join(root, 'result.txt'), 'utf8'), 'OK')
    await button('Graph').click()
    await page.getByText('5 files · 4 links').waitFor()
    await select('Notes.md')
    await page.getByTitle('Remove manual link').click()
    await page.getByText('5 files · 3 links').waitFor()
    console.log('Graph, backlinks, editor navigation and terminal execution passed.')
  } finally {
    await app?.close()
    await rm(profile, { recursive: true, force: true, maxRetries: 3 })
  }
}

testDesktop().catch(err => {
  console.error(err)
  process.exitCode = 1
})
