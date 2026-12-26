// Run after npm run build. Separate from smoke tests to avoid making CI
// depend on machine-specific timing. Uses only a disposable project.
const { _electron } = require('playwright-core')
const { mkdtemp, mkdir, writeFile, rm } = require('node:fs/promises')
const { tmpdir } = require('node:os')
const { join } = require('node:path')
const assert = require('node:assert/strict')

async function benchmark(count, rounds) {
  const { pageSize, edgeLimit } = await import('../src/shared/graph-page.mjs')
  const profile = await mkdtemp(join(tmpdir(), 'canvas-dense-'))
  const root = join(profile,'sample')
  let app
  try {
    await mkdir(root)
    for (let i = 0; i < count; i++) {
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
    page.setDefaultTimeout(60000)
    const memory = () => app.evaluate(({ app }) =>
      Math.round(app.getAppMetrics().reduce((sum,m) => sum + m.memory.workingSetSize,0) / 1024))
    const settled = () => page.locator('.graph-map:not([data-moving]) .graph-world[transform]').waitFor({state:'attached'})
    const toggle = name => page.locator('.graph-actions').getByText(name,{exact:true}).click()
    await page.locator('.file-tree .tree-more').waitFor()
    assert.equal(await page.locator('.file-tree .tree-row').count(),200)
    await page.locator('.file-tree .tree-more').click()
    assert.equal(await page.locator('.file-tree .tree-row').count(),400)
    const startGraph = performance.now()
    await page.getByRole('button',{name:'Graph',exact:true}).click()
    await page.getByText(count + ' files · ' + (count * 3 - 10) + ' links').waitFor()
    await page.getByRole('button',{name:'Files',exact:true}).click()
    await page.locator('[data-node="item0.ts"]').waitFor({state:'attached'})
    await settled()
    const graphMs = Math.round(performance.now() - startGraph)
    assert.equal(await page.locator('.graph-map[data-dense]').count(),1)
    await page.getByRole('button',{name:'Next map page'}).click()
    await settled()
    assert.equal(await page.locator('[data-node="item0.ts"]').count(),0)
    await page.getByRole('button',{name:'Previous map page'}).click()
    await settled()
    // Compare with the runner's idle frame cadence. Keep the original
    // 100-cycle measurement independent of the zoom probe below.
    const frameProbe = async zoom => page.evaluate(async moving => {
      const svg = document.querySelector('.graph-map')
      const box = svg.getBoundingClientRect()
      const world = svg.querySelector('.graph-world')
      const transforms = new Set()
      const frames = []
      for (let i = 0; i <= 60; i++) {
        frames.push(await new Promise(resolve => requestAnimationFrame(resolve)))
        // Sample screen geometry, including the temporary compositor scale.
        const matrix = world.getScreenCTM()
        transforms.add([matrix.a,matrix.e,matrix.f].join(','))
        if (moving && i < 60) svg.dispatchEvent(new WheelEvent('wheel', {
          deltaY:i < 30 ? -8 : 8, clientX:box.left+box.width/2, clientY:box.top+box.height/2,
          cancelable:true, bubbles:true,
        }))
      }
      return { fps: Math.round(60000 / (frames.at(-1)-frames[0])), transforms:transforms.size }
    },zoom)
    const cameraPose = () => page.locator('.graph-world').evaluate(world => {
      const m = world.getScreenCTM()
      return [m.a,m.e,m.f]
    })
    const initialPose = await cameraPose()
    const idle = await frameProbe(false)
    const zoom = await frameProbe(true)
    assert.ok(zoom.transforms > 5, 'zoom must move the actual map')
    await settled()
    const afterZoom = await cameraPose()
    assert.ok(afterZoom.every((n,i) => Math.abs(n-initialPose[i]) < 0.1), 'reciprocal zoom drift')
    const box = await page.locator('.graph-viewport').boundingBox()
    await page.mouse.move(box.x + 12, box.y + 12)
    await page.mouse.down()
    await page.evaluate(() => {
      const world = document.querySelector('.graph-world')
      const times = [], offsets = new Set()
      let id
      function sample(now) {
        times.push(now)
        offsets.add(world.getScreenCTM().e)
        id = requestAnimationFrame(sample)
      }
      id = requestAnimationFrame(sample)
      window.endPanProbe = () => {
        cancelAnimationFrame(id)
        return { frames:times.length, offsets:offsets.size,
          fps:times.length > 1 ? Math.round(1000*(times.length - 1)/(times.at(-1)-times[0])) : null }
      }
    })
    for (let step=1; step<=40; step++) {
      await page.mouse.move(box.x + 12 + step, box.y + 12 + step / 2)
      await page.evaluate(() => new Promise(resolve => requestAnimationFrame(resolve)))
    }
    await page.mouse.up()
    await settled()
    const pan = await page.evaluate(() => window.endPanProbe())
    assert.ok(pan.offsets > 5, 'drag must move the actual map across multiple frames')
    console.log('Pan probe',JSON.stringify({count,...pan}))
    const afterPan = await cameraPose()
    assert.ok(Math.abs(afterPan[1]-afterZoom[1]-40)<1 && Math.abs(afterPan[2]-afterZoom[2]-20)<1, 'pan drift')
    assert.equal(await page.locator('.graph-camera').evaluate(el => el.style.transform),'')
    await page.getByTitle('Fit all visible files',{exact:true}).click()
    await settled()
    const initialMiB = await memory()
    const heap = () => page.evaluate(() => Math.round(performance.memory.usedJSHeapSize / 1048576))
    const initialHeapMiB = await heap()
    // Sample requestAnimationFrame gaps without forcing garbage collection.
    await page.evaluate(() => {
      window.frameGaps = []
      // Attribute stalls to the most recent UI event, without adding a
      // Playwright round trip to any of the measured interactions.
      const stalls = window.graphStalls = { initial:0, search:0, select:0, focus:0, restore:0, clear:0 }
      let phase = 'initial'
      const frames = []
      const record = entries => {
        for (const e of entries) {
          frames.push({ ms:Math.round(e.duration), phase,
            scriptMs:Math.round(e.scripts.reduce((total,s) => total + s.duration,0)),
            renderMs:e.renderStart ? Math.round(e.startTime + e.duration - e.renderStart) : 0 })
        }
      }
      const observer = new PerformanceObserver(list => record(list.getEntries()))
      if (PerformanceObserver.supportedEntryTypes.includes('long-animation-frame')) {
        observer.observe({type:'long-animation-frame'})
      }
      function mark(event) {
        if (event.target.closest('.graph-search')) {
          phase = event.key === 'Enter' ? 'select' : 'search'
        } else if (event.type === 'click') {
          const button = event.target.closest('button')
          if (button?.title === 'Clear selection') phase = 'clear'
          if (button?.textContent === 'Focus') phase = 'focus'
          if (button?.textContent === 'All files') phase = 'restore'
        }
      }
      const events = ['input', 'keydown', 'click']
      for (const event of events) document.addEventListener(event, mark, true)
      window.stopFrameProbe = () => {
        cancelAnimationFrame(window.frameRequest)
        for (const event of events) document.removeEventListener(event, mark, true)
        record(observer.takeRecords())
        observer.disconnect()
        return { gaps:window.frameGaps, stalls, frames, paneWidth:document.querySelector('.file-view').clientWidth }
      }
      let last = performance.now()
      function frame(now) {
        if (now > last) window.frameGaps.push(now - last)
        if (now - last > 100) stalls[phase]++
        last = now
        window.frameRequest = requestAnimationFrame(frame)
      }
      window.frameRequest = requestAnimationFrame(frame)
    })
    const cycles = []
    for (let i = 0; i < rounds; i++) {
      const start = performance.now()
      const search = page.locator('.graph-search input')
      await search.fill('item')
      assert.equal(await page.locator('.graph-results button').count(),27)
      const name = 'item' + (count - 200 + i) + '.ts'
      await search.fill(name)
      await search.press('Enter')
      await page.locator('.graph-inspector-title').getByText(name,{exact:true}).waitFor()
      await settled()
      const searchMs = Math.round(performance.now() - start)
      assert.equal(await page.locator('[data-node="' + name + '"]').count(),1)
      const retained = await page.locator('[data-node="' + name + '"]').elementHandle()
      await toggle('Focus')
      await settled()
      assert.equal(await page.locator('[data-node]').count(),7)
      assert.equal(await page.locator('.graph-edge').count(),6)
      const ids = await page.locator('[data-node]').evaluateAll(items => items.map(n => n.dataset.node))
      const expected = [0,1,2,7,-1,-2,-7].map(n => 'item' + (count - 200 + i + n) + '.ts')
      assert.deepEqual(ids.sort(),expected.sort())
      const edges = await page.locator('.graph-edge').evaluateAll(items => items.map(e => Number(e.dataset.index)))
      assert.deepEqual(edges,[0,1,2,3,4,5])
      await toggle('All files')
      await settled()
      assert.equal(await retained.evaluate(node => node.isConnected),true)
      await retained.dispose()
      await page.getByTitle('Clear selection',{exact:true}).click()
      await settled()
      const mounted = await page.locator('.graph-world [data-node], .graph-world .graph-edge').count()
      assert.ok(mounted <= pageSize + edgeLimit)
      assert.equal(await page.locator('[data-node]').count(),pageSize)
      const sample = { searchMs, workingSetMiB:await memory(), heapMiB:await heap() }
      cycles.push(sample)
      if ((i+1) % 10 === 0) console.log('Graph cycle', JSON.stringify({ count, cycle:i+1, ...sample }))
    }
    const { gaps, stalls, frames, paneWidth } = await page.evaluate(() => window.stopFrameProbe())
    assert.equal(Object.values(stalls).reduce((a,b) => a+b,0),gaps.filter(ms => ms > 100).length)
    assert.ok(gaps.length)
    const percentile = (list, p) => Math.round([...list].sort((a,b) => a-b)[Math.ceil(list.length*p)-1])
    console.log('Frame profile',JSON.stringify({ count, paneWidth, frames:frames.length,
      longest:frames.sort((a,b) => b.ms-a.ms).slice(0,6),
      totalScriptMs:frames.reduce((sum,f) => sum+f.scriptMs,0),
      totalRenderMs:frames.reduce((sum,f) => sum+f.renderMs,0) }))
    const times = cycles.map(c => c.searchMs)
    const rss = cycles.map(c => c.workingSetMiB)
    console.log('Graph results', JSON.stringify({ count, rounds, graphMs, idle, zoom, initialMiB, initialHeapMiB,
      medianSearchMs:percentile(times,.5), p95SearchMs:percentile(times,.95),
      peakMiB:Math.max(...rss), finalMiB:rss.at(-1), finalHeapMiB:cycles.at(-1).heapMiB,
      fps:Math.round(1000*gaps.length/gaps.reduce((a,b) => a+b,0)), p95FrameMs:percentile(gaps,.95),
      stallsOver100ms:gaps.filter(ms => ms > 100).length, stalls, errors }))
    // Verify the actual painted geometry against each individual target,
    // after repeated page and Focus transitions. Arrow mode draws the
    // individual strokes instead so every edge keeps its own marker.
    const checkLines = async arrows => {
      const summary = await page.locator('.graph-world').evaluate(world => {
        const batch = world.querySelector('.graph-file-lines')
        const edges = [...world.querySelectorAll('.graph-edge:not([data-type-only], [data-kind=manual])')]
        const visible = el => getComputedStyle(el).display !== 'none'
        return {
          same:batch.getAttribute('d') === edges.map(e => e.querySelector('.edge-hit').getAttribute('d')).join(''),
          batched:visible(batch), all:edges.length,
          individual:edges.filter(e => visible(e.querySelector('.edge-line'))).length,
        }
      })
      assert.ok(summary.all && summary.same)
      assert.equal(summary.batched,!arrows)
      if (arrows) assert.equal(summary.individual,summary.all)
      else assert.ok(summary.individual < summary.all)
    }
    await checkLines(false)
    await page.getByRole('button',{name:'Graph settings'}).click()
    const arrows = page.getByLabel('Always show arrows')
    await arrows.check()
    await checkLines(true)
    await arrows.uncheck()
    await page.getByTitle('Close settings').click()
    await checkLines(false)
    console.log('Verified combined strokes against every hit path and arrow mode')
    // Outside the timing window, verify selection and clearing keep the
    // canvas steady. A narrow pane must still reclaim the inspector width.
    const recent = page.locator('.graph-recent')
    const body = page.locator('.file-view')
    const width = () => page.locator('.graph-stage').evaluate(el => el.clientWidth)
    const lastFile = 'item' + (count - 200 + rounds - 1) + '.ts'
    assert.equal(await recent.locator('.graph-relation').count(),6)
    assert.equal(await recent.locator('.graph-relation button').first().innerText(),lastFile)
    await body.evaluate(el => { el.style.width = '820px' })
    assert.ok(await recent.isHidden())
    assert.equal(await width(),820)
    await body.evaluate(el => { el.style.width = '940px' })
    assert.ok(await recent.isVisible())
    const dockedWidth = await width()
    await recent.getByText(lastFile,{exact:true}).click()
    await page.locator('.graph-inspector-title').getByText(lastFile,{exact:true}).waitFor()
    assert.equal(await width(),dockedWidth)
    const menu = page.getByLabel('Link to file',{exact:true}).locator('option')
    assert.equal(await menu.count(),101) // placeholder plus 100 choices
    await page.getByText('Showing 100 of ' + (count-1) + ' matches. Type a path to narrow the list.',{exact:true}).waitFor()
    const filter = page.getByLabel('Filter connection targets')
    await filter.fill('ITEM99.TS')
    assert.deepEqual(await menu.allTextContents(),['Choose file…','item99.ts'])
    await filter.fill(lastFile)
    assert.equal(await menu.count(),1)
    await page.getByTitle('Clear selection',{exact:true}).click()
    assert.equal(await width(),dockedWidth)
    await page.getByTitle('Close recent files',{exact:true}).click()
    assert.equal(await width(),940)
    await body.evaluate(el => el.style.removeProperty('width'))
    console.log('Verified recent files, stable map width and narrow layouts')
    if (count === 10001) {
      // Extend after timing, so the existing 100-cycle test stays comparable.
      for (let i=0; i<2000; i++) {
        await writeFile(join(root,'zzz'+String(i).padStart(4,'0')+'.ts'),"import './item0'")
      }
      await page.getByTitle('Scan saved files again',{exact:true}).click()
      await page.getByRole('button',{name:'Scan up to 24,000 files'}).click()
      await page.getByText('12001 files · 31993 links',{exact:true}).waitFor()
      assert.equal(await page.locator('.graph-expansion').count(),0)
      await page.locator('.graph-search input').fill('zzz1999.ts')
      await page.locator('.graph-search input').press('Enter')
      await page.locator('[data-node="zzz1999.ts"]').waitFor({state:'attached'})
      await toggle('Focus')
      await settled()
      assert.equal(await page.locator('[data-node="item0.ts"]').count(),1)
      assert.equal(await page.locator('.graph-edge').count(),1)
      console.log('Verified graph expansion and cross-page focus at 12001 files')
    }
    assert.deepEqual(errors,[])
  } finally {
    await app?.close()
    await rm(profile,{recursive:true, force:true, maxRetries:3})
  }
}
benchmark(1000,10).then(() => benchmark(10001,100)).catch(err => { console.error(err); process.exitCode = 1 })
