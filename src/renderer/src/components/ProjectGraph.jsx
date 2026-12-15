import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { edgeId, GraphEdges, LinkEvidence } from './GraphEdges'
import { analyzeImpact, isDependency } from '../lib/impact.mjs'
import GraphImpact from './GraphImpact'
import GraphSymbols from './GraphSymbols'
import './ProjectGraph.css'

const empty = { nodes: [], links: [] }
const basename = id => id.split('/').pop()
const clamp = value => Math.max(0.035, Math.min(value, 5))
const colors = { Code: '#8cb5fa', Notes: '#c6a4fa', Styles: '#70d5bd', Data: '#f1bb7c' }

function category(id) {
  if (/\.(md|markdown|mdx|txt)$/i.test(id)) return 'Notes'
  if (/\.s?css$/i.test(id)) return 'Styles'
  if (/\.(json|ya?ml|toml|xml|sql)$/i.test(id)) return 'Data'
  return 'Code'
}

function fit(nodes, { width, height }) {
  if (!nodes.length) return { x: 0, y: 0, k: 1 }
  const xs = nodes.map(n => n.x)
  const ys = nodes.map(n => n.y)
  const left = Math.min(...xs), right = Math.max(...xs)
  const top = Math.min(...ys), bottom = Math.max(...ys)
  const k = clamp(Math.min(1.35, (width - 138) / (right - left || 1), (height - 118) / (bottom - top || 1)))
  return { k, x: (width - (left + right) * k) / 2, y: (height - (top + bottom) * k) / 2 }
}

function Relations({ title, links, field, onSelect, onInspect, onRemove }) {
  if (!links.length) return null
  return <section>
    <h4>{title} · {links.length}</h4>
    {links.map(link => (
      <div className="graph-relation" key={link[field] + link.kind}>
        <button title={link[field]} onClick={() => onSelect(link[field])}>
          <span>{basename(link[field])}</span>
        </button>
        <button className="graph-explain" title={`Inspect ${link.kind} from ${link.source} to ${link.target}`}
          onClick={() => onInspect(link)}>
          <small>{link.kind}{link.occurrences?.length ? ' · ' + link.occurrences.length : ''}</small>
        </button>
        {link.kind === 'manual' &&
          <button title="Remove manual link" onClick={() => onRemove(link)}>×</button>}
      </div>
    ))}
  </section>
}

export default function ProjectGraph({ root, version, onRefresh, onOpen, viewRef, onJump }) {
  const saved = viewRef.current.root === root ? viewRef.current : {}
  const [inspection, setInspection] = useState(saved.inspection ?? null)
  const [expanded, setExpanded] = useState(saved.expanded ?? false)
  const [trace, setTrace] = useState(saved.trace ?? null)
  const [impact, setImpact] = useState(saved.impact ?? false)
  const [depth, setDepth] = useState(saved.depth ?? 1000)
  const inspector = useRef(null)
  const [graph, setGraph] = useState(empty)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)
  const [query, setQuery] = useState(saved.query ?? '')
  const [selection, setSelection] = useState(saved.selection ?? null)
  const [local, setLocal] = useState(saved.local ?? false)
  const [isolated, setIsolated] = useState(saved.isolated ?? true)
  const [target, setTarget] = useState('')
  const [size, setSize] = useState({ width: 800, height: 600 })
  const [camera, setCamera] = useState(saved.camera ?? null)
  const [hover, setHover] = useState(null)
  const svg = useRef(null)
  const drag = useRef(null)
  useLayoutEffect(() => {
    viewRef.current = { root, selection, local, isolated, camera, inspection, expanded, impact, depth, trace, query }
  }, [root, selection, local, isolated, camera, inspection, expanded, impact, depth, trace, query])

  useEffect(() => {
    let current = true
    setHover(null)
    setLoading(true)
    setError('')
    window.api.scanGraph(root).then(data => {
      if (!current) return
      setGraph(data)
      setInspection(key => key && data.links.some(l => edgeId(l) === key) ? key : null)
      setTarget('')
      setSelection(id => data.nodes.some(n => n.id === id) ? id : null)
    }).catch(err => current && setError(err.message))
      .finally(() => current && setLoading(false))
    return () => { current = false }
  }, [root, version])

  // Pick up files exported from another tool while Code Canvas was in the background.
  useEffect(() => {
    window.addEventListener('focus', onRefresh)
    return () => window.removeEventListener('focus', onRefresh)
  }, [onRefresh])

  useLayoutEffect(() => {
    const observer = new ResizeObserver(([entry]) => {
      setSize(entry.contentRect)
    })
    observer.observe(svg.current)
    return () => observer.disconnect()
  }, [])

  const degree = useMemo(() => {
    const counts = new Map()
    for (const { source, target } of graph.links) {
      for (const id of [source, target]) counts.set(id, (counts.get(id) || 0) + 1)
    }
    return counts
  }, [graph.links])
  const incoming = graph.links.filter(l => l.target === selection)
  const outgoing = graph.links.filter(l => l.source === selection)
  const analysis = useMemo(() => selection && analyzeImpact(selection, graph.links), [selection, graph.links])
  const showingImpact = impact && !!selection
  const path = showingImpact && trace && analysis.distance.get(trace) <= depth ? analysis.pathToStart(trace) : []
  const route = new Map(path.map((id, i) => [id, path[i + 1]]))
  const focus = hover || (showingImpact ? null : selection)
  const neighbors = new Set([focus])
  for (const { source, target } of graph.links) {
    if (source === focus) neighbors.add(target)
    if (target === focus) neighbors.add(source)
  }
  const nearby = new Set([selection, ...incoming.map(l => l.source), ...outgoing.map(l => l.target)])
  const focused = selection && local
  const inScope = id => analysis.distance.get(id) <= depth
  const nodes = showingImpact ? graph.nodes.filter(n => inScope(n.id)) : graph.nodes.filter(n => focused ? nearby.has(n.id) : isolated || degree.has(n.id) || n.id === selection)
  const links = showingImpact
    ? graph.links.filter(l => isDependency(l) && inScope(l.source) && inScope(l.target))
    : focused ? [...incoming, ...outgoing] : graph.links
  const matches = query.trim() ? graph.nodes.filter(n => n.id.toLowerCase().includes(query.trim().toLowerCase())) : []
  const view = camera || fit(nodes, size)
  const points = new Map(nodes.map(n => [n.id, {
    x: view.x + n.x * view.k, y: view.y + n.y * view.k,
    r: (5 + Math.min(8, Math.sqrt(degree.get(n.id) || 0) * 1.8)) * Math.min(1.3, Math.sqrt(view.k)),
  }]))

  const symbols = graph.symbols?.[selection]
  const showSymbols = expanded && !!symbols?.length
  const inspected = inspection && graph.links.find(l => edgeId(l) === inspection)

  function inspect(link) {
    select(link.source)
    setInspection(edgeId(link))
    inspector.current?.scrollTo(0, 0)
  }

  function select(id, reveal = false) {
    setExpanded(false)
    setImpact(false)
    setTrace(null)
    setInspection(null)
    setSelection(id)
    setHover(null)
    setQuery('')
    setTarget('')
    if (reveal || local || showingImpact) setCamera(null)
    if (!id) setLocal(false)
  }

  async function edit(change) {
    try {
      await window.api.editGraph(root, change)
      if (change.type === 'layout') {
        setCamera(null)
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
      setCamera(null)
    }
  }

  function zoom(factor, x = size.width / 2, y = size.height / 2) {
    const k = clamp(view.k * factor)
    setCamera({ x: x - (x - view.x) * k / view.k, y: y - (y - view.y) * k / view.k, k })
  }

  function start(e) {
    if (e.button !== 0) return
    if (loading) return
    const id = e.target.closest('[data-node]')?.dataset.node
    drag.current = { x: e.clientX, y: e.clientY, view, node: graph.nodes.find(n => n.id === id) }
    svg.current.setPointerCapture(e.pointerId)
  }

  function move(e) {
    const d = drag.current
    if (!d) return
    const dx = e.clientX - d.x, dy = e.clientY - d.y
    if (!d.moved && Math.hypot(dx, dy) < 4) return
    d.moved = true
    if (!d.node) {
      setCamera({ ...d.view, x: d.view.x + dx, y: d.view.y + dy })
      return
    }
    setCamera(d.view)
    d.position = { x: d.node.x + dx / d.view.k, y: d.node.y + dy / d.view.k }
    setGraph({ ...graph, nodes: graph.nodes.map(n => n.id === d.node.id ? { ...n, ...d.position } : n) })
  }

  function end() {
    const d = drag.current
    drag.current = null
    if (!d) return
    if (!d.moved) select(d.node?.id || null)
    else if (d.position) edit({ type: 'move', source: d.node.id, position: d.position })
  }

  const notice = [
    error || graph.warning,
    graph.limited && 'Scan limit reached',
    graph.unresolved > 0 && `${graph.unresolved} unresolved relative imports`,
    graph.computed > 0 && `${graph.computed} computed imports skipped`,
    graph.skipped > 0 && `${graph.skipped} large or unreadable items skipped`,
    graph.errors > 0 && `${graph.errors} files with syntax errors`,
  ].filter(Boolean).join(' · ')

  return (
    <div className="project-graph" onKeyDown={e => {
      if (e.key === 'Escape') showSymbols ? setExpanded(false) : query ? setQuery('') : select(null)
    }}>
      <div className="graph-heading">
        <strong>Project graph</strong>
        <span>{graph.nodes.length} files · {graph.links.length} links</span>
        <div className="graph-search">
          <input type="search" placeholder="Find a file…" aria-label="Find a file" value={query}
            onChange={e => setQuery(e.target.value)}
            onKeyDown={e => { if (e.key === 'Enter' && matches.length) select(matches[0].id, true) }} />
          {query.trim() && <div className="graph-results">
            {!matches.length && <p>No matching files</p>}
            {matches.map(n => <button key={n.id} onClick={() => select(n.id, true)}>{n.id}</button>)}
          </div>}
        </div>
        <button onClick={onRefresh} disabled={loading} title="Scan saved files again">↻ Refresh</button>
      </div>
      {notice && <div className="graph-notice" role="status">{notice}</div>}
      <div className="graph-body">
        <div className="graph-stage">
          <svg aria-hidden={showSymbols} style={showSymbols ? { visibility: 'hidden' } : undefined} ref={svg} width="100%" height="100%" aria-label="Project files and connections"
            onPointerDown={start} onPointerMove={move} onPointerUp={end} onPointerCancel={() => { drag.current = null }}
            onWheel={e => {
              const rect = svg.current.getBoundingClientRect()
              zoom(Math.exp(-e.deltaY * 0.0015), e.clientX - rect.left, e.clientY - rect.top)
            }}>
            <defs>
              <marker id="edge-arrow" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="7" markerHeight="7" orient="auto" markerUnits="userSpaceOnUse">
                <path d="M0 0L8 4L0 8Z" fill="context-stroke" />
              </marker>
            </defs>
            <GraphEdges route={route} links={links} points={points} focus={focus} selected={inspected} onInspect={inspect} />
            {nodes.map(({ id }) => {
              const { x, y, r } = points.get(id)
              const active = id === focus || id === selection || route.has(id)
              const color = !showingImpact ? colors[category(id)]
                : id === selection ? '#fafafa' : analysis.cycle.has(id) ? '#ff9a91'
                : analysis.distance.get(id) === 1 ? '#83e0c5' : '#adbcff'
              const showLabel = active || (focus ? neighbors.has(id) : view.k > 0.56 || nodes.length < 24 ||
                (degree.get(id) >= 4 && view.k > 0.28))
              const name = basename(id)
              return <g key={id} data-node={id} role="button" aria-label={id} tabIndex={0}
                transform={`translate(${x} ${y})`} opacity={focus && !active && !neighbors.has(id) ? 0.32 : 1}
                onPointerEnter={() => !drag.current && setHover(id)} onPointerLeave={() => setHover(null)}
                onKeyDown={e => { if (e.key === 'Enter') select(id) }}
              >
                <title>{id}</title>
                <circle r={Math.max(r + 6, 11)} fill="transparent" />
                {active && <circle r={r + 5} stroke={color} fill={color} fillOpacity=".14" />}
                <circle r={r} fill={color} />
                {showLabel && <text y={r + 17} textAnchor="middle">
                  {name.length > 19 ? name.slice(0, 11) + '…' + name.slice(-6) : name}
                </text>}
              </g>
            })}
          </svg>
          {!nodes.length && <div className="graph-empty">
            {loading ? 'Mapping files…' : graph.nodes.length ? 'No connected files. Show isolated files to add links.' :
              'No supported files found. Create a code file or Markdown note to get started.'}
          </div>}
          {!showSymbols && <div className="graph-tools">
            <button onClick={() => zoom(1.25)} title="Zoom in">+</button>
            <button onClick={() => zoom(0.8)} title="Zoom out">−</button>
            <button onClick={() => setCamera(null)}>Fit</button>
            <button disabled={loading || !nodes.length} title="Clear saved positions and arrange files automatically" onClick={() => edit({ type: 'layout' })}>Auto layout</button>
          </div>}
          {showSymbols && <GraphSymbols key={selection} file={selection} symbols={symbols}
            revision={graph.revisions[selection]} onJump={onJump} onClose={() => setExpanded(false)} />}
        </div>
        {selection && <aside ref={inspector} className="graph-inspector">
          <div className="graph-inspector-title">
            <strong>{basename(selection)}</strong>
            <button onClick={() => select(null)} title="Clear selection">×</button>
          </div>
          <p>{selection}</p>
          <div className="graph-actions">
            <button className="graph-primary" onClick={() => onOpen(selection)}>Open file</button>
            <button aria-pressed={local} onClick={() => { setExpanded(false); setImpact(false); setLocal(!local); setCamera(null) }}>{local ? 'All files' : 'Focus'}</button>
            <button aria-pressed={impact} onClick={() => {
              setImpact(!impact)
              setLocal(false)
              setExpanded(false)
              setInspection(null)
              setCamera(null)
            }}>Impact</button>
          </div>
          {showingImpact && <GraphImpact path={path} onTrace={setTrace} analysis={analysis} graph={graph} depth={depth}
            onDepth={value => { setDepth(value); setCamera(null) }} onSelect={id => select(id, true)} />}
          {!showingImpact && <>
          {!!symbols?.length && <button className="graph-expand" aria-expanded={showSymbols}
            onClick={() => setExpanded(!expanded)}>
            {showSymbols ? '▾ Collapse' : '▸ Expand'} symbols · {symbols.length}
          </button>}
          {inspected && <LinkEvidence key={inspection + graph.revisions[inspected.source]}
            root={root} link={inspected} revision={graph.revisions[inspected.source]}
            onJump={onJump} onSelect={id => select(id, true)} onClose={() => setInspection(null)} />}
          <h4>Add connection</h4>
          <div className="graph-actions">
            <select aria-label="Link to file" value={target} onChange={e => setTarget(e.target.value)}>
              <option value="">Choose file…</option>
              {graph.nodes.filter(n => n.id !== selection && !outgoing.some(l => l.kind === 'manual' && l.target === n.id))
                .map(n => <option key={n.id} value={n.id}>{n.id}</option>)}
            </select>
            <button disabled={!target} onClick={() => edit({ type: 'link', source: selection, target })}>Link</button>
          </div>
          <Relations title="Outgoing" links={outgoing} field="target" onSelect={id => select(id, true)} onInspect={inspect} onRemove={l => edit({ ...l, type: 'unlink' })} />
          <Relations title="Backlinks" links={incoming} field="source" onSelect={id => select(id, true)} onInspect={inspect} onRemove={l => edit({ ...l, type: 'unlink' })} />
          {!incoming.length && !outgoing.length && <p>No links yet.</p>}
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
        {Object.entries(colors).map(([label, color]) =>
          <span key={label}><i style={{ background: color }} />{label}</span>)}
        <span className="graph-manual">Manual</span>
        <span className="graph-tip">Select an arrow to inspect its source</span>
        <label><input type="checkbox" checked={isolated} disabled={!!focused}
          onChange={e => { setIsolated(e.target.checked); setCamera(null) }} /> Isolated files</label>
        </>}
      </div>
    </div>
  )
}
