import { useMemo, useRef, useState } from 'react'
import { featureIndex, routesFrom, searchFeatures, traceEvidence } from '../lib/features.mjs'
import { allowedPath, maxFiles } from '../../../shared/context.mjs'
import './Features.css'

const location = item => item.file + (item.range ? ':' + item.range.startLineNumber : '')
const steps = n => n + (n === 1 ? ' step' : ' steps')

export default function Features({ graph, state, setState, loading, onJump, onOpen, focus, planChange, contextIds, preview }) {
  const { query = '', selected, support = false, destination = '' } = state
  const patch = changes => setState(prev => ({ ...prev, ...changes }))
  const [error,setError] = useState('')
  const [limit,setLimit] = useState(30)
  const pane = useRef(null)
  const index = useMemo(() => featureIndex(graph), [graph])
  const results = useMemo(() => searchFeatures(index,query,support), [index,query,support])
  const start = results.find(n => n.id === selected) || results[0]
  const files = start?.kind === 'file'
  const routes = useMemo(() => routesFrom(index,start?.id,support), [index,start,support])
  const reachable = id => routes.depths.has(id) && id !== start?.id
  const path = reachable(state.end) ? routes.path(state.end) : []
  const chain = start ? [start,...path.map(e => index.get(e.to))] : []
  const end = chain.at(-1)
  const targets = destination.trim() ? searchFeatures(index,destination,support,n => reachable(n.id)) :
    [...routes.depths.keys()].filter(reachable).map(id => index.get(id))
  const context = [...new Set([...contextIds,...chain.map(n => n.file),...path.flatMap(e => e.hops.map(h => h.file))])]
  const excluded = context.some(id => !allowedPath(id))
  const ready = !!graph.features
  const partial = graph.features?.limited || graph.features?.skipped
  function reset(changes) {
    patch({ selected:null, destination:'', end:null, ...changes })
    setError('')
    setLimit(30)
    pane.current?.scrollTo(0,0)
  }
  function pick(item) {
    reset({ query:item.name, selected:item.id, support:item.support || support })
  }
  function trace(id) {
    patch({ end:id, destination:'' })
    setError('')
    pane.current?.scrollTo(0,0)
  }
  function open(file,range) {
    if (!range) return onOpen(file)
    onJump(file,range,graph.revisions[file]).catch(e => setError(e.message))
  }
  return <div className="features">
    <aside className="feature-search">
      <h3>Find a feature</h3>
      <input type="search" autoFocus aria-label="Find a feature" placeholder="Try login or createApp" value={query}
        maxLength={120} onChange={e => reset({query:e.target.value})} />
      <label><input type="checkbox" checked={support} onChange={e => reset({support:e.target.checked})} />
        Include support files</label>
      {ready && <small>{results.length} matches</small>}
      <div className="feature-results">
        {ready && results.slice(0,limit).map(n => <button key={n.id} aria-pressed={n === start}
          onClick={() => reset({selected:n.id})}>
          <strong>{n.display}</strong><small>{n.kind} · {location(n)}</small>
        </button>)}
        {ready && results.length > limit && <button onClick={() => setLimit(limit + 30)}>Show more</button>}
      </div>
    </aside>
    <div className="feature-scroll" ref={pane}>
      {!ready || !start ? <div className="feature-welcome">
        <h2>{!ready ? loading ? 'Indexing saved code…' : 'Feature index unavailable' :
          query.trim() ? 'No matching names' : 'Follow a feature through the code'}</h2>
        <p>{!ready ? 'Analysis runs locally. Refresh to retry a failed scan.' :
          'Search for a file, function, method, property or call by name. Try a shorter term or include support files for tests and docs.'}</p>
        {ready && <div>{[...index.values()].filter(n => !n.support && n.outgoing.length && n.kind === 'function')
          .slice(0,5).map(n => <button key={n.id} onClick={() => pick(n)}>{n.display}</button>)}</div>}
      </div> : <div className="feature-content">
        <header>
          <div><h3>{files ? 'Dependency path' : 'Static call path'}</h3>
            <small>{routes.depths.size - 1} reachable within 12 steps</small></div>
          <button onClick={() => planChange(start)}>Plan this change</button>
          <button onClick={() => focus(end.file)}>Focus file</button>
          <button disabled={loading || excluded || context.length > maxFiles} onClick={() => preview(context,traceEvidence(index,path))}>Add path to AI context</button>
        </header>
        <p>{files ? 'Arrows follow saved dependencies. They do not imply a function call.' :
          'One possible path through saved JavaScript or TypeScript. Branches, callbacks and runtime values can change what runs.'}</p>
        {(excluded || context.length > maxFiles) && <p>AI context requires eligible paths and at most {maxFiles} files in total.</p>}
        {error && <p role="alert">{error}</p>}
        <div className="feature-path">
          {chain.map((node,i) => {
            const edge = path[i-1]
            const from = chain[i-1]
            return <div key={node.id}>
              {edge && <div className="feature-edge">
                <button disabled={!edge.range} onClick={() => open(from.file,edge.range)}>
                  ↓ {edge.verb}{edge.range && ' · line ' + edge.range.startLineNumber + ' ↗'}</button>
                {edge.inferred && <small>Inferred method target</small>}
                {edge.hops.length > 0 && <details>
                  <summary>Import evidence · {edge.hops.length}</summary>
                  {edge.hops.map(h => <button key={h.file} onClick={() => open(h.file,h.range)}>
                    {location(h)} → {h.target} ↗</button>)}
                </details>}
              </div>}
              <div className="feature-step">
                <b>{i+1}</b>
                <button onClick={() => open(node.file,node.range)}>
                  <strong>{node.display} ↗</strong><small>{node.kind} · {location(node)}</small>
                </button>
                {i > 0 && <button onClick={() => pick(node)}>Start here</button>}
              </div>
            </div>
          })}
        </div>
        {path.length > 0 && <button onClick={() => trace(null)}>← Clear path</button>}
        {start.owner && <button onClick={() => pick(index.get(start.owner))}>Trace enclosing function · {index.get(start.owner).display}</button>}
        {!files && <button onClick={() => pick(index.get(JSON.stringify([end.file,''])))}>Trace file dependencies</button>}
        {routes.depths.size > 1 && <section>
          <h4>Trace from {start.display} to…</h4>
          <input type="search" aria-label="Trace destination" placeholder="Filter reachable targets" maxLength={120}
            value={destination} onChange={e => patch({destination:e.target.value})}/>
          {!targets.length && <p>No matching reachable target. Try another starting point.</p>}
          <div className="feature-list">{targets.map(n =>
            <button key={n.id} onClick={() => trace(n.id)} aria-pressed={end === n}>
              <strong>{n.display}</strong><small>{steps(routes.depths.get(n.id))} · {location(n)}</small>
            </button>)}</div>
        </section>}
        {routes.depths.size === 1 && <p>No outgoing {files ? 'dependencies' : 'calls with resolved targets'} found here.</p>}
        <section>
          <h4>{files ? 'Files using ' : 'Calls to '}{end.display}</h4>
          <div className="feature-list">{end.incoming.filter(e => support || !index.get(e.from).support).map((edge,i) => {
            const parent = index.get(edge.from)
            return <button key={i} onClick={() => pick(parent)}>
              <strong>{parent.display}</strong><small>{edge.inferred && 'Inferred · '}{location({file:parent.file,range:edge.range})}</small>
            </button>
          })}</div>
          {!end.incoming.some(e => support || !index.get(e.from).support) && <p>No indexed callers in this selection.</p>}
        </section>
        {!!end.unresolved.length && <details className="feature-unknown">
          <summary>Calls with unknown targets · {end.unresolved.length}</summary>
          <div className="feature-list">{end.unresolved.map((call,i) =>
            <button key={i} onClick={() => open(end.file,call.range)}>{call.name}() · line {call.range.startLineNumber} ↗</button>)}</div>
        </details>}
      </div>}
      {!!partial && <p role="status">Partial feature index. {graph.features.skipped} scripts skipped. {graph.features.limited && 'Index limit reached.'}</p>}
    </div>
  </div>
}
