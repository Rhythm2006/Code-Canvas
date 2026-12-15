// Exercise the built app with a disposable project and Electron profile.
// Pass the packaged executable path to verify the actual distributed files.
const assert = require('node:assert/strict')
const { mkdtemp, mkdir, writeFile, readFile, rename, rm } = require('node:fs/promises')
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
    await writeFile(join(root, 'index.cjs'), `// start
      require('./helper')
      require('./helper')
      function subtotal() { return 3 }
      require('node:fs').writeFileSync('result.txt', 'OK')`)
    await writeFile(join(root, 'helper.js'), 'module.exports = {}')
    await writeFile(join(root, 'Guide.md'), '[[Notes]] [entry](index.cjs)')
    await writeFile(join(root, 'Notes.md'), '# Notes')
    await writeFile(join(profile, 'settings.json'), JSON.stringify({ recentProjects: [root] }))
    app = await _electron.launch({
      executablePath: executable ? resolve(executable) : require('electron'),
      args: [
        '--user-data-dir=' + profile,
        ...(process.platform === 'linux' ? ['--ozone-platform=headless', '--disable-gpu', '--no-sandbox'] : []),
        ...(executable ? [] : ['.']),
      ],
    })
    const page = await app.firstWindow()
    page.setDefaultTimeout(15000)
    const button = name => page.getByRole('button', { name, exact: true })
    const select = async id => {
      await page.getByRole('searchbox').fill(id)
      await page.getByRole('searchbox').press('Enter')
      await page.locator('.graph-inspector-title').getByText(id, { exact: true }).waitFor()
    }
    await page.locator('.recent-open').click()
    await button('Graph').click()
    await page.getByText('4 files · 3 links').waitFor()
    await select('index.cjs')
    await button('Focus').click()
    assert.equal(await page.locator('[data-node]').count(), 3)
    await page.locator('.graph-actions select').selectOption('Notes.md')
    await button('Link').click()
    await page.getByText('4 files · 4 links').waitFor()
    const edge = button('index.cjs → helper.js · require')
    await edge.focus()
    await edge.press('Enter')
    const occurrences = page.locator('.graph-occurrence')
    await occurrences.first().waitFor()
    assert.equal(await occurrences.count(), 2)
    await page.getByTitle('Zoom in', { exact: true }).click()
    const node = page.locator('[data-node="index.cjs"]')
    const transform = await node.getAttribute('transform')
    await occurrences.nth(1).click()
    const highlight = page.locator('.monaco-editor .selected-text').first()
    await highlight.waitFor()
    const line = page.locator('.view-lines .view-line').nth(2)
    assert.ok(Math.abs((await highlight.boundingBox()).y - (await line.boundingBox()).y) < 3)
    await button('Graph').click()
    await occurrences.first().waitFor()
    assert.equal(await node.getAttribute('transform'), transform)
    await button('All files').waitFor()
    await page.getByText('▸ Expand symbols · 1').click()
    await page.locator('.symbol-grid').getByText('subtotal').click()
    await highlight.waitFor()
    const declaration = page.locator('.view-lines .view-line').nth(3)
    assert.ok(Math.abs((await highlight.boundingBox()).y - (await declaration.boundingBox()).y) < 3)
    await button('Graph').click()
    await button('Back to graph').click()
    assert.equal(await node.getAttribute('transform'), transform)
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

    // Keep native dialogs out of automation, but exercise the real IPC, editor,
    // filesystem and project switch controls on both platforms.
    const other = join(profile, 'Other project')
    await mkdir(other)
    await writeFile(join(other, 'other.js'), '// original')
    const pick = async dir => {
      await app.evaluate(({ dialog }, folder) => { dialog.showOpenDialog = async () => ({ filePaths: [folder] }) }, dir)
      await button('Open Folder').click()
    }
    const project = () => page.evaluate(() => window.api.getProjectRoot())
    const edit = async text => {
      await page.locator('.monaco-editor .view-lines').first().click({ position: { x: 20, y: 9 } })
      await page.keyboard.press('ControlOrMeta+a')
      await page.keyboard.insertText(text)
      await page.waitForSelector('.tab-dot.on')
    }
    const modal = page.getByRole('dialog')
    await button('Code').click()
    await edit('// keep this edit')
    await button('Graph').click()
    await page.getByText('5 files · 3 links').waitFor()
    await select('index.cjs')
    await page.getByTitle('Inspect require from index.cjs to helper.js').click()
    await occurrences.first().click()
    await page.getByText(/Unsaved changes. Save the source/).waitFor()
    await button('Code').click()
    await page.waitForSelector('.tab-dot.on')
    await pick(other)
    await modal.getByText('Cancel').click()
    assert.equal(await project(), root.replaceAll('\\', '/'))
    await page.waitForSelector('.tab-dot.on')

    // A directory at the file path reliably simulates a failed save.
    const entry = join(root, 'index.cjs')
    await rename(entry, entry + '.bak')
    await mkdir(entry)
    await pick(other)
    await modal.getByText('Save all').click()
    await modal.getByText('Could not switch projects').waitFor()
    await modal.getByText('OK', { exact: true }).click()
    assert.equal(await project(), root.replaceAll('\\', '/'))
    await page.waitForSelector('.tab-dot.on')
    await rm(entry, { recursive: true })
    await rename(entry + '.bak', entry)

    await pick(other)
    await modal.getByText('Save all').click()
    await page.locator('.file-tree').getByText('other.js', { exact: true }).click()
    assert.equal(await readFile(entry, 'utf8'), '// keep this edit')
    await edit('// discard this edit')
    await pick(root)
    await modal.getByText('Discard').click()
    await page.locator('.file-tree').getByText('index.cjs', { exact: true }).waitFor()
    assert.equal(await readFile(join(other, 'other.js'), 'utf8'), '// original')
    // Switch immediately after a stroke, before the autosave debounce.
    await page.locator('.file-tree').getByText('index.cjs', { exact: true }).click()
    await page.waitForSelector('.monaco-editor')
    await button('Draw').click()
    await page.waitForTimeout(500) // allow the initial programmatic scene load to settle
    const area = await page.locator('.workspace').boundingBox()
    await page.keyboard.press('r')
    await page.mouse.move(area.x + area.width * .45, area.y + area.height * .48)
    await page.mouse.down()
    await page.mouse.move(area.x + area.width * .62, area.y + area.height * .58, { steps: 5 })
    await page.mouse.up()
    await page.waitForSelector('.tree-pencil')
    await pick(other)
    await page.locator('.file-tree').getByText('other.js', { exact: true }).waitFor()
    const sketches = JSON.parse(await readFile(join(root, '.sketch/drawings.json'), 'utf8'))
    assert.ok(sketches[entry.replaceAll('\\', '/')].elements.length)
    const otherSketches = await readFile(join(other, '.sketch/drawings.json'), 'utf8').catch(err => {
      if (err.code === 'ENOENT') return '{}'
      throw err
    })
    assert.deepEqual(JSON.parse(otherSketches), {})
    console.log('Recent project activation and sketch flush passed.')
    console.log('Switching projects with cancel, failed save, retry and discard passed.')

    for (const [name, text] of Object.entries({
      'prices.ts': 'export const total = 3',
      'index.ts': "export { total } from './prices'",
      'checkout.ts': "import { total } from './index'",
      'note.md': '[[prices.ts]]',
      'a.js': "import './b'",
      'b.js': "import './a'",
    })) await writeFile(join(other, name), text)
    await button('Graph').click()
    await page.getByText('7 files · 5 links').waitFor()
    await select('prices.ts')
    await page.getByTitle('Inspect reference from note.md to prices.ts').waitFor()
    await button('Impact').click()
    await page.getByText('1 direct · 1 indirect').waitFor()
    assert.equal(await page.locator('[data-node]').count(), 3)
    await page.locator('.impact-list').getByText('checkout.ts').click()
    assert.deepEqual(await page.locator('.impact-trace button').allTextContents(),
      ['checkout.ts', '→ index.ts', '→ prices.ts'])
    await page.locator('.impact select').selectOption('1')
    assert.equal(await page.locator('[data-node]').count(), 2)
    await select('a.js')
    await button('Impact').click()
    await page.locator('.impact-loop').getByText('a.js → b.js → a.js').waitFor()
    await select('checkout.ts')
    await page.getByTitle('Inspect import from checkout.ts to index.ts').click()
    await occurrences.getByText("import { total } from './index'").waitFor()
    await writeFile(join(other, 'checkout.ts'), '// external change')
    await occurrences.first().click()
    await page.getByText(/Source changed on disk. Refresh the graph/).waitFor()
    console.log('Impact, cycle and stale source checks passed.')
  } finally {
    await app?.close()
    await rm(profile, { recursive: true, force: true, maxRetries: 3 })
  }
}

testDesktop().catch(err => {
  console.error(err)
  process.exitCode = 1
})
