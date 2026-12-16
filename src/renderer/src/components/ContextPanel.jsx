import { useEffect, useMemo, useRef, useState } from 'react'
import { allowedPath, excerptFor, maxFiles, maxPrompt } from '../../../shared/context.mjs'
import { buildBrief } from '../lib/context.mjs'
import WorkspaceDialog from './WorkspaceDialog'
import './ContextPanel.css'

const problem = err => err.message.replace(/^Error invoking remote method '[^']+': Error: /, '')
const presets = { explain:'Explain connections', change:'Review a change', test:'Plan tests' }

// Only turn known source numbers into buttons. Model output is untrusted plain text.
function CitedText({ text, refs, jump, disabled }) {
  return <pre className="context-text">{text.split(/(\[S\d{1,3}\])/g).map((part,i) => {
    if (i % 2 === 0) return part
    const ref = refs[Number(part.slice(2,-1))-1]
    if (!ref || '[' + ref.label + ']' !== part) return part
    return <button key={i} title={'Open ' + ref.file + (ref.range ? ' at line ' + ref.range.startLineNumber : '')}
      disabled={disabled} onClick={() => jump(ref)}>{part}</button>
  })}</pre>
}

export default function ContextPanel({ root, graph, ids, setIds, close, onJump, onOpen }) {
  const [filter,setFilter] = useState('')
  const [goal,setGoal] = useState('explain')
  const [question,setQuestion] = useState('')
  const [excerpts,setExcerpts] = useState(new Map())
  const [models,setModels] = useState([])
  const [model,setModel] = useState('')
  const [confirm,setConfirm] = useState(false)
  const [busy,setBusy] = useState('')
  const [message,setMessage] = useState('')
  const [error,setError] = useState('')
  const [answer,setAnswer] = useState('')
  const [showAnswer,setShowAnswer] = useState(false)
  const pending = useRef(null)
  const scroll = useRef(null)
  function cancel() {
    if (pending.current === 'sent') window.api.cancelLocal()
    pending.current = null
  }
  useEffect(() => cancel, [])
  const eligible = useMemo(() => graph.nodes.map(n => n.id).filter(allowedPath), [graph])
  const nearby = useMemo(() => {
    const selected = new Set(ids), connected = new Set()
    for (const { source,target } of graph.links) {
      if (selected.has(source)) connected.add(target)
      if (selected.has(target)) connected.add(source)
    }
    return connected
  }, [ids,graph])
  const choices = eligible.filter(id => !ids.includes(id) && id.toLowerCase().includes(filter.trim().toLowerCase()))
    .sort((a,b) => Number(nearby.has(b)) - Number(nearby.has(a)))
  const { brief, warning } = useMemo(() => {
    if (!ids.length) return {}
    try { return { brief: buildBrief(graph,ids,goal,question,excerpts) } }
    catch (err) { return { warning: err.message } }
  }, [graph,ids,goal,question,excerpts])

  function reset() {
    setAnswer('')
    setShowAnswer(false)
    setConfirm(false)
    setMessage('')
    setError('')
    scroll.current?.scrollTo(0,0)
  }
  function toggle(id) {
    reset()
    if (ids.includes(id)) {
      setIds(ids.filter(item => item !== id))
      setExcerpts(new Map([...excerpts].filter(([key]) => key !== id)))
    } else if (ids.length < maxFiles) setIds([...ids,id])
  }
  async function run(kind, action) {
    if (busy) return
    setMessage('')
    setError('')
    setBusy(kind)
    try { await action() }
    catch (err) { setError(problem(err)) }
    finally { setBusy('') }
  }
  async function source(id) {
    const text = await window.api.graphSource(root,id,graph.revisions[id])
    if (text == null) throw new Error('Source changed. Close this panel and refresh the graph.')
    return text
  }
  function toggleExcerpt(id) {
    reset()
    run('excerpt', async () => {
      const next = new Map(excerpts)
      if (next.has(id)) next.delete(id)
      else next.set(id,excerptFor(id,await source(id)))
      setExcerpts(next)
    })
  }
  function jump(ref) {
    run('jump',async () => {
      if (ref.range) await onJump(ref.file,ref.range,graph.revisions[ref.file])
      else await onOpen(ref.file)
      close()
    })
  }
  function output(kind) {
    setConfirm(false)
    pending.current = 'checking'
    run(kind, async () => {
      // Check hashes again before the reviewed snapshot leaves the preview.
      for (const id of ids) {
        if (graph.revisions?.[id]) await source(id)
        if (!pending.current) return
      }
      if (kind === 'copy') {
        await window.api.copyContext(root,brief.prompt)
        setMessage('Preview copied to your clipboard.')
      } else if (kind === 'save') {
        const path = await window.api.exportSaveAs({ defaultName:'code-canvas-context.md',
          filters:[{ name:'Markdown', extensions:['md'] }], content:brief.prompt })
        if (path) setMessage('Markdown saved.')
      } else {
        pending.current = 'sent'
        try {
          const result = await window.api.askLocal(root,{ model, prompt:brief.prompt, approved:true })
          if (!pending.current) return
          setAnswer(result)
          setShowAnswer(true)
          scroll.current?.scrollTo(0,0)
        } finally { pending.current = null }
      }
    })
  }
  function discover() {
    reset()
    setModels([])
    setModel('')
    run('models',async () => {
      const names = await window.api.localModels(root)
      if (!names.length) throw new Error('No local models found. Install a model in Ollama or use the preview offline.')
      setModels(names)
      setModel(names[0])
    })
  }
  const off = !!busy || confirm
  return <WorkspaceDialog title="AI context" close={() => confirm ? setConfirm(false) : close()}>
    <div className="context-panel">
      <header><h3>AI context</h3><span>Saved files only · No automatic sharing</span>
        <button onClick={close}>Close</button></header>
      <div className="context-body">
        <aside>
          <div className="context-row"><strong>Selected · {ids.length}/{maxFiles}</strong>
            <button disabled={off || !ids.length} onClick={() => { reset(); setIds([]); setExcerpts(new Map()) }}>Clear</button>
          </div>
          {ids.map((id,i) => <div className="context-file" key={id}>
            <div className="context-row"><span>{id}</span>
              <button disabled={off} aria-label={'Remove ' + id} onClick={() => toggle(id)}>×</button></div>
            <div className="context-row">
              {graph.revisions?.[id] && <label><input type="checkbox" checked={excerpts.has(id)} disabled={off}
                onChange={() => toggleExcerpt(id)} /> Excerpt</label>}
              {i === 0 ? <small>Focus</small> : <button disabled={off} onClick={() => {
                reset(); setIds([id,...ids.filter(x => x !== id)])
              }}>Focus here</button>}
            </div>
          </div>)}
          <input type="search" aria-label="Find context files" value={filter} placeholder="Find files and notes…"
            onChange={e => setFilter(e.target.value)} />
          <small>Privacy filters excluded {graph.nodes.length - eligible.length} {graph.nodes.length - eligible.length === 1 ? 'path' : 'paths'}</small>
          {!choices.length && <p>No other matching files.</p>}
          {choices.map(id => <button key={id} className="context-add" disabled={off || ids.length >= maxFiles}
            aria-label={'Add ' + id} onClick={() => toggle(id)}>
            <span>+ {id}</span>{nearby.has(id) && <small>Linked</small>}
          </button>)}
        </aside>
        <section>
          <div className="context-input">
            <select aria-label="Context goal" value={goal} disabled={off} onChange={e => { reset(); setGoal(e.target.value) }}>
              {Object.entries(presets).map(([key,title]) => <option key={key} value={key}>{title}</option>)}
            </select>
            <input aria-label="Question" maxLength={600} value={question} placeholder="Add a question (optional)" disabled={off}
              onChange={e => { reset(); setQuestion(e.target.value) }} />
          </div>
          <div className="context-row context-tabs">
            <button aria-pressed={!showAnswer} disabled={off} onClick={() => setShowAnswer(false)}>Preview</button>
            {answer && <button aria-pressed={showAnswer} disabled={off} onClick={() => setShowAnswer(true)}>Answer</button>}
            {brief && <small>{showAnswer ? 'AI output · Check citations' : brief.prompt.length + ' / ' + maxPrompt + ' characters'}</small>}
          </div>
          <div className="context-scroll" ref={scroll}>
            {brief ? <>
              {!showAnswer && <div className="context-facts">
                {brief.links.length} {brief.links.length === 1 ? 'link' : 'links'} · {brief.routes.length} potential {brief.routes.length === 1 ? 'dependent' : 'dependents'} of the focus file · {excerpts.size} {excerpts.size === 1 ? 'excerpt' : 'excerpts'}
              </div>}
              <CitedText text={showAnswer ? answer : brief.prompt} refs={brief.refs} jump={jump} disabled={off} />
            </> : warning ? <div role="alert">{warning}</div> :
              <div className="context-empty"><h3>Choose files to explore together</h3>
                <p>Add a file on the left. Its neighbours will move to the top of the list. Select the ones you want to include.</p>
                <p>The preview works offline. Click a source number to open its file or declaration.</p>
              </div>}
          </div>
          <footer>
            {error && <div role="alert">{error}</div>}
            {message && <div role="status">{message}</div>}
            {busy === 'ask' ? <div className="context-row">Waiting for {model}…
              <button onClick={cancel}>Stop</button></div>
            : confirm ? <>
              <p>Send the displayed preview to <strong>{model}</strong> at 127.0.0.1:11434? Only continue if you trust this local service. Check for private details first.</p>
              <div className="context-row"><button onClick={() => setConfirm(false)}>Cancel</button>
                <button className="ws-primary" onClick={() => output('ask')}>Send preview</button></div>
            </> : <>
              <small>Review before sharing. Filters can miss secrets. Excerpts include up to 30 saved lines per file.</small>
              <div className="context-actions">
                <button className="ws-primary" disabled={!brief || off || showAnswer} onClick={() => output('copy')}>Copy preview</button>
                <button disabled={!brief || off || showAnswer} onClick={() => output('save')}>Save Markdown</button>
                <button disabled={off} onClick={discover}>{busy === 'models' ? 'Checking…' : models.length ? 'Refresh models' : 'Find Ollama models'}</button>
                {!!models.length && <>
                  <select aria-label="Ollama model" disabled={off} value={model} onChange={e => { reset(); setModel(e.target.value) }}>
                    {models.map(name => <option key={name}>{name}</option>)}
                  </select>
                  <button disabled={!brief || off || showAnswer} onClick={() => setConfirm(true)}>Ask Ollama</button>
                </>}
              </div>
            </>}
          </footer>
        </section>
      </div>
    </div>
  </WorkspaceDialog>
}
