import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import { allowedPath, maxFiles } from '../../../shared/context.mjs'
import { fileRole } from '../../../shared/file-role.mjs'
import { appendPlan, changePlan, findStarts, location, suggestedTasks } from '../lib/change-plan.mjs'
import { featureIndex } from '../lib/features.mjs'
import GraphMap from './GraphMap'
import { useMapLayout } from './useMapLayout'
import ContextPanel from './ContextPanel'
import './ChangePlanner.css'

const leaf = id => id.split('/').at(-1)
const violet = '#b49af7', amber = '#efbf80', green = '#77d6be'

// Adapt the worker's force layout and all animation frames to this shallow viewport.
function fitLayout(layout, width, height) {
  if (!layout?.nodes) return null
  const factor = (axis,size) => {
    const values = layout.nodes.map(n => n[axis])
    return Math.min(2.4, Math.max(0.1,size / (Math.max(...values)-Math.min(...values) || 1)))
  }
  const x = factor('x',width-200), y = factor('y',height-128)
  return {
    nodes:layout.nodes.map(n => ({...n,x:n.x*x,y:n.y*y})),
    frames:layout.frames.map(frame => frame.map((v,i) => v * (i%2 ? y : x))),
  }
}

function label(id,files) {
  const path = id.split('/')
  let name = leaf(id)
  for (let i = path.length-2; i >= 0 && files.some(f => f !== id && f.endsWith('/' + name)); i--) {
    name = path[i] + '/' + name
  }
  name = name.replace('/src/','/')
  return name.length > 24 ? name.slice(0,11) + '…' + name.slice(-11) : name
}

function ChangeMap({ plan, open, reveal }) {
  const camera = useRef(null)
  const [pins,pin] = useState(new Map())
  const [selected,select] = useState(null)
  const [options,setOptions] = useState({ colors:false, arrows:true })
  const stage = useRef(null)
  const [size,resize] = useState(null)
  useLayoutEffect(() => {
    const observer = new ResizeObserver(([entry]) => resize(entry.contentRect))
    observer.observe(stage.current)
    return () => observer.disconnect()
  },[])
  const raw = useMapLayout(plan)
  const layout = useMemo(() => size && fitLayout(raw,size.width,size.height),[raw,size])
  const focus = plan.node.file
  const nodes = useMemo(() => layout?.nodes?.map(n => ({
    ...n, ...pins.get(n.id), label:label(n.id,plan.files), r:n.id === focus ? 12 : 7,
    tint: n.id === focus ? violet : fileRole(n.id) === 'Tests' ? amber :
      plan.impact.distance.has(n.id) ? green : '#91b4ed',
  })),[layout,pins,plan,focus])
  const link = selected?.source ? selected : null
  const file = link?.source || selected || focus
  const range = link ? link.occurrences?.find(r => !r.typeOnly) : file === focus ? plan.node.range : null
  return <div className="change-map">
    <div className="change-key">
      <span>Start</span><span>Possible impact</span><span>Test</span><span>Dependency</span>
    </div>
    <div className="change-stage" ref={stage}>
      {nodes ? <GraphMap system ariaLabel="Change plan dependencies" nodes={nodes} links={plan.links} frames={pins.size ? [] : layout.frames}
        options={options} onOptions={setOptions} pins={new Set(pins.keys())} camera={camera}
        route={new Map()} selection={selected ? file : null} inspected={link}
        onSelect={select} onInspect={select} onMove={(id,p) => pin(new Map(pins).set(id,p))}
        onReset={() => { camera.current = null; pin(new Map()) }} /> :
        <div className="graph-empty">{raw?.error || 'Arranging files…'}</div>}
    </div>
    <div className="change-line">
      <button className="change-source" onClick={() => open(file,range)}>
        {location({file,range})}{link && ' · ' + link.kind + ' → ' + link.target} ↗
      </button>
      <button onClick={() => reveal(file)}>Show in Files</button>
    </div>
  </div>
}

function Evidence({ plan, open, reveal, setRoute }) {
  const { chain, paths, calls, consumers, impact, tests, node } = plan
  const direct = consumers.filter(c => c.hops === 1).length
  return <>
    <h3>File dependencies · {plan.files.length} shown</h3>
    <ChangeMap key={JSON.stringify([node.id,plan.files])} plan={plan} open={open} reveal={reveal} />
    <p>Select a file or arrow to inspect its source. Arrows point to dependencies. This map shows a sample of nearby files.</p>
    <div className="change-row"><h3>Possible call path</h3>
      {paths.length > 1 && <select aria-label="Call path" value={paths.indexOf(calls)} onChange={e => setRoute(Number(e.target.value))}>
        {paths.map((path,i) => <option key={i} value={i}>{i+1} · {path.map(e => e.verb).join(' → ')}</option>)}
      </select>}
    </div>
    {!chain.length ? <p>No resolved calls here. A file dependency alone cannot establish a call.</p> :
      <><div className="change-route">{chain.map((n,i) => {
        const edge = calls[i-1]
        return <div key={i}>
          {edge && <button className="change-call" title={location({file:chain[i-1].file,range:edge.range})}
            onClick={() => open(chain[i-1].file,edge.range)}>↳ {edge.verb} · line {edge.range.startLineNumber}{edge.inferred && ' · inferred'} ↗</button>}
          <button onClick={() => open(n.file,n.range)}><strong>{n.display}</strong> {location(n)} ↗</button>
        </div>
      })}</div>
      <p>Static calls only. Branches and runtime values can change what runs.</p></>}
    <h3>Potential impact · {direct} direct · {consumers.length-direct} indirect</h3>
    {!consumers.length && <p>No dependent source files found in this scan.</p>}
    <div className="change-list">{consumers.slice(0,30).map(c => <button key={c.id} onClick={() => reveal(c.id)}>
      {impact.pathToStart(c.id).join(' → ')}{impact.cycle.has(c.id) && ' · cycle'}
    </button>)}</div>
    {consumers.length > 30 && <p>Showing 30 paths. Use Impact in Files to explore further.</p>}
    <h3>Tests to inspect</h3>
    <p>{tests.length ? 'These are candidates. A link or similar filename does not prove coverage.' : 'No linked or same-name test found. Consider a new regression case.'}</p>
    <div className="change-list">{tests.slice(0,6).map(t => <button key={t.id} onClick={() => open(t.id)}>
      {t.id} · {t.reason} ↗
    </button>)}</div>
  </>
}

function Review({ drafts, edits, change, save, busy, saved, showTasks }) {
  const chosen = drafts.filter(d => !edits[d.key]?.skip)
  return <div className="change-review">
    <h3>Implementation &amp; testing checklist</h3>
    <p>These are suggestions. Edit titles and select the tasks to add. Each selected task will require the previous one. Saving stores your goal and these details in the project’s local workspace.</p>
    {drafts.map((d,i) => {
      const edit = edits[d.key] || {}
      return <section key={d.key} className={edit.skip ? 'change-muted' : ''}>
        <div className="change-row">
          <input type="checkbox" aria-label={'Include step ' + (i+1)} checked={!edit.skip} disabled={busy || saved}
            onChange={e => change(d.key,{...edit,skip:!e.target.checked})}/>
          <input type="text" aria-label={'Step ' + (i+1) + ' title'} value={edit.title ?? d.title}
            maxLength={160} disabled={busy || saved || !!edit.skip} onChange={e => change(d.key,{...edit,title:e.target.value})}/>
        </div>
        <p>{d.detail}</p>
        <small>Linked files · {d.files.join(' · ')}</small>
      </section>
    })}
    {saved ? <button onClick={showTasks}>View saved tasks →</button> :
      <button className="change-primary" disabled={busy || !chosen.length || chosen.some(d => !d.title.trim())}
        onClick={() => save(chosen)}>Add {chosen.length} {chosen.length === 1 ? 'task' : 'tasks'} to board</button>}
  </div>
}

export default function ChangePlanner({ graph, state, setState, loading, onJump, onOpen, root, tasks, busy, persist, showTasks, reveal }) {
  const { input='', goal='', selected, route=0, review=false } = state
  const [saving,setSaving] = useState(false)
  const [error,setError] = useState('')
  const [ids,setIds] = useState(null)
  const pane = useRef(null)
  const index = useMemo(() => featureIndex(graph),[graph])
  const {choices,terms,missing} = useMemo(() => findStarts(index,goal),[index,goal])
  const candidate = useMemo(() => {
    if (!selected) return choices[0]
    const picked = choices.find(c => c.node.id === selected)
    if (picked) return picked
    const seed = index.get(selected)
    if (seed && seed.name === state.seed) return {node:seed}
  },[choices,selected,state.seed,index])
  const plan = useMemo(() => candidate && changePlan(graph,index,candidate,terms,route),[graph,index,candidate,terms,route])
  const drafts = useMemo(() => plan ? suggestedTasks(plan,goal) : [],[plan,goal])
  const signature = useMemo(() => JSON.stringify([goal,plan?.node.id,drafts]),[goal,plan,drafts])
  const edits = state.signature === signature ? state.edits || {} : {}
  const saved = state.signature === signature && !!state.saved?.every(id => tasks.some(t => t.id === id))
  const changed = state.signature && state.signature !== signature
  const ready = graph.features && !loading
  const dirty = input.trim() !== goal
  const context = plan?.files.filter(allowedPath) || []
  const canPreview = plan?.routeFiles.every(allowedPath) && plan.routeFiles.length <= maxFiles
  function patch(data) {
    setError('')
    setState(old => ({...old,...data}))
  }
  function reset(data) {
    patch({ selected:null,seed:null,route:0,review:false,signature:null,edits:null,saved:null,...data })
    pane.current?.scrollTo(0,0)
  }
  function run(value) {
    if (!value.trim()) return
    reset({input:value,goal:value.trim()})
  }
  function open(file,range) {
    if (!range) return onOpen(file)
    onJump(file,range,graph.revisions[file]).catch(err => setError(err.message))
  }
  async function save(chosen) {
    if (busy || saving || dirty || changed) return
    setSaving(true)
    try {
      const next = appendPlan(tasks,chosen,goal,plan.node)
      await persist({tasks:next})
      patch({ signature, saved:next.slice(tasks.length).map(t => t.id) })
    } catch (err) { setError(err.message) }
    finally { setSaving(false) }
  }
  return <div className="change-planner">
    <aside className="change-sidebar">
      <form onSubmit={e => { e.preventDefault(); run(input) }}>
        <label htmlFor="change-goal">What do you want to change?</label>
        <textarea id="change-goal" placeholder="e.g. Add Google authentication" maxLength={160} rows={3}
          value={input} disabled={saving} onChange={e => patch({input:e.target.value})}
          onKeyDown={e => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) { e.preventDefault(); run(input) } }} />
        <button className="change-primary" disabled={saving || !input.trim()}>Build plan</button>
      </form>
      {ready && goal && <>
        <h3>Starting points · {choices.length}</h3>
        {!!missing.length && <small className="change-warning">No direct name match for {missing.join(', ')}.</small>}
        <div className="change-results">{choices.slice(0,40).map(c => <button key={c.node.id} disabled={saving}
          aria-pressed={candidate === c} onClick={() => reset({selected:c.node.id})}>
          <strong>{c.node.display}</strong>
          <small>{c.node.kind} · {location(c.node)}</small>
          <small>{c.hits.map(h => h.alias ? h.term + ' ≈ ' + h.alias : h.term).join(' · ')}</small>
        </button>)}
        {choices.length > 40 && <small>Top 40 shown. Try a more specific name.</small>}</div>
      </>}
    </aside>
    <div className="change-scroll" ref={pane}>
      <div className="change-content">
        {!ready || !plan ? <div className="change-empty">
          <h2>{!ready ? loading ? 'Indexing saved code…' : 'Refresh to retry indexing' : selected ? 'Starting point changed. Choose a new match.' : goal ? 'No matching source names' : 'Plan a change'}</h2>
          <p>{goal ? 'Try a file or function name from your project.' : 'Describe a change using a feature name. Explore source links, review possible impact and choose which tasks to save. Everything runs locally.'}</p>
          {ready && [...index.values()].filter(n => !n.support && n.kind === 'function' && n.outgoing.length).slice(0,4)
            .map(n => <button key={n.id} onClick={() => run('Change ' + n.name)}>{n.name}</button>)}
        </div> : <>
          <div className="change-row">
            <button aria-pressed={!review} onClick={() => patch({review:false})}>Evidence</button>
            <button aria-pressed={review} onClick={() => patch({review:true,signature:state.signature || signature})}>Review tasks · {drafts.length}</button>
            <button disabled={!canPreview} onClick={() => setIds(context)}>Preview AI context</button>
          </div>
          <h2>{goal}</h2>
          <button className="change-source" onClick={() => open(plan.node.file,plan.node.range)}>{plan.node.display} · {location(plan.node)} ↗</button>
          <p>{state.seed ? 'Selected in Features.' : 'Suggested by name.'} {plan.consumers.length ?
            plan.consumers.length + ' source ' + (plan.consumers.length === 1 ? 'file may depend' : 'files may depend') + ' on this file.' :
            'No dependent source files found.'} {plan.tests.length ? 'Check ' + leaf(plan.tests[0].id) + ' for coverage.' : 'No matching tests found.'}</p>
          {!!missing.length && !state.seed && <p className="change-warning">Partial match. Verify the starting point before planning work on {missing.join(', ')}.</p>}
          {dirty && <p className="change-warning">Build the plan again to apply the edited goal.</p>}
          {(!canPreview || context.length !== plan.files.length) && <p className="change-warning">{canPreview ?
            'Restricted files omitted from the preview.' : 'This path exceeds the context limit or contains restricted files.'}</p>}
          {!!(graph.features.skipped || graph.features.limited) && <p className="change-warning">Partial feature index. Some scripts or calls are missing.</p>}
          {review ? <>
            {changed && <p className="change-warning">The evidence changed. Rebuild the plan before saving.</p>}
            <Review drafts={drafts.map(d => ({...d,title:edits[d.key]?.title ?? d.title}))} edits={edits}
              change={(key,value) => patch({signature,edits:{...edits,[key]:value},saved:null})}
              save={save} busy={busy || saving || dirty || !!changed} saved={saved} showTasks={showTasks} />
          </> : <Evidence plan={plan} open={open} reveal={reveal} setRoute={i => reset({selected:plan.node.id,seed:state.seed,route:i})} />}
        </>}
        {error && <p role="alert">{error}</p>}
      </div>
    </div>
    {ids && <ContextPanel root={root} graph={graph} trace={plan?.trace || []} initialGoal="change"
      ids={ids} setIds={setIds} close={() => setIds(null)} onJump={onJump} onOpen={onOpen}/>}
  </div>
}
