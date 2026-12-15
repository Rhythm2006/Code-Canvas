import { useEffect, useMemo, useRef, useState } from 'react'
import { architecture, toggleFolder } from '../lib/architecture.mjs'
import MapTools from './MapTools'
import GraphMap from './GraphMap'
import { nodeRadius } from '../lib/graph-geometry.mjs'
import './Architecture.css'

const defaultDisplay = { arrows: true, colors: false }
const noRoute = new Map()

function useArchitectureLayout(data) {
  const [result, setResult] = useState(null)
  // A source edit that keeps the same topology needs no new layout.
  const key = JSON.stringify({
    paths: [...data.groups.keys()],
    links: data.links.map(({ source, target }) => ({ source, target })),
  })
  useEffect(() => {
    const request = JSON.parse(key)
    if (!request.paths.length) return
    const worker = new Worker(new URL('../lib/architecture.worker.mjs', import.meta.url), { type: 'module' })
    worker.onmessage = e => { setResult({ ...e.data, key }); worker.terminate() }
    worker.onerror = () => setResult({ key, error: 'Could not arrange folders. Switch to Files or refresh.' })
    worker.postMessage(request)
    return () => worker.terminate()
  }, [key])
  return result?.key === key ? result : null
}

export default function Architecture({ graph, state, setState, inspect, selectFile, loading, workspace, persist, openBoard }) {
  const { expanded = new Set(), selection, pair, positions, options } = state
  const patch = changes => setState(prev => ({ ...prev, ...changes }))
  const camera = useRef(null)
  const custom = state.custom === false ? null : workspace.groups
  const label = id => id === './' ? 'Root files' : workspace.groups.find(g => g.id === id)?.name || id.replace(/\/$/, '')
  const data = useMemo(() => architecture(graph, expanded, custom || []), [graph, expanded, custom])
  const layout = useArchitectureLayout(data)
  const group = data.groups.get(selection)
  const inspected = pair && data.links.find(l => l.source === pair.source && l.target === pair.target)
  const panel = useRef(null)
  const nodes = useMemo(() => layout?.nodes?.map(n => {
    const g = data.groups.get(n.id)
    const folder = n.id.endsWith('/')
    const name = label(n.id)
    const pin = positions.get(n.id)
    return { ...n, x: pin?.x ?? n.x, y: pin?.y ?? n.y, folder, custom: n.id.startsWith(':'),
      label: (name.length > 30 ? '…' + name.slice(-29) : name) + (folder ? ' · ' + g.files.length : ''),
      r: folder ? 13 + Math.min(12, Math.sqrt(g.files.length) * 2) : nodeRadius(g.incoming.length + g.outgoing.length) }
  }) || [], [layout, data, positions])

  function choose(id, link = null) {
    patch({ selection: id, pair: link && { source: link.source, target: link.target } })
    panel.current?.scrollTo(0, 0)
  }
  function toggle(folder) {
    camera.current = null
    patch({ expanded: toggleFolder(expanded, folder), selection: null, pair: null, positions: new Map() })
  }
  function list(title, items, direction) {
    if (!items.length) return null
    return <section><h4>{title}</h4>{items.map(link =>
      <button key={link[direction]} className="arch-row" onClick={() => choose(link.source, link)}>
        <span>{label(link[direction])}</span><small>{link.evidence.length} ↗</small>
      </button>)}</section>
  }
  const folders = [...data.groups.values()].filter(g => g.id.endsWith('/'))
  return <div className="architecture" onKeyDown={e => {
    if (e.key === 'Escape') { e.stopPropagation(); choose(inspected ? selection : null) }
  }}>
    <div className="graph-stage">
      {expanded.size > 0 && <div className="arch-collapse">
        {[...expanded].filter(id => !id.startsWith(':') || custom?.some(g => g.id === id)).map(id => <button key={id} onClick={() => toggle(id)} title={'Collapse ' + label(id)}>− {label(id)}</button>)}
      </div>}
      {nodes.length > 0 ? <GraphMap nodes={nodes} links={data.links} camera={camera}
        frames={positions.size ? [] : layout.frames} pins={new Set(positions.keys())} loading={loading}
        selection={group?.id} route={noRoute} inspected={inspected}
        onInspect={link => choose(link.source, link)} onSelect={id => choose(id)}
        onMove={(id, point) => patch({ positions: new Map(positions).set(id, point) })}
        onReset={() => { camera.current = null; patch({ positions: new Map() }) }}
        options={options || defaultDisplay} onOptions={options => patch({ options })} />
        : <div className="graph-empty">{layout?.error || (loading || graph.nodes.length ? 'Mapping architecture…' : 'No supported files in this folder.')}</div>}
    </div>
    <aside className="graph-inspector arch-inspector" ref={panel}>
      <div className="graph-inspector-title">
        <strong>{inspected ? 'Connection details' : group ? label(group.id) : 'Project overview'}</strong>
        {group && <button title="Back to overview" onClick={() => choose(null)}>×</button>}
      </div>
      <MapTools graph={graph} workspace={workspace} persist={persist} state={state} patch={patch}
        camera={camera} defaults={defaultDisplay} nodes={nodes} openBoard={openBoard} />
      {inspected ? <>
        <p>{label(inspected.source)} → {label(inspected.target)}</p>
        <button onClick={() => choose(inspected.source)}>← Back to {label(inspected.source)}</button>
        <h4>Source connections · {inspected.evidence.length}</h4>
        {inspected.evidence.map(l =>
          <button className="arch-edge" key={JSON.stringify([l.source,l.target,l.kind])} onClick={() => inspect(l)}>
            <small>{l.kind} ↗</small>{l.source}<span>→ {l.target}</span>
          </button>)}
      </> : group ? <>
        <p>{group.files.length} {group.files.length === 1 ? 'file' : 'files'} · {group.internal} internal dependencies</p>
        {group.id.endsWith('/') ? <button className="arch-expand" onClick={() => toggle(group.id)}>{group.id.startsWith(':') ? 'Expand group' : 'Expand folder'}</button>
          : <button className="arch-expand" onClick={() => selectFile(group.id)}>Explore file ↗</button>}
        {list('Depends on', group.outgoing, 'target')}
        {list('Used by', group.incoming, 'source')}
        {group.id.endsWith('/') && <><h4>Files</h4>{group.files.map(id =>
          <button key={id} className="arch-row" onClick={() => selectFile(id)}>
            <span>{id}</span><small>{graph.symbols?.[id]?.length || ''} ↗</small>
          </button>)}</>}
      </> : <>
        <p>{graph.nodes.length} files · {data.dependencies} code dependencies</p>
        <p>Arrows point to dependencies. Select a line to see the files behind it. Note references and manual links are excluded.</p>
        {!!folders.length && <><h4>Folders & groups · {folders.length}</h4>
          {folders.map(g => <button key={g.id} className="arch-row" onClick={() => choose(g.id)}>
            <span>{label(g.id)}</span><small>{g.files.length} {g.files.length === 1 ? 'file' : 'files'}</small></button>)}</>}
        {!!data.hubs.length && <><h4>Most referenced files</h4>
          {data.hubs.slice(0, 6).map(h => <button key={h.id} className="arch-row" onClick={() => selectFile(h.id)}>
            <span>{h.id}</span><small>{h.count} incoming</small></button>)}</>}
        {!data.dependencies && <p>No code dependencies found. Choose a file to explore it.</p>}
      </>}
    </aside>
  </div>
}
