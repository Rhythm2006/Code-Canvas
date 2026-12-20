import { useEffect, useMemo, useRef, useState } from 'react'
import { labels, planGraph, planIndex, priorities, relatedFiles, removeTask, stages, statusColors, validateTasks } from '../../../shared/tasks.mjs'
import { useMapLayout } from './useMapLayout'
import WorkspaceDialog from './WorkspaceDialog'
import GraphMap from './GraphMap'
import './Planning.css'

const empty = []
const note = path => /\.(md|mdx|markdown)$/i.test(path)
const short = path => path.split('/').pop()
const message = err => err.message.replace(/^Error invoking remote method '[^']+': Error: /, '')

export function usePlanning(workspace, graph, persist, ready) {
  const tasks = workspace.tasks || empty
  const index = useMemo(() => planIndex(tasks), [tasks])
  const available = useMemo(() => new Set(graph.nodes.map(n => n.id)), [graph.nodes])
  const [edit, setEdit] = useState(null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const busy = saving || !ready
  function open(task) {
    setError('')
    setEdit(task)
  }
  function create(file, status = 'todo') {
    open({ id: crypto.randomUUID(), title: '', description: '', priority: 'Normal', status,
      files: file ? [file] : [], requires: [] })
  }
  async function save(task, deleting = false) {
    if (busy) return
    setSaving(true)
    setError('')
    try {
      const next = deleting ? removeTask(tasks, task.id) : index.byId.has(task.id)
        ? tasks.map(t => t.id === task.id ? task : t) : [...tasks, task]
      validateTasks(next, () => true) // Main process also validates project-relative paths.
      await persist({ tasks: next })
      setEdit(null)
    } catch (err) { setError(message(err)) }
    finally { setSaving(false) }
  }
  function move(id, status) {
    const task = index.byId.get(id)
    if (task && task.status !== status) save({ ...task, status })
  }
  return { tasks, ...index, links: graph.links, available, busy, saving, edit, open, create, save, move, error, setError }
}

function Badge({ state }) {
  return <span className="task-badge" style={{ color: statusColors[state] }}>{labels[state]}</span>
}

export function FileTasks({ plan, file }) {
  const list = plan.files.get(file) || empty
  return <section className="file-tasks">
    <div className="workspace-row"><h4>Tasks · {list.length}</h4>
      <button disabled={plan.busy} onClick={() => plan.create(file)}>+ Add task</button></div>
    {list.map(t => <button className="task-link" disabled={plan.busy} key={t.id} onClick={() => plan.open(t)}>
      <Badge state={plan.states.get(t.id)} /><span>{t.title}</span></button>)}
  </section>
}

export function TaskProgress({ plan, show }) {
  const done = plan.tasks.filter(t => t.status === 'done').length
  const blocked = [...plan.states.values()].filter(s => s === 'blocked').length
  return <div className="task-progress">
    <strong>{done} of {plan.tasks.length} done</strong>
    <progress aria-label="Task completion" value={done} max={plan.tasks.length || 1} />
    <span>{blocked} blocked</span>
    {show && <button onClick={show}>View tasks →</button>}
  </div>
}

function StatusPicker({ task, change, disabled }) {
  return <select aria-label={'Status for ' + (task.title || 'new task')} value={task.status}
    disabled={disabled} onChange={e => change(e.target.value)}>
    {Object.entries(stages).map(([key,label]) => <option value={key} key={key}>{label}</option>)}
  </select>
}

function TaskForm({ plan, reveal }) {
  const { edit, byId, available, dependents, saving, error } = plan
  const [draft, setDraft] = useState(edit)
  const [filter, setFilter] = useState('')
  const [confirm, setConfirm] = useState('')
  const [next, setNext] = useState(null)
  const existing = byId.has(edit.id)
  const dirty = draft !== edit
  const downstream = dependents.get(edit.id) || empty
  const patch = changes => { setDraft({ ...draft, ...changes }); plan.setError(''); setConfirm('') }
  const remove = (field, id) => patch({ [field]: draft[field].filter(item => item !== id) })
  function leave(action) {
    if (saving) return
    if (!dirty) return action()
    setNext(() => action)
    setConfirm('discard')
  }
  function close() { plan.open(null) }
  useEffect(() => {
    if (!dirty && !saving) return
    function warn(e) { e.returnValue = false; leave(close) }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [dirty, saving])
  const suggestions = useMemo(() => relatedFiles(draft.files, plan.links, available), [draft.files,plan.links,available])
  const term = filter.trim().toLowerCase()
  const candidates = [...available].filter(id => !draft.files.includes(id) && id.toLowerCase().includes(term))
  const exact = candidates.findIndex(id => id.toLowerCase() === term)
  if (exact > 0) candidates.unshift(...candidates.splice(exact, 1))
  const waiting = draft.requires.filter(id => byId.get(id)?.status !== 'done')
  function related(task, removable) {
    return <div className="workspace-row task-relation" key={task.id}>
      <button type="button" onClick={() => leave(() => plan.open(task))}>
        <Badge state={plan.states.get(task.id)} /> {task.title}</button>
      {removable && <button type="button" aria-label={'Remove prerequisite ' + task.title}
        onClick={() => remove('requires',task.id)}>×</button>}
    </div>
  }
  const title = existing ? 'Edit task' : 'New task'
  return <WorkspaceDialog title={title} close={() => confirm ? setConfirm('') : leave(close)}>
    <form className="task-form" onKeyDown={e => {
      if (e.key === 'Enter' && e.target.getAttribute('aria-label') === 'Filter project files') e.preventDefault()
    }} onSubmit={e => {
      e.preventDefault()
      if (draft.title.trim() && !confirm) plan.save({ ...draft, title: draft.title.trim(), description: draft.description.trim() })
    }}>
      <div className="workspace-row"><h3>{title}</h3>
        <button type="button" disabled={saving} onClick={() => leave(close)}>Cancel</button></div>
      <fieldset disabled={saving || !!confirm}>
        <input required autoFocus aria-label="Task title" placeholder="What needs to change?" maxLength={160}
          value={draft.title} onChange={e => patch({ title: e.target.value })} />
        <textarea aria-label="Task description" rows={3} placeholder="Details or acceptance criteria…" maxLength={4096}
          value={draft.description} onChange={e => patch({ description: e.target.value })} />
        <div className="workspace-row">
          <StatusPicker task={draft} change={status => patch({ status })} />
          <label>Priority <select aria-label="Priority" value={draft.priority} onChange={e => patch({ priority:e.target.value })}>
            {priorities.map(p => <option key={p}>{p}</option>)}
          </select></label>
        </div>
        <strong>Files and notes</strong>
        {draft.files.map(id => <div className="workspace-row task-relation" key={id}>
          <button type="button" disabled={!available.has(id)} onClick={() => leave(() => { close(); reveal(id) })}>
            {available.has(id) ? '↗ ' : 'Unavailable · '}{id}</button>
          <button type="button" aria-label={'Unlink ' + id} onClick={() => remove('files',id)}>×</button>
        </div>)}
        {candidates.length > 100 && <small>Showing 100 of {candidates.length} matches. Filter by path for more.</small>}
        <div className="task-pick">
          <input aria-label="Filter project files" placeholder="Filter by path…" value={filter}
            onChange={e => setFilter(e.target.value)} />
          <select aria-label="Link file or note" value="" disabled={!candidates.length} onChange={e => {
            patch({ files: [...draft.files,e.target.value] })
            setFilter('')
          }}>
            <option value="">{candidates.length ? '+ Link file or note' : 'No matches'}</option>
            {[true,false].map(md => <optgroup key={String(md)} label={md ? 'Markdown notes' : 'Project files'}>
              {candidates.slice(0, 100).filter(id => note(id) === md).map(id => <option key={id}>{id}</option>)}
            </optgroup>)}
          </select>
        </div>
        {!!suggestions.length && <details className="task-suggestions">
          <summary>Related in Graph · {suggestions.length}</summary>
          {suggestions.map(({ file, reason }) => <button type="button" key={file} title={reason}
            onClick={() => patch({ files: [...draft.files,file] })}>+ {file}</button>)}
        </details>}
        <strong>Prerequisites {waiting.length ? '· Waiting on ' + waiting.length : ''}</strong>
        {draft.requires.map(id => related(byId.get(id),true))}
        <select aria-label="Add prerequisite" value="" onChange={e => patch({ requires: [...draft.requires,e.target.value] })}>
          <option value="">+ Add prerequisite</option>
          {plan.tasks.filter(t => t.id !== draft.id && !draft.requires.includes(t.id)).map(t =>
            <option key={t.id} value={t.id}>{t.title} · {labels[plan.states.get(t.id)]}</option>)}
        </select>
        {!!downstream.length && <><strong>Required by</strong>{downstream.map(t => related(t,false))}</>}
      </fieldset>
      <div className="task-actions">
        {error && <div role="alert">{error}</div>}
        {confirm ? <>
          <p>{confirm === 'delete' ? 'Delete this task and remove it from ' + downstream.length + ' prerequisite lists? Linked files stay in place.' : 'Discard unsaved task changes?'}</p>
          <div className="workspace-row">
            <button type="button" autoFocus onClick={() => setConfirm('')}>Keep editing</button>
            <button type="button" disabled={saving} onClick={() => confirm === 'delete' ? plan.save(edit,true) : next()}>
              {confirm === 'delete' ? 'Confirm deletion' : 'Discard changes'}</button>
          </div>
        </> : <div className="workspace-row">
          {existing ? <button type="button" disabled={saving} onClick={() => setConfirm('delete')}>Delete task</button> : <span />}
          <button className="ws-primary" disabled={!draft.title.trim() || plan.busy}>{saving ? 'Saving…' : 'Save task'}</button>
        </div>}
      </div>
    </form>
  </WorkspaceDialog>
}

export function TaskDialog({ plan, reveal }) {
  return plan.edit && <TaskForm key={plan.edit.id} plan={plan} reveal={reveal} />
}

function Card({ task, plan, reveal, drag }) {
  const waiting = task.requires.map(id => plan.byId.get(id)).filter(t => t.status !== 'done')
  return <article className="plan-card" draggable={!plan.busy} onDragStart={e => {
    drag.current = task.id
    e.dataTransfer.setData('application/x-code-canvas-task', task.id)
    e.dataTransfer.effectAllowed = 'move'
  }} onDragEnd={() => { drag.current = null }}>
    <button className="plan-title" disabled={plan.busy} onClick={() => plan.open(task)}>{task.title}</button>
    {task.description && <p>{task.description}</p>}
    {waiting.map(t => <button className="plan-wait" disabled={plan.busy} key={t.id} onClick={() => plan.open(t)}>Blocked by {t.title}</button>)}
    {!!task.files.length && <div className="plan-files">
      {task.files.map(id => <button title={id} key={id} disabled={!plan.available.has(id)} onClick={() => reveal(id)}>
        {plan.available.has(id) ? note(id) ? 'Note · ' : '' : 'Missing · '}{short(id)}</button>)}
    </div>}
    <div className="workspace-row">
      <small data-priority={task.priority}>{task.priority}</small>
      <StatusPicker task={task} disabled={plan.busy} change={status => plan.move(task.id,status)} />
    </div>
    {task.status === 'done' && <span className="plan-complete" />}
  </article>
}

function TaskMap({ plan, reveal }) {
  const camera = useRef(null)
  const [positions, pin] = useState(new Map())
  const [options, setOptions] = useState({ colors: false, arrows: true })
  const data = useMemo(() => planGraph(plan.tasks, plan.available), [plan.tasks, plan.available])
  const layout = useMapLayout(data)
  const nodes = useMemo(() => layout?.nodes?.map(n => {
    const task = data.groups.get(n.id)
    const title = task?.title || short(n.id)
    return { ...n, ...positions.get(n.id), r: task ? 12 : 6,
      label: title.length > 25 ? title.slice(0,24) + '…' : title,
      caption: task ? task.title + ' · ' + labels[plan.states.get(task.id)] : n.id,
      tint: task && statusColors[plan.states.get(task.id)] }
  }), [layout, data, plan.states, positions])
  function choose(id) {
    if (!id || plan.busy) return
    const task = data.groups.get(id)
    if (task) plan.open(task)
    else if (plan.available.has(id)) reveal(id)
  }
  return <div className="plan-map">
    <div className="graph-stage">
    {nodes ? <GraphMap captions={new Map(nodes.map(n => [n.id,n.caption]))} nodes={nodes} links={data.links} frames={positions.size ? [] : layout.frames}
      camera={camera} pins={new Set(positions.keys())} options={options} onOptions={setOptions} route={new Map()}
      onSelect={choose} onInspect={link => choose(link.source)}
      onMove={(id,point) => pin(new Map(positions).set(id,point))}
      onReset={() => { camera.current = null; pin(new Map()) }} /> :
      <div className="graph-empty">{layout?.error || (plan.tasks.length ? 'Arranging tasks…' : 'Create a task to start your map.')}</div>}
    </div>
    <div className="plan-legend">
      {Object.keys(labels).map(state => <Badge key={state} state={state} />)}
      <small>Arrow to prerequisite · Dashed line to file or note</small>
    </div>
  </div>
}

export default function Planning({ plan, reveal }) {
  const [filter, setFilter] = useState('')
  const [query, setQuery] = useState('')
  const [map, setMap] = useState(false)
  const [over, setOver] = useState(null)
  const drag = useRef(null)
  const visible = plan.tasks.filter(t => {
    const state = plan.states.get(t.id)
    if (filter === 'ready' && state !== 'todo') return false
    if (filter === 'blocked' && state !== 'blocked') return false
    if (filter === 'high' && t.priority !== 'High') return false
    return [t.title,t.description,...t.files].some(s => s.toLowerCase().includes(query.trim().toLowerCase()))
  }).sort((a,b) => priorities.indexOf(a.priority)-priorities.indexOf(b.priority))
  return <section className="planning" aria-label="Project tasks">
    <header><h2>Tasks</h2><TaskProgress plan={plan} />
      <button aria-pressed={map} onClick={() => setMap(!map)}>{map ? 'Show board' : 'Task map'}</button>
      <button className="ws-primary" disabled={plan.busy} onClick={() => plan.create()}>+ New task</button>
    </header>
    {plan.error && !plan.edit && <div role="alert" className="graph-notice">{plan.error}</div>}
    {map ? <TaskMap plan={plan} reveal={reveal} /> : <>
      <div className="plan-filters">
        <input type="search" placeholder="Search tasks or paths…" aria-label="Search tasks" value={query} onChange={e => setQuery(e.target.value)} />
        {Object.entries({ '':'All', ready:'Ready', blocked:'Blocked', high:'High priority' }).map(([key,name]) =>
          <button key={key} aria-pressed={filter === key} onClick={() => setFilter(key)}>{name}</button>)}
      </div>
      <div className="plan-grid" onDragEnd={() => setOver(null)}>
        {Object.entries(stages).map(([status,title]) => {
          const cards = visible.filter(t => t.status === status)
          return <section className="plan-lane" aria-label={title} key={status} data-over={over === status}
            onDragOver={e => { if (drag.current) { e.preventDefault(); setOver(status) } }}
            onDrop={e => {
              if (!drag.current) return
              e.preventDefault()
              setOver(null)
              plan.move(drag.current,status)
              drag.current = null
            }}>
            <header><Badge state={status} /><small>{cards.length}</small>
              <button disabled={plan.busy} aria-label={'Add task to ' + title} onClick={() => plan.create(null,status)}>+</button>
            </header>
            {cards.map(task => <Card key={task.id} task={task} plan={plan} reveal={reveal} drag={drag} />)}
            {!cards.length && <p>{filter || query ? 'No matching tasks' : status === 'todo' ? 'Use + to plan a change.' : 'Drop a task here'}</p>}
          </section>
        })}
      </div>
    </>}
  </section>
}
