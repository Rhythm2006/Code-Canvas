import { useEffect, useState } from 'react'

export const edgeLabel = link => (link.typeOnly ? 'type-only ' : '') + link.kind
export const edgeId = link => JSON.stringify([link.source, link.target, link.kind])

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
      <h4>{edgeLabel(link)} · {link.origin}</h4>
      <button title="Close connection" onClick={onClose}>×</button>
    </div>
    <button className="graph-path" onClick={() => onSelect(source)}>{source}</button>
    <button className="graph-path" onClick={() => onSelect(target)}>→ {target}</button>
    {error && <p role="alert">{error}</p>}
    {lines && occurrences.slice(0, count).map(range => (
      <button className="graph-occurrence" key={range.startLineNumber + ':' + range.startColumn}
        onClick={() => onJump(source, range, revision).catch(err => setError(err.message))}>
        <span>Line {range.startLineNumber}{range.typeOnly && ' · type only'}{range.dynamic && ' · dynamic'}
          {range.via === 'paths' && ' · path alias'}{range.via === 'baseUrl' && ' · baseUrl'}
          {range.via === 'workspace' && ' · workspace'} · Open source ↗</span>
        {range.sibling && <span>Explicit JS path · TypeScript may resolve to {range.sibling}</span>}
        <code>{excerpt(lines, range).slice(0, 300)}</code>
      </button>
    ))}
    {occurrences?.length > count && <button onClick={() => setCount(count + 10)}>More references</button>}
    {!occurrences?.length && <p>{kind === 'manual' ? 'Added by hand.' : 'No source range available.'}</p>}
  </section>
}
