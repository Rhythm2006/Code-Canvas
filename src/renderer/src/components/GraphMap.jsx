import { createPortal } from 'react-dom'
import { memo, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { graphPage, pageSize } from '../../../shared/graph-page.mjs'
import { labels, statusColors } from '../../../shared/tasks.mjs'
import { edgeId, edgeLabel } from './GraphEdges'
import { graphMotion } from '../lib/graph-motion.mjs'

const colors = { Code: '#91b4ed', Notes: '#c6a4fa', Styles: '#70d5bd', Data: '#f1bb7c' }
function category(id) {
  if (/\.(md|markdown|mdx|txt)$/i.test(id)) return 'Notes'
  if (/\.s?css$/i.test(id)) return 'Styles'
  if (/\.(json|ya?ml|toml|xml|sql)$/i.test(id)) return 'Data'
  return 'Code'
}

// Keep native SVG hit targets, titles and keyboard controls. The animation
// controller updates the transform and path attributes on these same elements.
const Connections = memo(function Connections({ captions, links, inspected, route, inspectRef }) {
  return links.map((link, i) => {
    const { source, target, kind } = link
    const label = (captions?.get(source) || source) + ' → ' + (captions?.get(target) || target) + ' · ' + (link.evidence ? link.evidence.length + ' links' : edgeLabel(link))
    return <g key={edgeId(link)} className="graph-edge" data-index={i} data-kind={kind} data-type-only={link.typeOnly || undefined}
      style={link.evidence ? { '--weight': Math.min(4, 1 + Math.log2(link.evidence.length) * .65) } : undefined}
      data-traced={route.get(source) === target || undefined} role="button" tabIndex={0}
      aria-label={label} aria-pressed={inspected === link} fill="none"
      onKeyDown={e => {
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); inspectRef.current(link) }
      }}>
      <title>{label}</title>
      <path className="edge-hit" pointerEvents="stroke" stroke="none" strokeWidth="12" />
      <path className="edge-line" />
    </g>
  })
})

export default function GraphMap(props) {
  const { nodes, links, selection, pins, camera, hidden } = props
  const [cursor, setCursor] = useState({ page: 0 })
  const compact = props.filtered && props.allNodes?.length > pageSize
  const reveal = selection && (selection !== cursor.selection || nodes !== cursor.nodes)
  const page = reveal ? Math.floor(nodes.findIndex(n => n.id === selection) / pageSize) : cursor.page
  // Keep geometry stable when selection only changes the inspector. A
  // compact focus, an off-page hub or a clipped edge set needs its own slice.
  const base = useMemo(() => graphPage(nodes, links, page), [nodes, links, page])
  const result = useMemo(() => {
    if (compact || (selection && (base.clipped || !base.nodes.some(n => n.id === selection)))) {
      return graphPage(nodes, links, page, selection, pins, compact)
    }
    return base
  }, [base, nodes, links, page, selection, pins, compact])
  const { index, pages, clipped } = result
  // Resolve the cursor before committing the SVG. A layout effect here
  // used to trigger a second complete render on every selection.
  if (cursor.page !== index || cursor.selection !== selection || cursor.nodes !== nodes) {
    setCursor({ page:index, nodes, selection })
  }
  function go(page) {
    camera.current = null
    setCursor({ page, nodes, selection })
  }
  return <>
    <MapSurface {...props} mapPage={index} nodes={result.nodes} links={result.links} />
    {!hidden && (pages > 1 || clipped > 0) && <div className="graph-pages" role="group" aria-label="Map pages">
      {pages > 1 && <>
        <button disabled={!index} onClick={() => go(index - 1)} aria-label="Previous map page">‹</button>
        <span aria-live="polite">Page {index + 1} / {pages} · {result.nodes.length} of {nodes.length} nodes</span>
        <button disabled={index + 1 >= pages} onClick={() => go(index + 1)} aria-label="Next map page">›</button>
      </>}
      <small>{clipped ? clipped + ' links hidden on this page' : 'Only links between visible nodes are drawn'}</small>
    </div>}
  </>
}

// Retain at most one bounded Files page while showing its neighborhood.
// The detached SVG group has no event targets in the document. React still
// owns its children and reconciles them on return, including edited links.
const PageMarks = memo(function PageMarks({ active, children }) {
  return active ? children : null
}, (previous, next) => !next.active && previous.source === next.source)

// Keep unchanged SVG subtrees and their pointer handlers across selections.
const NodeMark = memo(function NodeMark({ node, state, color, selected, traced, motion, selectRef }) {
  const { id, label, r, folder, custom, tint, caption } = node
  const name = caption || (custom ? label : id)
  return <g data-node={id} data-folder={folder || undefined} data-custom={custom || undefined} role="button" aria-label={name} tabIndex={0}
    aria-pressed={selected} data-route={traced || undefined} style={{ '--dot': tint || color }}
    onPointerEnter={() => motion.current.hover(id)} onPointerLeave={() => motion.current.hover(null)}
    onFocus={() => motion.current.hover(id)} onBlur={() => motion.current.hover(null)}
    onKeyDown={e => {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); selectRef.current(id) }
    }}>
    <title>{state ? name + ' · Tasks · ' + labels[state] : name}</title>
    {state && <circle data-task-status={state} r={r + 7} fill="none" stroke={statusColors[state]}
      strokeWidth="1.75" vectorEffect="non-scaling-stroke" pointerEvents="none" />}
    <circle r={r} pointerEvents="all" stroke="none" strokeWidth="12" vectorEffect="non-scaling-stroke" fill="none" />
    <circle className="node-ring" r={r + 4} />
    <circle className="node-dot" r={r} />
    {folder && <path className="arch-folder" d="M-8 -6H-2L0 -4H8V6H-8Z" transform={'scale(' + r / 15 + ')'} />}
    <text y={r} dy="1.22em" textAnchor="middle">{label}</text>
  </g>
})

function Marks({ model: props, motion }) {
  const selectRef = useRef(props.onSelect)
  useLayoutEffect(() => { selectRef.current = props.onSelect }, [props.onSelect])
  const { nodes, selection, impact, analysis, route, options } = props
  const inspectRef = useRef(props.onInspect)
  useLayoutEffect(() => { inspectRef.current = props.onInspect }, [props.onInspect])
  return <>
    {props.allNodes && <path className="graph-file-lines" fill="none" pointerEvents="none" aria-hidden="true" />}
    <Connections captions={props.captions} links={props.links} inspected={props.inspected} route={route} inspectRef={inspectRef} />
    {nodes.map(node => {
      const { id } = node
      const state = !impact && props.fileStates?.get(id)
      const color = !impact ? options.colors ? colors[category(id)] : '#a5a4ad'
        : id === selection ? '#fafafa' : analysis.cycle.has(id) ? '#ff9a91'
        : analysis.distance.get(id) === 1 ? '#83e0c5' : '#adbcff'
      return <NodeMark key={id} node={node} state={state} color={color} selected={selection === id}
        traced={route.has(id)} motion={motion} selectRef={selectRef} />
    })}
  </>
}

function MapSurface(props) {
  const { nodes, impact, camera, hidden, loading, options, onOptions } = props
  const world = useRef(null)
  const [layer] = useState(() => document.createElementNS('http://www.w3.org/2000/svg', 'g'))
  const paged = props.allNodes?.length > pageSize
  const active = paged && !props.filtered
  useLayoutEffect(() => {
    if (!active) return
    world.current.appendChild(layer)
    return () => layer.remove()
  }, [active, layer])
  const [settings, setSettings] = useState(false)
  const svg = useRef(null)
  const motion = useRef(null)
  useLayoutEffect(() => {
    const controller = graphMotion(svg.current, camera)
    motion.current = controller
    return () => controller.dispose()
  }, [camera])
  useLayoutEffect(() => { motion.current.update(props) })

  return <>
    <div className="graph-viewport" style={hidden ? { visibility: 'hidden' } : undefined}
      onPointerDown={e => { setSettings(false); motion.current.start(e) }} onPointerMove={e => motion.current.move(e)}
      onPointerUp={e => motion.current.end(e)} onPointerCancel={e => motion.current.end(e, true)}
      onLostPointerCapture={e => motion.current.end(e, true)} onPointerLeave={() => motion.current.hover(null)}>
      <div className="graph-camera">
        <svg ref={svg} className="graph-map" aria-hidden={hidden}
          width="100%" height="100%" aria-label={props.ariaLabel || (props.system ? "System areas and dependencies" : "Project files and connections")}
          data-arrows={options.arrows || undefined} data-impact={impact || undefined}>
          <defs>
            <marker id="edge-arrow" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="7" markerHeight="7" orient="auto" markerUnits="userSpaceOnUse">
              <path d="M0 0L8 4L0 8Z" fill="context-stroke" />
            </marker>
          </defs>
          <g className="graph-world" ref={world}>
            {paged && createPortal(
              <PageMarks active={active} source={props.allNodes}><Marks model={props} motion={motion} /></PageMarks>, layer
            )}
            {!active && <Marks model={props} motion={motion} />}
          </g>
        </svg>
      </div>
    </div>
    {!hidden && <>
      <div className="graph-tools">
        <button onClick={() => motion.current.zoom(1.32)} title="Zoom in">+</button>
        <button onClick={() => motion.current.zoom(1 / 1.32)} title="Zoom out">−</button>
        <button onClick={() => motion.current.fit()} title="Fit all visible files">Fit</button>
        <button aria-label="Graph settings" title="Graph settings" aria-expanded={settings}
          onClick={() => setSettings(!settings)}>
          <svg width="16" height="16" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
            <path d="M2 6h3m4 0h9M2 14h9m4 0h3" /><circle cx="7" cy="6" r="2"/><circle cx="13" cy="14" r="2"/>
          </svg>
        </button>
      </div>
      {settings && <div className="graph-settings" onKeyDown={e => {
        if (e.key === 'Escape') { e.stopPropagation(); setSettings(false) }
      }}>
        <div><strong>Display</strong><button title="Close settings" onClick={() => setSettings(false)}>×</button></div>
        {Object.entries({ arrows: 'Always show arrows', colors: 'Color by file type' })
          .filter(([key]) => !props.system || key !== 'colors').map(([key, title]) =>
          <label key={key}><input type="checkbox" checked={options[key]} disabled={key === 'colors' && !!impact}
            onChange={e => onOptions({ ...options, [key]: e.target.checked })} />{title}</label>)}
        {options.colors && !impact && <div className="graph-key">{Object.entries(colors).map(([name, color]) =>
          <span key={name}><i style={{ background: color }} />{name}</span>)}</div>}
        <button disabled={loading || !nodes.length} title="Clear saved positions and arrange files automatically"
          onClick={() => { props.onReset(); setSettings(false) }}>Auto layout</button>
      </div>}
    </>}
  </>
}
