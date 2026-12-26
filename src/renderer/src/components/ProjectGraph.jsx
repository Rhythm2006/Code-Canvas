import GraphList from './GraphList'
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { edgeId, edgeLabel, LinkEvidence } from './GraphEdges'
import { indexImpact, isDependency } from '../lib/impact.mjs'
import { initialFolders } from '../lib/architecture.mjs'
import Architecture from './Architecture'
import Features from './Features'
import ChangePlanner from './ChangePlanner'
import ContextPanel from './ContextPanel'
import { allowedPath, maxFiles } from '../../../shared/context.mjs'
import GraphMap from './GraphMap'
import { pageSize } from '../../../shared/graph-page.mjs'
import FileSearch from './FileSearch'
import { nodeRadius } from '../lib/graph-geometry.mjs'
import GraphImpact from './GraphImpact'
import GraphSymbols from './GraphSymbols'
import Planning, { FileTasks, TaskDialog, TaskProgress, usePlanning } from './Planning'
import Overview from './Overview'
import Board from './Board'
import { SketchButton } from './Drawing'
import { sameAnchor } from '../lib/board.mjs'
import './ProjectGraph.css'
import './Workspace.css'

const empty = { nodes: [], links: [] }
const emptyRoute = new Map()
const basename = id => id.split('/').pop()
function Relations({ title, links, field, onSelect, onInspect, onRemove }) {
  if (!links.length) return null
  return <section>
    <h4>{title} · {links.length}</h4>
    <GraphList key={title} items={links}>{link => (
      <div className="graph-relation" key={link[field] + link.kind}>
        <button title={link[field]} onClick={() => onSelect(link[field])}>
          <span>{basename(link[field])}</span>
        </button>
        <button className="graph-explain" title={`Inspect ${edgeLabel(link)} from ${link.source} to ${link.target}`}
          onClick={() => onInspect(link)}>
          <small>{edgeLabel(link)}{link.occurrences?.length ? ' · ' + link.occurrences.length : ''}</small>
        </button>
        {link.kind === 'manual' &&
          <button title="Remove manual link" onClick={() => onRemove(link)}>×</button>}
      </div>
    )}</GraphList>
  </section>
}

export default function ProjectGraph({ root, version, onRefresh, onOpen, viewRef, onJump, onNote }) {
  const saved = viewRef.current.root === root ? viewRef.current : {}
  const [contextOpen, setContextOpen] = useState(false)
  const [contextIds, setContextIds] = useState(saved.contextIds ?? [])
  const [overview, setOverview] = useState(saved.overview ?? null)
  const [feature, setFeature] = useState(saved.feature ?? {})
  const [change, setChange] = useState(saved.change ?? {})
  const withFeatures = !!feature.enabled || overview === 'change' || overview === 'features'
  function openPlanner(node) {
    setFeature(prev => ({ ...prev, enabled:true }))
    if (node) {
      const goal = ('Change ' + node.name).slice(0,160)
      setChange({input:goal,goal,selected:node.id,seed:node.name})
    }
    search.current?.clear()
    setOverview('change')
  }
  function openFeatures(query) {
    setFeature(prev => query ? { enabled:true, query } : { ...prev, enabled:true })
    search.current?.clear()
    setOverview('features')
  }
  const [architecture, setArchitecture] = useState(saved.architecture ?? { positions: new Map() })
  const [inspection, setInspection] = useState(saved.inspection ?? null)
  const [symbol, setSymbol] = useState(saved.symbol ?? null)
  const [expanded, setExpanded] = useState(saved.expanded ?? false)
  const [trace, setTrace] = useState(saved.trace ?? null)
  const [impact, setImpact] = useState(saved.impact ?? false)
  const [depth, setDepth] = useState(saved.depth ?? Number.MAX_SAFE_INTEGER)
  const inspector = useRef(null)
  const [graph, setGraph] = useState(empty)
  const largeMap = graph.nodes.length > pageSize
  useEffect(() => {
    if (!largeMap || window.api.platform !== 'darwin') return
    window.api.largeMapWindow(true)
    return () => window.api.largeMapWindow(false)
  }, [largeMap])
  const [scanStep, setScanStep] = useState(saved.scanStep ?? 1)
  const launchBoard = useRef(saved.launchBoard)
  const [book, setBook] = useState(null)
  const [board, setBoard] = useState(null)
  const [workspaceError, setWorkspaceError] = useState('')
  const workspace = book?.data || { groups: [], boards: [], layouts: [] }
  const [error, setError] = useState('')
  // Disable actions in the same render that changes the scan parameters.
  // A completed request can never make the next request look ready.
  const request = useMemo(() => ({ root, version, withFeatures, scanStep }), [root, version, withFeatures, scanStep])
  const [scan, setScan] = useState({ revision:0 })
  const loading = scan.request !== request
  const search = useRef(null)
  const [selection, setSelection] = useState(saved.selection ?? null)
  const [recent, setRecent] = useState([])
  const [local, setLocal] = useState(saved.local ?? false)
  const [isolated, setIsolated] = useState(saved.isolated ?? true)
  const [target, setTarget] = useState('')
  const [targetFilter, setTargetFilter] = useState('')
  const [options, setOptions] = useState(saved.options ?? { colors: false, arrows: false })
  const camera = useRef(saved.camera?.current ?? null)
  useLayoutEffect(() => {
    viewRef.current = { root, scanStep, contextIds, selection, local, isolated, camera, options, overview, feature, change, architecture, inspection, expanded, symbol, impact, depth, trace }
  }, [root, scanStep, contextIds, selection, local, isolated, camera, options, overview, feature, change, architecture, inspection, expanded, symbol, impact, depth, trace])

  useEffect(() => {
    let current = true
    const { root, withFeatures, scanStep } = request
    setError('')
    Promise.all([
      window.api.scanGraph(root, withFeatures, scanStep),
      window.api.loadWorkspace(root).catch(err => ({ error: err.message })),
    ]).then(([data, result]) => {
      if (!current) return
      setBook(result.error ? null : result)
      setWorkspaceError(result.error || '')
      setGraph(data)
      const available = new Set(data.nodes.map(n => n.id))
      setContextIds(prev => prev.filter(id => available.has(id) && allowedPath(id)))
      if (data.nodes.length) {
        const system = data.nodes.length >= 20 && !result.data?.groups?.length && !result.data?.layouts?.length &&
          data.links.some(isDependency)
        setOverview(prev => prev ?? system)
        setArchitecture(prev => prev.expanded ? prev : { ...prev, system: prev.system ?? system, expanded: initialFolders(data.nodes) })
      }
      setInspection(key => key && data.links.some(l => edgeId(l) === key) ? key : null)
      setTarget('')
      setSelection(id => available.has(id) ? id : null)
      setRecent(ids => ids.filter(id => available.has(id)))
      setScan(prev => ({ request, revision:prev.revision + 1 }))
    }).catch(err => {
      if (!current) return
      setError(err.message)
      setScan(prev => ({ request, revision:prev.revision, failed:true }))
    })
    return () => { current = false }
  }, [request])

  // Pick up files exported from another tool while Code Canvas was in the background.
  useEffect(() => {
    const refresh = () => { if (!document.querySelector('dialog[open]')) onRefresh() }
    window.addEventListener('focus', refresh)
    return () => window.removeEventListener('focus', refresh)
  }, [onRefresh])

  const degree = useMemo(() => {
    const counts = new Map()
    for (const { source, target } of graph.links) {
      for (const id of [source, target]) counts.set(id, (counts.get(id) || 0) + 1)
    }
    return counts
  }, [graph.links])
  const incoming = useMemo(() => selection ? graph.links.filter(l => l.target === selection) : [], [graph.links, selection])
  const outgoing = useMemo(() => selection ? graph.links.filter(l => l.source === selection) : [], [graph.links, selection])
  const targets = useMemo(() => {
    if (!selection) return { items:[], count:0 }
    const existing = new Set(outgoing.filter(l => l.kind === 'manual').map(l => l.target))
    const term = targetFilter.trim().toLowerCase()
    // An empty filter is the common case on selection. Avoid copying and
    // lowercasing the project index just to populate a 100-option menu.
    const items = []
    let count = 0, exact
    for (const node of graph.nodes) {
      if (node.id === selection || existing.has(node.id)) continue
      if (term) {
        const path = node.id.toLowerCase()
        if (!path.includes(term)) continue
        if (!exact && path === term) exact = node
      }
      count++
      if (items.length < 100 && node !== exact) items.push(node)
    }
    if (exact) {
      if (items.length === 100) items.pop()
      items.unshift(exact)
    }
    return { items, count }
  }, [selection, outgoing, graph.nodes, targetFilter])
  const impactFor = useMemo(() => indexImpact(graph.links), [graph.links])
  const showingImpact = impact && !!selection
  const analysis = useMemo(() => showingImpact ? impactFor(selection) : null, [selection, impactFor, showingImpact])
  const dependentCount = useMemo(() => selection && !showingImpact ? impactFor.count(selection) : 0,
    [selection, impactFor, showingImpact])
  const path = showingImpact && trace && analysis.distance.get(trace) <= depth ? analysis.pathToStart(trace) : []
  const route = path.length ? new Map(path.map((id, i) => [id, path[i + 1]])) : emptyRoute
  const focused = !!selection && local
  const pins = useMemo(() => new Set(graph.pins), [graph.pins])
  const focusId = focused || showingImpact || !isolated ? selection : null
  const impactView = showingImpact ? analysis : null
  const allNodes = useMemo(() => graph.nodes.map(n => {
    const name = basename(n.id)
    const label = name.length > 28 ? name.slice(0, 18) + '…' + name.slice(-8) : name
    return { ...n, label, r: nodeRadius(degree.get(n.id) || 0) }
  }), [graph.nodes, degree])
  const { nodes, links } = useMemo(() => {
    if (!showingImpact && !focused && isolated) return { nodes:allNodes, links:graph.links }
    const nearby = new Set([focusId])
    const links = graph.links.filter(l => {
      if (showingImpact) return isDependency(l) && impactView.distance.get(l.source) <= depth && impactView.distance.get(l.target) <= depth
      if (!focused) return true
      if (l.source !== focusId && l.target !== focusId) return false
      nearby.add(l.source)
      nearby.add(l.target)
      return true
    })
    const nodes = allNodes.filter(n => showingImpact ? impactView.distance.get(n.id) <= depth
      : focused ? nearby.has(n.id) : isolated || degree.has(n.id) || n.id === focusId)
    return { nodes, links }
  }, [graph.links, allNodes, degree, focused, isolated, focusId, impactView, showingImpact, depth])
  const symbols = graph.symbols?.[selection]
  const showSymbols = expanded && !!symbols?.length
  const inspected = inspection && graph.links.find(l => edgeId(l) === inspection)

  function inspect(link) {
    select(link.source)
    setInspection(edgeId(link))
    inspector.current?.scrollTo(0, 0)
  }

  function select(id, reveal = false) {
    setOverview(false)
    setExpanded(false)
    setSymbol(null)
    setImpact(false)
    setTrace(null)
    setInspection(null)
    if (selection && selection !== id && graph.nodes.length > pageSize) {
      setRecent(prev => [selection, ...prev.filter(file => file !== selection)].slice(0, 6))
    }
    setSelection(id)
    setTargetFilter('')
    search.current?.clear()
    setTarget('')
    if (reveal || local || showingImpact) camera.current = null
    if (!id) setLocal(false)
  }

  async function edit(change) {
    try {
      await window.api.editGraph(root, change)
      if (change.type === 'layout') {
        camera.current = null
        onRefresh()
      } else if (change.type === 'link' || change.type === 'unlink') {
        // A manual connection changes neither source analysis nor positions.
        const { source, target } = change
        const manual = { source, target, kind: 'manual', origin: 'manual' }
        const key = edgeId(manual)
        setGraph(prev => {
          const links = prev.links.filter(l => edgeId(l) !== key)
          if (change.type === 'link' && prev.nodes.some(n => n.id === source) &&
              prev.nodes.some(n => n.id === target)) links.push(manual)
          return { ...prev, links }
        })
        setInspection(id => id === key ? null : id)
        setTarget('')
      }
      setError('')
    } catch (err) {
      setError('Graph changes could not be saved. ' + err.message)
      camera.current = null
    }
  }

  function moveFile(id, position) {
    setGraph(prev => ({
      ...prev, pins: [...new Set([...prev.pins, id])],
      nodes: prev.nodes.map(n => n.id === id ? { ...n, ...position } : n),
    }))
    edit({ type: 'move', source: id, position })
  }

  function showAnchor(id, name) {
    const matches = graph.symbols[id]?.filter(s => s.name === name)
    if (matches?.length !== 1) return
    select(id, true)
    setExpanded(true)
    setSymbol(matches[0].id)
  }

  async function persist(changes) {
    if (!book || loading) throw new Error('Workspace unavailable. Refresh the graph and try again.')
    const result = await window.api.saveWorkspace(root, book.revision, { ...workspace, ...changes })
    setBook(result)
  }

  const plan = usePlanning(workspace, graph, persist, !!book && !loading)
  function revealFile(id) {
    select(id, true)
    setLocal(false)
    inspector.current?.scrollTo(0, 0)
  }

  function openBoard(file = null, symbol = null, existing = null) {
    if (!book || loading) {
      setError(loading ? 'Wait for the scan to finish.' : 'Refresh to reload the workspace.')
      return
    }
    const target = { file, symbol: symbol ? { name: symbol.name, kind: symbol.kind } : null }
    setBoard(existing || workspace.boards.find(b => sameAnchor(b,target)) ||
      { ...target, id: crypto.randomUUID(), items: [] })
  }

  useEffect(() => {
    if (!launchBoard.current || loading) return
    launchBoard.current = false
    if (book && selection) openBoard(selection)
    else if (!selection) setError('This file is outside the current scan. Use the project board in Overview.')
  }, [loading, book, selection])

  function exploreGroup(id) {
    setBoard(null)
    setOverview(true)
    setArchitecture(prev => {
      const expanded = new Set(prev.expanded)
      expanded.delete(id)
      return { ...prev, system: false, custom: true, selection: id, pair: null, expanded }
    })
  }

  const notice = [
    workspaceError && 'Workspace unavailable. ' + workspaceError,
    error || graph.warning,
    (graph.limited || graph.skipped > 0 || graph.errors > 0) && graph.coverage &&
      `Partial map · Checked links in ${graph.coverage.analyzed} of ${graph.nodes.length} listed files`,
    graph.coverage?.linksOnly > 0 && `${graph.coverage.linksOnly} files have links only, without symbols`,
    graph.limited && !graph.expansion && 'Scan limit reached. Open a smaller folder for more detail.',
    graph.nodes.some(n => /\.(go|rs|java|vue|svelte|php|rb)$/i.test(n.id)) &&
      'Some files are shown without import analysis. Use manual links for unsupported languages.',
    graph.unresolved > 0 && `${graph.unresolved} unresolved local imports`,
    graph.configIssues?.length > 0 && `${graph.configIssues.length} incomplete configurations`,
    graph.computed > 0 && `${graph.computed} computed imports skipped`,
    graph.skipped > 0 && `${graph.skipped} items skipped (size, scan budget or read errors)`,
    graph.errors > 0 && `${graph.errors} files with syntax errors`,
  ].filter(Boolean).join(' · ')

  return (
    <div className="project-graph" onKeyDown={e => {
      if (overview && e.key === 'Escape') { search.current?.clear(); return }
      if (e.key === 'Escape') showSymbols ? symbol ? setSymbol(null) : setExpanded(false) : search.current?.query ? search.current?.clear() : select(null)
    }}>
      <div className="graph-heading" aria-busy={loading} data-scan={scan.revision}
        data-scan-failed={!loading && scan.failed || undefined}>
        <div className="graph-switch" role="group" aria-label="Graph view">
          <button aria-pressed={!overview} onClick={() => setOverview(false)}>Files</button>
          <button aria-pressed={overview === true} onClick={() => setOverview(true)}>Architecture</button>
          <button aria-pressed={overview === 'features'} onClick={() => openFeatures(search.current?.query)}>Features</button>
          <button aria-pressed={overview === 'change'} onClick={() => openPlanner()}>Plan change</button>
          <button aria-pressed={overview === 'summary'} onClick={() => setOverview('summary')}>Overview</button>
          <button aria-pressed={overview === 'tasks'} onClick={() => setOverview('tasks')}>Tasks</button>
        </div>
        <span>{graph.nodes.length} files · {graph.links.length} links</span>
        <FileSearch ref={search} nodes={graph.nodes} select={select} openFeatures={openFeatures} />
        <button disabled={loading} onClick={() => setContextOpen(true)}>AI context{contextIds.length ? ' · ' + contextIds.length : ''}</button>
        <button onClick={onRefresh} disabled={loading} title="Scan saved files again">↻ Refresh</button>
      </div>
      {graph.expansion && <div className="graph-expansion" role="status">
        <span>{loading ? 'Checking more files…' : 'More files or folders are outside this map.'}</span>
        <button disabled={loading} onClick={() => {
          if (scanStep === graph.expansion.step) onRefresh()
          else setScanStep(graph.expansion.step)
        }}>Scan up to {graph.expansion.fileLimit.toLocaleString('en-US')} files</button>
      </div>}
      {notice && (graph.missingImports?.length || graph.configIssues?.length
        ? <details className="graph-notice scan-details" key={version}>
          <summary>{notice} · Inspect</summary>
          {graph.configIssues.map(file => <button key={file} onClick={() => onOpen(file)}>
            {file} · Check configuration or inherited settings ↗
          </button>)}
          {graph.missingImports.map(({ source, range, specifier, via },i) => (
            <button key={i} onClick={() => onJump(source, range, graph.revisions[source]).catch(err => setError(err.message))}>
              {source}:{range.startLineNumber} · {specifier} ({via}) ↗
            </button>
          ))}
          {graph.unresolved > graph.missingImports.length && <p>Showing the first {graph.missingImports.length} unresolved imports.</p>}
        </details>
        : <div className="graph-notice" role="status">{notice}</div>)}
      {contextOpen && <ContextPanel trace={contextOpen.trace} root={root} graph={graph} ids={contextIds} setIds={setContextIds}
        close={() => setContextOpen(false)} onJump={onJump} onOpen={onOpen} />}
      {board && <Board initial={board} graph={graph} workspace={workspace} persist={persist}
        close={() => setBoard(null)} exploreGroup={exploreGroup}
        navigate={async ({ file, range }) => {
          if (range) await onJump(file, range, graph.revisions[file])
          else await onOpen(file)
          setBoard(null)
        }} />}
      <TaskDialog plan={plan} reveal={revealFile} />
      {overview === 'tasks' ? <Planning plan={plan} reveal={revealFile} />
      : overview === 'change' ? <ChangePlanner graph={graph} state={change} setState={setChange}
        loading={loading} onJump={onJump} onOpen={onOpen} root={root} tasks={plan.tasks} busy={plan.busy || !!error}
        persist={persist} showTasks={() => setOverview('tasks')} reveal={revealFile} />
      : overview === 'features' ? <Features graph={graph} state={feature} setState={setFeature} loading={loading}
        onJump={onJump} onOpen={onOpen} focus={id => { select(id,true); setLocal(true) }}
        planChange={openPlanner} contextIds={contextIds} preview={(ids,trace) => { setContextIds(ids); setContextOpen({trace}) }} />
      : overview === 'summary' ? <Overview progress={<TaskProgress plan={plan} show={() => setOverview('tasks')} />} graph={graph} loading={loading} boards={workspace.boards}
        openBoard={openBoard} select={(id, impact) => { select(id, true); setLocal(false); setImpact(impact); setDepth(Number.MAX_SAFE_INTEGER) }} />
      : overview ? <Architecture onOpen={onOpen} workspace={workspace} persist={persist} openBoard={() => openBoard()} graph={graph} loading={loading} state={architecture} setState={setArchitecture}
        inspect={link => { setLocal(!!architecture.system); inspect(link); camera.current = null }}
        selectFile={id => { select(id, true); setLocal(!!architecture.system); setExpanded(!!graph.symbols?.[id]?.length) }} /> : <>
      <div className="graph-body file-view">
        <div className="graph-stage">
          <GraphMap allNodes={allNodes} fileStates={plan.fileStates} nodes={nodes} links={links} camera={camera} frames={graph.frames} pins={pins}
            filtered={nodes.length !== graph.nodes.length} hidden={showSymbols} loading={loading}
            selection={selection} impact={showingImpact} analysis={analysis} route={route} inspected={inspected}
            onInspect={inspect} onSelect={select} onMove={moveFile} onReset={() => edit({ type: 'layout' })}
            options={options} onOptions={setOptions} />
          {!nodes.length && <div className="graph-empty">
            {loading ? 'Mapping files…' : graph.nodes.length ? 'No connected files. Show isolated files to add links.' :
              'No supported files found. Create a code file or Markdown note to get started.'}
          </div>}
          {showSymbols && <GraphSymbols workspace={workspace} openBoard={openBoard} key={selection} file={selection} graph={graph}
            active={symbol} onActive={setSymbol} onOpen={onOpen} onNote={onNote} onJump={onJump} onClose={() => setExpanded(false)} />}
        </div>
        {!selection && graph.nodes.length > pageSize && recent.length > 0 &&
          <aside className="graph-inspector graph-recent" aria-label="Recently viewed files">
            <div className="graph-inspector-title">
              <strong>Recently viewed</strong>
              <button onClick={() => setRecent([])} title="Close recent files" aria-label="Close recent files">×</button>
            </div>
            {recent.map(id => <div className="graph-relation" key={id}>
              <button onClick={() => select(id, true)}>{id}</button>
            </div>)}
          </aside>}
        {selection && <aside ref={inspector} className="graph-inspector">
          <div className="graph-inspector-title">
            <strong>{basename(selection)}</strong>
            <button onClick={() => select(null)} title="Clear selection">×</button>
          </div>
          <p>{selection}</p>
          <div className="graph-actions">
            <button className="graph-primary" onClick={() => onOpen(selection)}>Open file</button>
            <button aria-pressed={local} onClick={() => { setExpanded(false); setImpact(false); setLocal(!local); camera.current = null }}>{local ? 'All files' : 'Focus'}</button>
            <button aria-pressed={impact} onClick={() => {
              setImpact(!impact)
              setLocal(false)
              setExpanded(false)
              setInspection(null)
              camera.current = null
            }}>Impact</button>
          </div>
          {allowedPath(selection) && <button className="file-note" aria-pressed={contextIds.includes(selection)}
            disabled={loading || (!contextIds.includes(selection) && contextIds.length >= maxFiles)}
            onClick={() => setContextIds(prev => prev.includes(selection) ? prev.filter(id => id !== selection) : [...prev, selection])}>
            {contextIds.includes(selection) ? '✓ In AI context · Remove' : '+ Add to AI context'}
          </button>}
          {showingImpact && <GraphImpact path={path} onTrace={setTrace} analysis={analysis} graph={graph} depth={depth}
            onDepth={value => { setDepth(value); camera.current = null }} onSelect={id => select(id, true)} />}
          {!showingImpact && <>
          {!!symbols?.length && <button className="graph-expand" aria-expanded={showSymbols}
            onClick={() => setExpanded(!expanded)}>
            {showSymbols ? '▾ Collapse' : '▸ Expand'} symbols · {symbols.length}
          </button>}
          <button className="file-note" onClick={() => onNote(selection)}>+ Add file note</button>
          <FileTasks plan={plan} file={selection} />
          <SketchButton file={selection} graph={graph} workspace={workspace} openBoard={openBoard} />
          <p>{symbols?.length ? symbols.filter(s => s.exported).length + ' exported symbols · ' : ''}
            {new Set(outgoing.filter(isDependency).map(l => l.target)).size} dependencies · {dependentCount} potential dependents</p>
          {workspace.boards.filter(b => b.file === selection && b.symbol && !b.detached).map(b =>
            <button className="note-anchor" key={b.id} onClick={() => openBoard(selection, b.symbol, b)}>Sketch · {b.symbol.name}</button>)}
          {outgoing.filter(l => l.anchors?.length && graph.symbols[l.target]).map(l => l.anchors.map(name => {
            const unique = graph.symbols[l.target]?.filter(s => s.name === name).length === 1
            return <button className="note-anchor" key={JSON.stringify([l.target, name])} disabled={!unique}
              onClick={() => showAnchor(l.target, name)}>
              {l.target}#{name}{unique ? ' ↗' : ' · No unique declaration'}
            </button>
          }))}
          {inspected && <LinkEvidence key={inspection + graph.revisions[inspected.source]}
            root={root} link={inspected} revision={graph.revisions[inspected.source]}
            onJump={onJump} onSelect={id => select(id, true)} onClose={() => setInspection(null)} />}
          <h4>Add connection</h4>
          {graph.nodes.length > 100 && <>
            <input className="graph-target-filter" aria-label="Filter connection targets" placeholder="Find a path…"
              value={targetFilter} onChange={e => { setTargetFilter(e.target.value); setTarget('') }} />
            {targets.count > 100 && <p>Showing 100 of {targets.count} matches. Type a path to narrow the list.</p>}
          </>}
          <div className="graph-actions">
            <select aria-label="Link to file" value={target} onChange={e => setTarget(e.target.value)}>
              <option value="">Choose file…</option>
              {targets.items
                .map(n => <option key={n.id} value={n.id}>{n.id}</option>)}
            </select>
            <button disabled={!target} onClick={() => edit({ type: 'link', source: selection, target })}>Link</button>
          </div>
          {[...outgoing, ...incoming].some(l => l.typeOnly) &&
            <p>Dotted links carry types only. Impact excludes these links.</p>}
          <Relations title="Outgoing" links={outgoing} field="target" onSelect={id => select(id, true)} onInspect={inspect} onRemove={l => edit({ ...l, type: 'unlink' })} />
          <Relations title="Backlinks" links={incoming} field="source" onSelect={id => select(id, true)} onInspect={inspect} onRemove={l => edit({ ...l, type: 'unlink' })} />
          {!incoming.length && !outgoing.length && <p>{graph.limited || graph.errors || graph.skipped
            ? 'No links found in this partial scan.' : 'No links yet.'}</p>}
          </>}
        </aside>}
      </div>
      <div className="graph-footer">
        {showingImpact ? <>
          <span><i style={{ background: '#fafafa' }} />Selected</span>
          <span><i style={{ background: '#83e0c5' }} />Direct</span>
          <span><i style={{ background: '#adbcff' }} />Indirect</span>
          <span><i style={{ background: '#ff9a91' }} />Cycle</span>
        </> : <>
        <span className="graph-tip">Hover to trace · Click a connection to inspect · Drag a file to pin</span>
        <label><input type="checkbox" checked={isolated} disabled={!!focused}
          onChange={e => { setIsolated(e.target.checked); camera.current = null }} /> Isolated files</label>
        </>}
      </div>
      </>}
    </div>
  )
}
