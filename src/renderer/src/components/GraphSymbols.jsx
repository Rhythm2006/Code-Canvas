import { SketchButton } from './Drawing'
import { useMemo, useState } from 'react'
import { symbolConnections } from '../lib/symbol-connections.mjs'

const labels = { function: 'Functions', class: 'Classes', value: 'Exported values' }

function Connections({ workspace, openBoard, graph, file, symbol, jump, onNote, onOpen }) {
  const { imports, notes, unique } = useMemo(() => symbolConnections(graph, file, symbol), [graph, file, symbol])
  return <div className="symbol-detail">
    <small>{file}</small>
    <h3>{symbol.name}</h3>
    <button onClick={() => jump(file, symbol.range)}>Open declaration · Line {symbol.range.startLineNumber} ↗</button>
    {graph.symbols[file].filter(s => s.name === symbol.name && s.kind === symbol.kind).length === 1 &&
      <SketchButton graph={graph} file={file} workspace={workspace} symbol={symbol} openBoard={openBoard} />}
    <h4>Imports and re-exports · {imports.length}</h4>
    <p>These links show explicit imports in saved code. Runtime calls may differ.</p>
    {!imports.length && <p>{symbol.exported ? 'No matching imports found.' : 'This declaration is local to the file.'}</p>}
    {imports.map(({ file: source, target, range, binding }, i) =>
      <button className="symbol-use" key={i} onClick={() => jump(source, range)}>
        <span>{source} · Line {range.startLineNumber} ↗</span>
        <code>{binding.exported ? 're-export' : 'import'} {binding.name}
          {(binding.exported || binding.local) !== binding.name && ' as ' + (binding.exported || binding.local)} from {target}</code>
      </button>)}
    <h4>Linked notes · {notes.length}</h4>
    {notes.map(id => <button key={id} className="symbol-use" onClick={() => onOpen(id)}>{id} ↗</button>)}
    {unique ? <button onClick={() => onNote(file, symbol.name)}>+ Add symbol note</button>
      : <p>Multiple declarations share this name. Add a file note instead.</p>}
  </div>
}

export default function GraphSymbols({ workspace, openBoard, file, graph, onJump, onClose, onNote, onOpen, active, onActive }) {
  const [filter, setFilter] = useState('')
  const [error, setError] = useState('')
  const symbols = graph.symbols[file]
  const selected = symbols.find(s => s.id === active)
  const visible = symbols.filter(s => s.name.toLowerCase().includes(filter.trim().toLowerCase()))
  const jump = (id, range) => onJump(id, range, graph.revisions[id]).catch(err => setError(err.message))
  return (
    <section className="symbol-map" aria-label="File symbols">
      <div className="symbol-bar">
        {selected ? <button onClick={() => onActive(null)}>← All symbols</button> :
          <input type="search" aria-label="Filter symbols" placeholder="Filter symbols…" value={filter}
            onChange={e => setFilter(e.target.value)} autoFocus />}
        <button onClick={onClose}>Back to graph</button>
      </div>
      {error && <div className="graph-notice" role="alert">{error}</div>}
      {selected ? <Connections workspace={workspace} openBoard={openBoard} graph={graph} file={file} symbol={selected} jump={jump} onNote={onNote} onOpen={onOpen} /> :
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
                <div key={s.id} className={'symbol-item symbol-' + s.kind}>
                  <button title={`Open ${file} at line ${s.range.startLineNumber}`} onClick={() => jump(file, s.range)}>
                    <code>{s.name}</code>
                    <small>{s.exported ? 'Exported' : 'Local'} · Line {s.range.startLineNumber} ↗</small>
                  </button>
                  <button aria-label={'Connections for ' + s.name} onClick={() => onActive(s.id)}>Connections & notes →</button>
                </div>
              ))}
            </div>
          </section>
        })}
      </div>}
    </section>
  )
}
