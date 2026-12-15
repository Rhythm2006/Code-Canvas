import { useEffect, useState } from 'react'

export const edgeId = link => JSON.stringify([link.source, link.target, link.kind])

// Curve reciprocal links apart. Parallel links of different kinds have
// separate hit areas and can also be reached from the inspector.
export function GraphEdges({ route, links, points, focus, selected, onInspect }) {
  const totals = new Map()
  const seen = new Map()
  const pair = (a, b) => a + '\0' + b
  for (const l of links) {
    const key = pair(l.source, l.target)
    totals.set(key, (totals.get(key) || 0) + 1)
  }
  return links.map(link => {
    const { source, target, kind } = link
    const key = pair(source, target)
    const index = seen.get(key) || 0
    seen.set(key, index + 1)
    const offset = totals.has(pair(target, source)) ? 20 + 32 * index : 32 * (index - (totals.get(key) - 1) / 2)
    const a = points.get(source), b = points.get(target)
    const length = Math.hypot(b.x - a.x, b.y - a.y) || 1
    const x = (a.x + b.x) / 2 - (b.y - a.y) * offset / length
    const y = (a.y + b.y) / 2 + (b.x - a.x) * offset / length
    const trim = Math.min(1, (b.r + 4) / (Math.hypot(x - b.x, y - b.y) || 1))
    const d = `M${a.x} ${a.y} Q${x} ${y} ${b.x + (x - b.x) * trim} ${b.y + (y - b.y) * trim}`
    const active = focus === source || focus === target
    const label = `${source} → ${target} · ${kind}`
    return <g key={edgeId(link)} className="graph-edge" data-traced={route.get(source) === target || undefined} role="button" tabIndex={0}
      aria-label={label} aria-pressed={selected === link} fill="none"
      onPointerDown={e => e.stopPropagation()} onClick={() => onInspect(link)}
      onKeyDown={e => {
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onInspect(link) }
      }}>
      <title>{label}</title>
      <path d={d} stroke="transparent" strokeWidth="14" />
      <path d={d} stroke={kind === 'manual' ? '#eabe75' : active ? '#a4cafd' : '#637385'}
        strokeDasharray={kind === 'manual' ? '5 4' : undefined}
        strokeWidth={active || kind === 'manual' ? 1.7 : 1.15}
        opacity={focus && !active ? 0.15 : 0.86} markerEnd="url(#edge-arrow)" />
    </g>
  })
}

function excerpt(lines, range) {
  const { startLineNumber, startColumn, endLineNumber, endColumn } = range
  const first = lines[startLineNumber - 1]
  if (startLineNumber === endLineNumber) return first.slice(startColumn - 1, endColumn - 1)
  return [first.slice(startColumn - 1), ...lines.slice(startLineNumber, endLineNumber - 1),
    lines[endLineNumber - 1].slice(0, endColumn - 1)].join('\n')
}

export function LinkEvidence({ root, link, revision, onJump, onSelect, onClose }) {
  const [lines, setLines] = useState(null)
  const [error, setError] = useState('')
  const [count, setCount] = useState(10)
  const { source, target, kind, occurrences } = link
  useEffect(() => {
    if (!occurrences?.length) return
    let current = true
    window.api.graphSource(root, source, revision).then(text => {
      if (!current) return
      if (text === null) setError('Source changed. Refresh the graph.')
      else setLines(text.split(/\r\n|[\n\r\u2028\u2029]/))
    }).catch(() => current && setError('Source unavailable. Refresh the graph.'))
    return () => { current = false }
  }, [root, source, revision, occurrences])

  return <section className="graph-evidence">
    <div className="graph-inspector-title">
      <h4>{kind} · {link.origin}</h4>
      <button title="Close connection" onClick={onClose}>×</button>
    </div>
    <button className="graph-path" onClick={() => onSelect(source)}>{source}</button>
    <button className="graph-path" onClick={() => onSelect(target)}>→ {target}</button>
    {error && <p role="alert">{error}</p>}
    {lines && occurrences.slice(0, count).map(range => (
      <button className="graph-occurrence" key={range.startLineNumber + ':' + range.startColumn}
        onClick={() => onJump(source, range, revision).catch(err => setError(err.message))}>
        <span>Line {range.startLineNumber} · Open source ↗</span>
        <code>{excerpt(lines, range).slice(0, 300)}</code>
      </button>
    ))}
    {occurrences?.length > count && <button onClick={() => setCount(count + 10)}>More references</button>}
    {!occurrences?.length && <p>{kind === 'manual' ? 'Added by hand.' : 'No source range available.'}</p>}
  </section>
}
