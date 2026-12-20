import GraphList from './GraphList'
import { useMemo } from 'react'
import { summarize } from '../lib/summary.mjs'
import { resolveBoard, boardName } from '../lib/board.mjs'

export default function Overview({ progress, graph, boards, select, openBoard, loading }) {
  const data = useMemo(() => summarize(graph), [graph])
  const { profile, hubs, cycles, recent, notes } = data
  function file(id, detail, impact = false) {
    return <button className="summary-link" key={id} onClick={() => select(id, impact)}>
      <span>{id}</span><small>{detail} ↗︎</small>
    </button>
  }
  function list(title, ids, hint, render) {
    return <section>
      <h3>{title} <small>{ids.length}</small></h3>
      <p>{hint}</p>
      {!ids.length ? <small>None found</small> : <>
        {ids.slice(0, 5).map(render)}
        {ids.length > 5 && <details><summary>Show {ids.length - 5} more</summary><GraphList items={ids.slice(5)}>{render}</GraphList></details>}
      </>}
    </section>
  }
  return <div className="summary-scroll"><div className="summary-grid">
    <header>
      <div><h2>Project overview</h2>
        <p>{loading ? 'Scanning saved files…' : graph.nodes.length ?
          <>{graph.nodes.length} files · {data.folders} top-level folders · {notes.length} Markdown files · {cycles.length} cycle groups</>
          : 'Add code or Markdown to start mapping your project.'}</p>
      </div>
      <button className="ws-primary" onClick={() => openBoard()}>Project board ↗︎</button>
    </header>
    {progress}
    {list('Possible entry points', profile.starts, 'Based on package declarations, filenames and source dependencies.',
      item => <button className="summary-link start-link" key={item.id} onClick={() => select(item.id)}>
        <span>{item.id}</span><small>{item.reason} ↗</small>
      </button>)}
    {list('Most referenced', hubs, 'Ranked by distinct files that depend on them. Open to trace impact.',
      id => file(id, data.reverse.get(id).size + ' direct', true))}
    {list('Recently modified', recent, 'Local file timestamps, including changes from other tools.',
      id => file(id, new Date(graph.modified[id]).toLocaleDateString()))}
    {list('Drawing library', boards, 'Open a sketch to edit it, follow its source or change its attachment.',
      b => <button key={b.id} className="summary-link" onClick={() => openBoard(b.file, b.symbol, b)}>
        <span>{boardName(b)}</span><small>{resolveBoard(graph,b) ? b.items.length + ' items' : 'Relink'} ↗︎</small>
      </button>)}
    {list('Dependency cycles', cycles, 'Files in each group can reach each other. Choose one to inspect a loop.',
      group => <div className="cycle-set" key={group[0]}><GraphList items={group}>{id => file(id, 'Trace', true)}</GraphList></div>)}
    {list('Notes & docs', notes, 'Explore Markdown files, their references and backlinks.', id => file(id, 'Explore'))}
    <footer>Based on saved code, excluding explicit type-only links. Static links can miss dynamic imports and do not establish execution order.</footer>
  </div></div>
}
