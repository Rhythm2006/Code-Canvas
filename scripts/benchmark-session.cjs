// Run after npm run build with two disposable, trusted local checkouts.
// Exercise actual desktop navigation and AI context previews offline.
// Never request excerpts, send a prompt, or run either project's scripts.
const { _electron } = require('playwright-core')
const assert = require('node:assert/strict')
const { mkdtemp, writeFile, rm, realpath } = require('node:fs/promises')
const { tmpdir } = require('node:os')
const { join } = require('node:path')

async function session() {
  const rounds = Number(process.argv[4] || 5)
  const minimum = Number(process.argv[5] || 50000)
  assert.ok(Number.isSafeInteger(minimum) && minimum > 0 && minimum <= 60000)
  assert.ok(process.argv[3] && Number.isSafeInteger(rounds) && rounds > 0,
    'Usage: node scripts/benchmark-session.cjs LARGE_ROOT SECOND_ROOT [rounds] [minimumPaths]')
  const roots = await Promise.all(process.argv.slice(2,4).map(path => realpath(path)))
  assert.notEqual(roots[0],roots[1])
  const profile = await mkdtemp(join(tmpdir(),'canvas-session-'))
  let app
  try {
    await writeFile(join(profile,'settings.json'), JSON.stringify({
      lastRoot: roots[0], mode:'code', windowBounds:{width:1360,height:810},
    }))
    app = await _electron.launch({
      executablePath: require('electron'),
      args: ['--user-data-dir='+profile,
        ...(process.platform === 'linux' ? ['--no-sandbox','--disable-gpu','--ozone-platform=headless'] : []), '.'],
    })
    const page = await app.firstWindow()
    const errors = []
    page.on('pageerror', e => { errors.push(String(e)); console.error(e.message) })
    page.on('crash', () => errors.push('Renderer crashed'))
    page.setDefaultTimeout(180000)
    const button = name => page.getByRole('button',{name,exact:true})
    const header = page.locator('.graph-heading > span').first()
    const heading = page.locator('.graph-heading')
    const ready = async (previous = '0') => {
      // The previous graph remains visible during scans. Refresh may
      // legitimately return identical file and link counts.
      await page.locator('.graph-heading[aria-busy="false"]:is(:not([data-scan="' + previous + '"]),[data-scan-failed])').waitFor()
      if (await heading.getAttribute('data-scan-failed')) {
        throw new Error('Scan failed: ' + await page.locator('.graph-notice').innerText())
      }
      const counts = (await header.innerText()).match(/(\d+) files · (\d+) links/)
      assert.ok(counts && Number(counts[1]) > 0)
      return [Number(counts[1]),Number(counts[2])]
    }
    const start = performance.now()
    // Compare like-for-like checkpoints on the second project. Keep
    // process totals separate from the live renderer heap. Never force GC.
    const cdp = await page.context().newCDPSession(page)
    const samples = []
    const sample = async fields => {
      const mem = await app.evaluate(({ app }) => {
        const parts = {}
        let total = 0
        for (const m of app.getAppMetrics()) {
          const kb = m.memory.workingSetSize
          parts[m.type] = (parts[m.type] || 0) + kb
          total += kb
        }
        return { workingSetMiB:Math.round(total / 1024),
          processes:Object.fromEntries(Object.entries(parts).map(([k,v]) => [k, Math.round(v/1024)])),
          mainHeapMiB:Math.round(process.memoryUsage().heapUsed/1048576) }
      })
      const { usedSize } = await cdp.send('Runtime.getHeapUsage')
      const dom = await cdp.send('Memory.getDOMCounters')
      const row = { seconds:Math.round((performance.now()-start)/1000), ...fields, ...mem,
        rendererHeapMiB:Math.round(usedSize/1048576), ...dom }
      samples.push(row)
      console.log(JSON.stringify(row))
    }
    const expected = []
    for (let round = 1; round <= rounds; round++) {
      for (const [project, root] of roots.entries()) {
        if (round > 1 || project) {
          await button('Code').click()
          await app.evaluate(({dialog}, path) => {
            dialog.showOpenDialog = async () => ({filePaths:[path]})
          }, root)
          await button('Open Folder').click()
          await page.waitForFunction(async path => (await window.api.getProjectRoot()) === path, root.replaceAll('\\','/'))
        }
        await button('Graph').click()
        let counts = await ready()
        assert.equal(await button('AI context').count(),1)
        await sample({round,project,counts})
        for (let step=2; step<=5 && await page.locator('.graph-expansion button').count(); step++) {
          const expand = page.locator('.graph-expansion button')
          const previousLimit = await expand.innerText()
          const revision = await heading.getAttribute('data-scan')
          await expand.click()
          counts = await ready(revision)
          if (await expand.count()) assert.notEqual(await expand.innerText(),previousLimit,'Scan did not advance')
          await sample({round,project,step,counts})
        }
        if (!project) assert.ok(counts[0]>=minimum,'Too few indexed files to meet the requested minimum')
        if (expected[project]) assert.deepEqual(counts,expected[project])
        expected[project] = counts
        await button('Files').click()
        await page.locator('.graph-map:not([data-moving]) [data-node]').first().waitFor()
        const previewStart = performance.now()
        await button('AI context').click()
        const panel = page.getByRole('dialog',{name:'AI context'})
        for (let i=0; i<12; i++) await panel.locator('.context-add').first().click()
        assert.equal(await panel.locator('.context-file').count(),12)
        await panel.locator('.context-text').first().waitFor()
        const previewMs = Math.round(performance.now()-previewStart)
        await panel.getByRole('button',{name:'Close',exact:true}).first().click()
        const revision = await heading.getAttribute('data-scan')
        await page.getByTitle('Scan saved files again',{exact:true}).click()
        assert.deepEqual(await ready(revision),counts)
        assert.equal(await button('AI context · 12').count(),1)
        await sample({round,project,refresh:true,counts,previewMs})
        assert.deepEqual(errors,[])
      }
    }
    const checkpoints = samples.filter(s => s.project === 1 && s.refresh)
    const block = Math.max(1,Math.floor(checkpoints.length / 3))
    const median = rows => rows.map(s => s.workingSetMiB).sort((a,b) => a-b)[Math.floor(rows.length / 2)]
    console.log('Session results',JSON.stringify({ rounds, seconds:samples.at(-1).seconds, counts:expected,
      peakMiB:Math.max(...samples.map(s => s.workingSetMiB)), block,
      middleMiB:median(checkpoints.slice(block,2*block).length ? checkpoints.slice(block,2*block) : checkpoints),
      lateMiB:median(checkpoints.slice(-block)), final:samples.at(-1) }))
  } finally {
    await app?.close()
    await rm(profile,{recursive:true,force:true,maxRetries:3})
  }
}
session().catch(err => { console.error(err); process.exitCode=1 })
