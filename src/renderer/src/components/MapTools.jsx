import GraphList from './GraphList'
import { useState } from 'react'
import WorkspaceDialog from './WorkspaceDialog'
import { toggleFolder } from '../lib/architecture.mjs'

function GroupEditor({ graph, groups, initial, save, busy }) {
  const [name, setName] = useState(initial?.name || '')
  const [files, setFiles] = useState(new Set(initial?.files))
  const [query, setQuery] = useState('')
  const assigned = new Map()
  for (const g of groups) if (g !== initial) for (const file of g.files) assigned.set(file, g.name)
  const paths = new Set(graph.nodes.map(n => n.id))
  const visible = [...new Set([...files, ...paths])].filter(id => id.toLowerCase().includes(query.toLowerCase()))
  function change(ids, checked) {
    const next = new Set(files)
    for (const id of ids) if (!assigned.has(id)) checked ? next.add(id) : next.delete(id)
    setFiles(next)
  }
  const duplicate = groups.some(g => g !== initial && g.name.toLowerCase() === name.trim().toLowerCase())
  return <form onSubmit={e => {
    e.preventDefault()
    const group = { id: initial?.id || ':' + crypto.randomUUID() + '/', name: name.trim(), files: [...files] }
    save(initial ? groups.map(g => g === initial ? group : g) : [...groups, group])
  }}>
    <input aria-label="Group name" placeholder="Group name" autoFocus maxLength={60} value={name} onChange={e => setName(e.target.value)} />
    {duplicate && <p role="alert">That group name is in use.</p>}
    <input aria-label="Filter files" placeholder="Filter by path…" value={query} onChange={e => setQuery(e.target.value)} />
    <div className="workspace-row"><small>{files.size} selected</small>
      <button type="button" onClick={() => change(visible, true)}>Select all matches</button>
      <button type="button" onClick={() => change(visible, false)}>Clear all matches</button>
    </div>
    <div className="member-list"><GraphList key={query} items={visible}>{id => <label key={id}>
      <input type="checkbox" checked={files.has(id)} disabled={assigned.has(id)}
        onChange={e => change([id], e.target.checked)} />
      <span>{id}</span><small>{assigned.get(id) || (!paths.has(id) && 'Missing')}</small>
    </label>}</GraphList></div>
    <button className="ws-primary" disabled={busy || !files.size || !name.trim() || duplicate}>Save group</button>
  </form>
}

export default function MapTools({ graph, workspace, persist, state, patch, camera, defaults, nodes, openBoard }) {
  const [panel, setPanel] = useState(null)
  const [name, setName] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const { groups, layouts } = workspace
  const ready = nodes.length > 0
  function show(mode, item) {
    setPanel(mode && { mode, item })
    setError('')
    setName('')
  }
  async function save(changes, done) {
    setBusy(true)
    try {
      await persist(changes)
      done?.()
      show(null)
    } catch (err) { setError(err.message) }
    finally { setBusy(false) }
  }
  function reset(extra) {
    camera.current = null
    patch({ positions: new Map(), selection: null, pair: null, ...extra })
  }
  function saveLayout(existing) {
    const snapshot = {
      name: existing?.name || name.trim(), custom: state.custom !== false,
      expanded: [...state.expanded], options: state.options || defaults,
      positions: [...state.positions], camera: camera.current,
    }
    save({ layouts: existing ? layouts.map(l => l === existing ? snapshot : l) : [...layouts, snapshot] })
  }
  function restore(l) {
    const known = new Set(groups.map(g => g.id))
    patch({ expanded: new Set(l.expanded.filter(id => !id.startsWith(':') || known.has(id))),
      custom: l.custom, options: l.options, positions: new Map(l.positions), pair: null, selection: null })
    camera.current = l.camera
    show(null)
  }
  const { mode, item } = panel || {}
  const group = mode === 'deleteGroup'
  const title = mode === 'group' ? (item ? 'Edit group' : 'New group') :
    mode === 'groups' ? 'Custom groups' : mode === 'layouts' ? 'Saved layouts' :
    mode === 'update' ? 'Update layout?' : group ? 'Remove group?' : 'Delete layout?'
  const duplicate = layouts.some(l => l.name.toLowerCase() === name.trim().toLowerCase())
  return <div className="workspace-row arch-tools">
    <button onClick={() => show('groups')}>Groups</button>
    <button onClick={() => show('layouts')}>Layouts</button>
    <button onClick={openBoard}>Project board</button>
    {panel && <WorkspaceDialog title={title} close={() => !busy && show(null)}>
      <div className="workspace-row"><h3>{title}</h3><button disabled={busy} onClick={() => show(null)}>Cancel</button></div>
      {error && <p role="alert">{error}</p>}
      {mode === 'groups' ? <>
        <p>Combine files from different folders without moving them. Each file belongs to at most one custom group.</p>
        {groups.map(g => <div className="workspace-row ws-list" key={g.id}>
          <strong>{g.name} · {g.files.length}</strong>
          <button onClick={() => show('group', g)}>Edit</button>
          <button onClick={() => show('deleteGroup', g)}>Remove</button>
        </div>)}
        <div className="workspace-row"><button className="ws-primary" onClick={() => show('group')}>New group</button>
          {!!groups.length && <button onClick={() => { reset({ custom: state.custom === false }); show(null) }}>
            {state.custom === false ? 'Show custom groups' : 'Use folders only'}</button>}</div>
      </> : mode === 'group' ?
        <GroupEditor graph={graph} groups={groups} initial={item} busy={busy}
          save={groups => save({ groups }, () => reset({ custom: true }))} />
      : mode === 'layouts' ? <>
        <p>Save expanded folders, pinned positions, group visibility, display settings and the camera. Group membership stays shared across layouts.</p>
        {layouts.map(l => <div className="workspace-row ws-list" key={l.name}>
          <button onClick={() => restore(l)}>{l.name}</button>
          <button disabled={!ready} onClick={() => show('update', l)}>Update</button>
          <button onClick={() => show('deleteLayout', l)}>Delete</button>
        </div>)}
        <form onSubmit={e => { e.preventDefault(); saveLayout() }}>
          <input autoFocus aria-label="Layout name" placeholder="Layout name" maxLength={60} value={name} onChange={e => setName(e.target.value)} />
          {duplicate && <small>Use Update to replace this layout.</small>}
          <button className="ws-primary" disabled={!ready || busy || !name.trim() || duplicate}>Save layout</button>
        </form>
      </> : <>
        <p>{mode === 'update' ? 'Replace the saved view' : 'Remove'} “{item.name}”? Project files will stay in place.</p>
        <button disabled={busy} onClick={() => mode === 'update' ? saveLayout(item) : group ?
          save({ groups: groups.filter(g => g !== item), layouts: layouts.map(l => ({ ...l,
            expanded: l.expanded.filter(id => id !== item.id), positions: l.positions.filter(([id]) => id !== item.id) })) },
          () => reset({ expanded: state.expanded.has(item.id) ? toggleFolder(state.expanded, item.id) : state.expanded })) :
          save({ layouts: layouts.filter(l => l !== item) })}>{mode === 'update' ? 'Replace layout' : 'Confirm removal'}</button>
      </>}
    </WorkspaceDialog>}
  </div>
}
