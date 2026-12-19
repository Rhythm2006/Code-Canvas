// Run after npm run build. Separate from smoke tests to avoid making CI
// depend on machine-specific timing. Uses only a disposable project.
const { _electron } = require('playwright-core')
const { mkdtemp, mkdir, writeFile, rm } = require('node:fs/promises')
const { tmpdir } = require('node:os')
const { join } = require('node:path')
const assert = require('node:assert/strict')

async function benchmark() {
  const profile = await mkdtemp(join(tmpdir(), 'canvas-dense-'))
  const root = join(profile,'sample')
  let app
  try {
    await mkdir(root)
    for (let i = 0; i < 1000; i++) {
      const imports = [1, 2, 7].filter(n => i >= n).map(n => "import './item" + (i - n) + "'")
      await writeFile(join(root,'item' + i + '.ts'), imports.join('\n') + '\nexport const val=' + i)
    }
    await writeFile(join(profile,'settings.json'),JSON.stringify({
      lastRoot:root, mode:'code', windowBounds:{width:1360,height:810},
    }))
    app = await _electron.launch({
      executablePath: require('electron'),
      args: ['--user-data-dir=' + profile,
        ...(process.platform === 'linux' ? ['--no-sandbox','--disable-gpu','--ozone-platform=headless'] : []), '.'],
    })
    const page = await app.firstWindow()
    const errors = []
    page.on('pageerror', e => errors.push(String(e)))
    page.on('crash', () => errors.push('Renderer crashed'))
    page.setDefaultTimeout(30000)
    const memory = () => app.evaluate(({ app }) =>
      Math.round(app.getAppMetrics().reduce((sum,m) => sum + m.memory.workingSetSize,0) / 1024))
    const settled = () => page.locator('.graph-map:not([data-moving]) .graph-world[transform]').waitFor({state:'attached'})
    const toggle = name => page.locator('.graph-actions').getByText(name,{exact:true}).click()
    await page.getByRole('button',{name:'Graph',exact:true}).click()
    await page.getByText('1000 files · 2990 links').waitFor()
    await page.getByRole('button',{name:'Files',exact:true}).click()
    await page.locator('[data-node="item900.ts"]').waitFor({state:'attached'})
    await settled()
    const initialMiB = await memory()
    const sentinel = await page.locator('[data-node="item0.ts"]').elementHandle()
    const cycles = []
    for (let i = 0; i < 10; i++) {
      const start = performance.now()
      const search = page.locator('.graph-search input')
      await search.fill('item')
      assert.equal(await page.locator('.graph-results button').count(),27)
      const name = 'item' + (900+i) + '.ts'
      await search.fill(name)
      await search.press('Enter')
      await page.locator('.graph-inspector-title').getByText(name,{exact:true}).waitFor()
      await settled()
      const searchMs = Math.round(performance.now() - start)
      await toggle('Focus')
      await settled()
      assert.equal(await page.locator('[data-node]').count(),7)
      assert.equal(await page.locator('.graph-edge').count(),6)
      assert.equal(await sentinel.isVisible(),false)
      const edges = await page.locator('.graph-edge').evaluateAll(items => items.map(e => Number(e.dataset.index)))
      assert.deepEqual(edges,[0,1,2,3,4,5])
      await toggle('All files')
      await settled()
      await page.getByTitle('Clear selection',{exact:true}).click()
      await settled()
      assert.equal(await page.locator('[data-node]').count(),1000)
      assert.equal(await sentinel.evaluate(el => el.isConnected && el.dataset.node === 'item0.ts'),true)
      cycles.push({searchMs, workingSetMiB:await memory()})
    }
    assert.deepEqual(errors,[])
    console.log(JSON.stringify({initialMiB,cycles,errors}))
  } finally {
    await app?.close()
    await rm(profile,{recursive:true, force:true, maxRetries:3})
  }
}
benchmark().catch(err => { console.error(err); process.exitCode = 1 })
