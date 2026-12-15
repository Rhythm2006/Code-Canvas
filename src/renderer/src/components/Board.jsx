import { useEffect, useRef, useState } from 'react'
import { boardName, connect, extent, historyStep, placeCard, starterCards, resolveBoard, sameAnchor } from '../lib/board.mjs'
import { zoomAt } from '../lib/graph-geometry.mjs'
import WorkspaceDialog from './WorkspaceDialog'
import { Drawing } from './Drawing'

const tools = { select: 'Select', pan: 'Pan', pen: 'Pen', rect: 'Rectangle', ellipse: 'Ellipse', arrow: 'Arrow', sticky: 'Sticky', text: 'Text' }
const colors = ['#c0acfc','#8de2ca','#f6ce83','#ffa299','#dee4ee']
const identity = { x: 0, y: 0, k: 1 }
const itemId = el => el?.closest('[data-item]')?.dataset.item
const replace = (items, item) => items.map(s => s.id === item.id ? item : s)

function Attachment({ graph, boards, board, apply, cancel }) {
  const [file, setFile] = useState('')
  const [index, setIndex] = useState('')
  const symbols = graph.symbols?.[file] || []
  const choice = symbols[index]
  const target = { file: file || null, symbol: choice ? { name: choice.name, kind: choice.kind } : null }
  const duplicate = boards.some(b => b.id !== board.id && sameAnchor(b,target))
  return <div className="workspace-row board-extra">
    <select aria-label="Attach to file" value={file} onChange={e => { setFile(e.target.value); setIndex('') }}>
      <option value="">Project board</option>
      {graph.nodes.map(n => <option key={n.id}>{n.id}</option>)}
    </select>
    {!!symbols.length && <select aria-label="Attach to symbol" value={index} onChange={e => setIndex(e.target.value)}>
      <option value="">Whole file</option>
      {symbols.map((s,i) => <option key={s.id} value={i}>{s.kind} · {s.name}</option>)}
    </select>}
    <button disabled={duplicate || !resolveBoard(graph,target)} onClick={() => apply(target)}>Attach</button>
    <button onClick={cancel}>Cancel</button>
    {duplicate ? 'Already has a board' : !resolveBoard(graph,target) && 'Ambiguous declaration'}
  </div>
}

export default function Board({ initial, workspace, graph, persist, close, navigate, exploreGroup }) {
  const svg = useRef(null)
  const drag = useRef(null)
  const [view,setView] = useState(identity)
  const [tool,setTool] = useState('select')
  const [color,setColor] = useState(colors[0])
  const [selected,select] = useState(null)
  const [history,setHistory] = useState({ past: [], present: initial, future: [] })
  const [saved,setSaved] = useState(initial)
  const [pending,setPending] = useState(null)
  const [text,setText] = useState(null)
  const [attach,setAttach] = useState(false)
  const [error,setError] = useState('')
  const [busy,setBusy] = useState(false)
  const [confirm,setConfirm] = useState(false)
  const board = history.present
  const items = pending || board.items
  const chosen = items.find(s => s.id === selected)
  const dirty = saved !== board
  const source = resolveBoard(graph, board)
  const { groups, boards } = workspace

  function commit(next) {
    setHistory(h => historyStep(h, 'edit', next))
    setConfirm(false)
  }
  function update(items) {
    commit({ ...board, items: connect(items) })
  }
  function step(action) {
    select(null)
    setHistory(h => historyStep(h, action))
    setConfirm(false)
  }
  function remove() {
    if (!selected) return
    update(items.filter(s => ![s.id,s.from,s.to].includes(selected)))
    select(null)
  }
  function fit(content = items) {
    const b = extent(content)
    const { width, height } = svg.current.getBoundingClientRect()
    const k = Math.min(1, width/b.w, height/b.h)
    setView(content.length ? { k, x: (width-b.w*k)/2-b.x*k, y: (height-b.h*k)/2-b.y*k } : identity)
  }
  useEffect(() => {
    fit()
    function wheel(e) {
      e.preventDefault()
      if (drag.current) return
      const box = svg.current.getBoundingClientRect()
      setView(v => zoomAt(v, Math.exp(-e.deltaY*0.002), e.clientX-box.left, e.clientY-box.top))
    }
    const el = svg.current
    el.addEventListener('wheel',wheel,{ passive: false })
    return () => el.removeEventListener('wheel',wheel)
  }, [])
  useEffect(() => {
    function warn(e) {
      e.returnValue = false
      setConfirm(true)
    }
    if (dirty || text || busy) window.addEventListener('beforeunload',warn)
    return () => window.removeEventListener('beforeunload',warn)
  }, [dirty,text,busy])

  async function save(after) {
    if (busy || text || drag.current) return
    setBusy(true)
    setError('')
    try {
      if (dirty) {
        const next = boards.filter(b => b.id !== board.id)
        if (board.items.length) next.push(board)
        await persist({ boards: next })
        setSaved(board)
      }
      setConfirm(false)
      await after?.()
    } catch (err) { setError(err.message) }
    finally { setBusy(false) }
  }
  function leave() {
    if (busy) return
    if (text && !confirm) {
      if (text.text !== (items.find(item => item.id === text.id)?.text || '')) setConfirm(true)
      else setText(null)
      return
    }
    if (confirm) { setConfirm(false); return }
    if (attach) { setAttach(false); return }
    if (dirty) setConfirm(true)
    else close()
  }
  function keyboard(e) {
    if (busy || text || drag.current || e.target.tagName === 'SELECT') return
    if (e.metaKey || e.ctrlKey) {
      const key = e.key.toLowerCase()
      if (key === 's') { e.preventDefault(); save() }
      if (key === 'z' || key === 'y') { e.preventDefault(); step(key === 'y' || e.shiftKey ? 'redo' : 'undo') }
    } else if (chosen && ['Delete','Backspace'].includes(e.key)) remove()
  }
  function position(e) {
    const r = svg.current.getBoundingClientRect()
    return { x: (e.clientX-r.left-view.x)/view.k, y: (e.clientY-r.top-view.y)/view.k }
  }
  function insert(value) {
    if (!value) return
    const group = groups.find(g => g.id === value)
    const r = svg.current.getBoundingClientRect()
    const position = placeCard(items,(r.width/2-view.x)/view.k-123,(r.height/2-view.y)/view.k-47)
    const item = { id: crypto.randomUUID(), color, ...position,
      ...(group ? { type: 'group', group: value, name: group.name } : { type: 'card', file: value }) }
    const next = [...items,item]
    update(next)
    if (position.x*view.k+view.x < 0 || position.y*view.k+view.y < 0 ||
        (position.x+246)*view.k+view.x > r.width || (position.y+94)*view.k+view.y > r.height) fit(next)
    select(item.id)
    setTool('select')
  }
  function start(e) {
    if (busy || text || confirm || drag.current || e.button === 2) return
    const p = position(e)
    const hit = items.find(s => s.id === itemId(e.target))
    const mode = e.button === 1 || tool === 'pan' || (tool === 'select' && !hit) ? 'pan' : tool
    const item = { ...p, id: crypto.randomUUID(), color, type: mode }
    select(mode === 'select' ? hit.id : null)
    if (mode === 'sticky' || mode === 'text') {
      setText({ ...item, text: '' })
      return
    }
    if (mode === 'arrow' && hit && hit.type !== 'arrow') item.from = hit.id
    if (mode === 'pen') item.points = [{ x: 0, y: 0 }]
    svg.current.setPointerCapture(e.pointerId)
    drag.current = { mode, view, x: e.clientX, y: e.clientY, item: mode === 'select' ? hit : item, pointer: e.pointerId }
  }
  function move(e) {
    const d = drag.current
    if (!d || e.pointerId !== d.pointer) return
    const dx = e.clientX-d.x, dy = e.clientY-d.y
    if (d.mode === 'pan') {
      setView({ ...d.view, x: d.view.x+dx, y: d.view.y+dy })
      return
    }
    if (!d.next && Math.hypot(dx,dy) < 3) return
    const w = dx/d.view.k, h = dy/d.view.k
    const s = d.item
    if (d.mode === 'select') {
      if (s.from || s.to) return
      d.next = connect(replace(board.items, { ...s, x: s.x+w, y: s.y+h }))
    } else {
      if (d.mode === 'pen') s.points.push({ x: w, y: h })
      d.next = [...board.items, d.mode === 'pen' ? { ...s } : { ...s, w, h }]
    }
    setPending(d.next)
  }
  function finish(e) {
    const d = drag.current
    if (!d || d.pointer !== e.pointerId) return
    drag.current = null
    setPending(null)
    if (!d.next || e.type === 'pointercancel') return
    const item = d.next.at(-1)
    if (d.mode === 'arrow') {
      const id = itemId(document.elementsFromPoint(e.clientX,e.clientY).find(el => {
        const id = itemId(el)
        return id && id !== item.id && id !== item.from && board.items.some(s => s.id === id && s.type !== 'arrow')
      }))
      if (id) item.to = id
    }
    update(d.next)
    if (d.mode !== 'pen') { setTool('select'); select(d.item.id) }
  }
  function activate(item) {
    if (busy || text) return
    if (item?.text) setText(item)
    if (item?.type === 'card' && resolveBoard(graph,item)) save(() => navigate({ file: item.file }))
    if (item?.type === 'group' && groups.some(g => g.id === item.group)) save(() => exploreGroup(item.group))
  }
  async function snapshot() {
    select(null)
    setBusy(true)
    try {
      const { x,y,width,height } = svg.current.getBoundingClientRect()
      await window.api.exportSnapshot({ x: Math.round(x), y: Math.round(y), width: Math.round(width), height: Math.round(height) })
    } catch (err) { setError(err.message) }
    finally { setBusy(false) }
  }
  return <WorkspaceDialog wide title="Drawing board" close={leave}>
    <div className="board-inner" onKeyDown={keyboard}>
      <div className="workspace-row board-title">
        <strong title={boardName(board)}>{boardName(board)}{dirty && ' •'}</strong>
        {source?.file && <button disabled={busy || !!text} onClick={() => save(() => navigate(source))}>Open source ↗</button>}
        {!source && <small>Missing attachment</small>}
        <button disabled={busy || !!text} onClick={() => setAttach(!attach)}>Relink</button>
        <button disabled={busy || !!text} onClick={snapshot}>Export PNG</button>
        <button className="ws-primary" data-save-board disabled={busy || !!text || !dirty} onClick={() => save()}>{dirty ? 'Save board' : 'Saved'}</button>
        <button disabled={busy} onClick={leave}>Close</button>
      </div>
      {error && <div role="alert">{error}</div>}
      {confirm && <div className="workspace-row board-extra">Unsaved changes
        <button onClick={() => setConfirm(false)}>Keep editing</button>
        <button disabled={busy} onClick={close}>Discard</button>
        <button disabled={busy || !!text} onClick={() => save(close)}>Save & close</button>
      </div>}
      {attach && <Attachment graph={graph} board={board} boards={boards} cancel={() => setAttach(false)}
        apply={target => { commit({ ...board, ...target, detached: false }); setAttach(false) }} />}
      <fieldset className="workspace-row board-tools" disabled={busy || !!text}>
        {Object.entries(tools).map(([key,label]) => <button key={key} aria-pressed={tool === key}
          onClick={() => { setTool(key); select(null) }}>{label}</button>)}
        <select aria-label="Add card" value="" onChange={e => insert(e.target.value)}>
          <option value="">+ Code or note</option>
          {!!groups.length && <optgroup label="Groups">{groups.map(g =>
            <option key={g.id} value={g.id} disabled={items.some(s => s.group === g.id)}>{g.name}</option>)}</optgroup>}
          <optgroup label="Files">{graph.nodes.map(n => <option key={n.id}
            disabled={items.some(s => s.file === n.id && !s.detached)}>{n.id}</option>)}</optgroup>
        </select>
        {colors.map(c => <button key={c} aria-label={'Color '+c} className="board-swatch"
          style={{ background: c }} aria-pressed={(chosen?.color || color) === c}
          onClick={() => { setColor(c); if (chosen) update(replace(items,{ ...chosen,color:c })) }} />)}
        <button disabled={!history.past.length} onClick={() => step('undo')}>Undo</button>
        <button disabled={!history.future.length} onClick={() => step('redo')}>Redo</button>
        <button disabled={!chosen} onClick={remove}>Delete</button>
        {chosen?.text && <button onClick={() => activate(chosen)}>Edit text</button>}
        {chosen?.file && resolveBoard(graph,chosen) && <button onClick={() => activate(chosen)}>Open file ↗</button>}
        {chosen?.group && groups.some(g => g.id === chosen.group) && <button onClick={() => activate(chosen)}>Explore group ↗</button>}
      </fieldset>
      <div className="board-stage">
        <svg className="board-paper" ref={svg} aria-label="Drawing surface" style={{ cursor: tool === 'select' ? 'default' : tool === 'pan' ? 'grab' : 'crosshair',
          backgroundSize: Math.max(8,24*view.k)+'px '+Math.max(8,24*view.k)+'px', backgroundPosition: view.x+'px '+view.y+'px' }}
          onPointerDown={start} onPointerMove={move} onPointerUp={finish} onPointerCancel={finish}
          onDoubleClick={e => activate(items.find(s => s.id === itemId(e.target)))}>
          <g transform={`translate(${view.x} ${view.y}) scale(${view.k})`}>
            <Drawing items={items} graph={graph} groups={groups} selected={selected} />
          </g>
        </svg>
        {text && <form className="board-editor" onSubmit={e => {
          e.preventDefault()
          update(items.some(s => s.id === text.id) ? replace(items,text) : [...items,text])
          setText(null)
          setConfirm(false)
          select(text.id)
          setTool('select')
        }}>
          <textarea autoFocus maxLength={4096} aria-label="Board text" value={text.text} onChange={e => setText({ ...text, text:e.target.value })} />
          <div className="workspace-row">
            <button type="button" onClick={() => setText(null)}>Cancel</button>
            <button className="ws-primary" disabled={!text.text.trim()}>Apply text</button>
          </div>
        </form>}
      </div>
      <div className="workspace-row board-footer">
        <small>{!items.length ? 'Add a card or pick a drawing tool. Drag the background to pan and scroll to zoom.' :
          'Double-click cards to open · Dashed links follow code (green) and notes or manual links (purple) · Drag arrows between shapes'}</small>
        {!items.length && !!graph.nodes.length && source && <button className="ws-primary" disabled={busy || !!text} onClick={() => {
          const cards = starterCards(graph,board.file)
          update(cards)
          fit(cards)
          setTool('select')
        }}>Map related files</button>}
        <span>{Math.round(view.k*100)}%</span><button onClick={() => fit()}>Fit board</button>
      </div>
    </div>
  </WorkspaceDialog>
}
