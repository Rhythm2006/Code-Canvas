import GraphList from './GraphList'
export default function GraphImpact({ path, onTrace, analysis, depth, onDepth, onSelect, graph }) {
  const trace = path[0]
  const visible = analysis.consumers.filter(c => c.hops <= depth)
  const direct = visible.filter(c => c.hops === 1).length
  const partial = graph.limited || graph.errors || graph.skipped || graph.unresolved || graph.configIssues?.length || graph.computed
  return (
    <section className="impact">
      <h4>Potential impact</h4>
      <p>Based on saved code. Type-only imports, notes and manual links are excluded.</p>
      {!!partial && <p className="impact-warning">Partial analysis. Some sources or imports could not be resolved.</p>}
      <select aria-label="Dependency depth" value={depth} onChange={e => onDepth(Number(e.target.value))}>
        <option value={1}>Direct only</option>
        <option value={2}>Up to 2 hops</option>
        <option value={3}>Up to 3 hops</option>
        <option value={Number.MAX_SAFE_INTEGER}>All depths</option>
      </select>
      {!!analysis.loop.length && <div className="impact-loop">
        <strong>Dependency cycle</strong>
        <div>{analysis.loop.join(' → ')}</div>
      </div>}
      <h4>{direct} direct · {visible.length - direct} indirect</h4>
      {!visible.length && <p>No dependents found in the scanned files.</p>}
      {path.length > 0 && <div className="impact-trace">
        <strong>Shortest path</strong>
        <GraphList key={trace} items={path}>{(id, index) => <button key={id} onClick={() => onSelect(id)}>{index ? '→ ' : ''}{id}</button>}</GraphList>
      </div>}
      <div className="impact-list">
        <GraphList key={depth} items={visible}>{({ id, hops }) =>
          <button key={id} onClick={() => onTrace(id === trace ? null : id)} aria-pressed={trace === id}>
            <span>{id}</span>
            <small>{analysis.cycle.has(id) ? 'Cycle · ' : ''}{hops === 1 ? 'Direct' : hops + ' hops'}</small>
          </button>}</GraphList>
      </div>
    </section>
  )
}
