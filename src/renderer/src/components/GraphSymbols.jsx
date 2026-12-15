import { useState } from 'react'

const labels = { function: 'Functions', class: 'Classes', value: 'Exported values' }

// A temporary view over the file graph. Its children never participate in
// force layout or persistence, so expanding a file leaves every pin intact.
export default function GraphSymbols({ file, symbols, revision, onJump, onClose }) {
  const [filter, setFilter] = useState('')
  const [error, setError] = useState('')
  const visible = symbols.filter(s => s.name.toLowerCase().includes(filter.trim().toLowerCase()))
  return (
    <section className="symbol-map" aria-label="File symbols">
      <div className="symbol-bar">
        <input type="search" aria-label="Filter symbols" placeholder="Filter symbols…" value={filter}
          onChange={e => setFilter(e.target.value)} autoFocus />
        <button onClick={onClose}>Back to graph</button>
      </div>
      {error && <div className="graph-notice" role="alert">{error}</div>}
      <div className="symbol-tree">
        <strong>{file}</strong>
        {!visible.length && <p>No matching symbols.</p>}
        {Object.entries(labels).map(([kind, label]) => {
          const group = visible.filter(s => s.kind === kind)
          if (!group.length) return null
          return <section key={kind}>
            <h4>{label} · {group.length}</h4>
            <div className="symbol-grid">
              {group.map(s => (
                <button key={s.id} className={'symbol-' + s.kind} title={`Open ${file} at line ${s.range.startLineNumber}`}
                  onClick={() => onJump(file, s.range, revision).catch(err => setError(err.message))}>
                  <code>{s.name}</code>
                  <small>{s.exported ? 'Exported' : 'Local'} · Line {s.range.startLineNumber} ↗</small>
                </button>
              ))}
            </div>
          </section>
        })}
      </div>
    </section>
  )
}
