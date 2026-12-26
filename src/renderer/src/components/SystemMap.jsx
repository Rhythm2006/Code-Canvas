import GraphList from './GraphList'
import { useMemo, useRef } from 'react'
import { summarize } from '../lib/summary.mjs'
import { systemMap } from '../lib/system-map.mjs'
import GraphMap from './GraphMap'
import { useMapLayout } from './useMapLayout'

const empty = new Map()
const display = { arrows: true, colors: false }
const count = n => n + (n === 1 ? ' file' : ' files')

export default function SystemMap({ graph, state, setState, inspect, selectFile, onOpen, loading, switcher }) {
  const { trail, support, selection, pair, pins = empty, options = display } = state.guide || {}
  const camera = useRef(null)
  const panel = useRef(null)
  const summary = useMemo(() => summarize(graph), [graph])
  const { starts, stack, importance } = summary.profile
  const data = useMemo(() => systemMap(graph, summary, trail, support), [graph, summary, trail, support])
  const { groups, links, owner, crumbs, sourceCount } = data
  const layout = useMapLayout(data)
  const labels = useMemo(() => new Map([...groups].map(([id, g]) => [id, g.label])), [groups])
  const group = groups.get(selection)
  const connection = pair && links.find(l => l.source === pair.source && l.target === pair.target)
  const visibleStarts = starts.filter(s => owner.has(s.id))
  const first = owner.get(visibleStarts[0]?.id)
  const nodes = useMemo(() => layout?.nodes?.map(n => {
    const g = groups.get(n.id)
    const title = g.label.length > 23 ? '…' + g.label.slice(-22) : g.label
    return { ...n, ...pins.get(n.id), caption: g.label,
      label: title + (g.leaf ? '' : ' · ' + g.files.length),
      tint: g.support ? '#91929e' : n.id === first ? '#80dfc2' : g.leaf ? '#93b9f4' : '#b09aef',
      r: g.leaf ? 9 : 12 + Math.min(11, Math.sqrt(g.files.length) * 1.6) }
  }) || [], [layout, groups, pins, first])

  function patch(changes) {
    setState(prev => ({ ...prev, guide: { ...prev.guide, ...changes } }))
  }
  function choose(selection, link) {
    patch({ selection, pair: link && { source:link.source, target:link.target } })
    panel.current?.scrollTo(0,0)
  }
  function navigate(path, show = support) {
    camera.current = null
    patch({ trail:path, support:show, selection:null, pair:null, pins:empty })
    panel.current?.scrollTo(0,0)
  }
  const path = crumbs.map(g => g.files[0])
  function back() {
    if (connection) choose(connection.source)
    else if (group) choose(null)
    else if (crumbs.length) navigate(path.slice(0,-1))
  }
  function insight(area) {
    if (!area || area.page) return null
    const targets = area.outgoing.filter(l => !groups.get(l.target)?.page).map(l => labels.get(l.target))
    if (!targets.length) return null
    const list = targets.length <= 3 ? new Intl.ListFormat('en').format(targets) :
      targets.slice(0,2).join(', ') + ' and ' + (targets.length - 2) + ' other areas'
    return <p className="system-insight">{area.leaf ? area.label : 'Files in ' + area.label} {area.leaf ? 'depends' : 'depend'} on {list}.</p>
  }
  function file(id) {
    const incoming = importance.get(id)
    return <button key={id} className="arch-row" onClick={() => selectFile(id)}>
      <span>{id}</span><small>{incoming ? count(incoming) + ' ' : ''}↗</small>
    </button>
  }
  function connections(title, items, key) {
    if (!items.length) return null
    return <section><h4>{title}</h4>{items.map(link =>
      <button key={link[key]} className="arch-row" onClick={() => choose(link.source, link)}>
        <span>{labels.get(link[key])}</span><small>{link.evidence.length} ↗</small>
      </button>)}</section>
  }

  return <div className="architecture system-map" onKeyDown={e => {
    if (e.key === 'Escape') { e.stopPropagation(); back() }
  }}>
    <div className="system-stage">
      <nav aria-label="Map path">
        <button onClick={() => navigate([])} disabled={!crumbs.length && !group}>System map</button>
        {crumbs.map((g,i) => <button key={i} onClick={() => navigate(path.slice(0,i + 1))}>› {g.label}</button>)}
      </nav>
      <div className="graph-stage">
        {nodes.length ? <GraphMap nodes={nodes} links={links} captions={labels} camera={camera}
          frames={pins.size ? [] : layout.frames} pins={new Set(pins.keys())} loading={loading}
          selection={group?.id} route={empty} inspected={connection}
          onInspect={link => choose(link.source, link)} onSelect={id => choose(id)}
          onMove={(id, point) => patch({ pins:new Map(pins).set(id, point) })}
          onReset={() => { camera.current = null; patch({ pins:empty }) }}
          options={options} onOptions={options => patch({ options })} system />
          : <div className="graph-empty">{layout?.error || (loading || graph.nodes.length ? 'Mapping system…' : 'No indexed files.')}</div>}
      </div>
      <div className="system-key">
        {first && <span className="system-start">● Suggested start</span>}
        <span>Arrows point to dependencies</span>
        {sourceCount > 0 && sourceCount < graph.nodes.length && <label>
          <input type="checkbox" checked={!!support} onChange={e => navigate([], e.target.checked)} />
          Include support files ({graph.nodes.length - sourceCount})
        </label>}
      </div>
    </div>
    <aside className="graph-inspector arch-inspector" ref={panel}>
      {switcher}
      <div className="graph-inspector-title">
        <strong>{connection ? 'Connection details' : group?.label || crumbs.at(-1)?.label || 'System overview'}</strong>
        {(group || crumbs.length > 0) && <button onClick={back}>← Back</button>}
      </div>
      {connection ? <>
        <p>{labels.get(connection.source)} → {labels.get(connection.target)}</p>
        <h4>Source connections · {connection.evidence.length}</h4>
        <GraphList key={connection.source + connection.target} items={connection.evidence}>{l =>
          <button className="arch-edge" key={JSON.stringify([l.source,l.target,l.kind])} onClick={() => inspect(l)}>
            <small>{l.kind} ↗</small>{l.source}<span>→ {l.target}</span>
          </button>}</GraphList>
      </> : group ? <>
        <p>{group.reason}</p>
        {!group.leaf && <p>{count(group.files.length)} · {group.internal} internal dependencies</p>}
        {group.files.length === 1
          ? <button className="arch-expand" onClick={() => selectFile(group.id)}>Explore file ↗</button>
          : <button className="arch-expand" onClick={() => navigate([...path,group.id])}>Explore {group.label}</button>}
        {insight(group)}
        {connections('Depends on',group.outgoing,'target')}
        {connections('Used by',group.incoming,'source')}
        {!group.leaf && <><h4>Files · by source importers</h4>
          <GraphList key={group.id} items={[...group.files].sort((a,b) => (importance.get(b) || 0) - (importance.get(a) || 0))}>{file}</GraphList></>}
      </> : <>
        {graph.limited && <p>Partial scan. Some folders and connections may be missing.</p>}
        <p>{count(owner.size)} · {data.dependencies} dependencies within this view</p>
        {insight(groups.get(first))}
        {!!visibleStarts.length && <section><h4>Where to start</h4>
          {visibleStarts.slice(0,3).map(item => <button key={item.id} className="start-link" onClick={() => selectFile(item.id)}>
            <span>{item.id} ↗</span><small>{item.declared ? 'Declared' : 'Suggested'} · {item.reason}</small>
          </button>)}</section>}
        <h4>Explore the map</h4>
        <p>Select an area to see what it uses. Select an arrow to check the source.</p>
        {[...groups.values()].map(g => <button key={g.id} className="arch-row" onClick={() => choose(g.id)}>
          <span>{g.label}</span><small>{count(g.files.length)}</small></button>)}
        {!crumbs.length && !!stack.length && <section className="system-stack">
          <h4>Package declarations</h4>
          {stack.map(s => <button className="start-link" key={s.label} onClick={() => onOpen(s.manifest)}>
            <span>{s.label} ↗</span><small>{s.manifest} · {s.field}</small>
          </button>)}
        </section>}
        {!!data.hubs.length && <><h4>Most referenced in view</h4>
          {data.hubs.slice(0,4).map(h => <button key={h.id} className="arch-row" onClick={() => selectFile(h.id)}>
            <span>{h.id}</span><small>{h.count} incoming ↗</small></button>)}</>}
        <p>Areas are inferred from paths and dependencies. Static links can miss dynamic imports and do not establish execution order.</p>
      </>}
    </aside>
  </div>
}
