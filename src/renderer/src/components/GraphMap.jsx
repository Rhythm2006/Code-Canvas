import { useLayoutEffect, useRef, useState } from 'react'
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
function Connections({ captions, links, visible, inspected, route, onInspect }) {
  return links.map((link, i) => {
    const index = visible ? visible.get(link) : i
    const shown = index !== undefined
    const { source, target, kind } = link
    const label = (captions?.get(source) || source) + ' → ' + (captions?.get(target) || target) + ' · ' + (link.evidence ? link.evidence.length + ' links' : edgeLabel(link))
    return <g key={edgeId(link)} className={shown ? 'graph-edge' : undefined} display={shown ? undefined : 'none'} data-index={index} data-kind={kind} data-type-only={link.typeOnly || undefined}
      style={link.evidence ? { '--weight': Math.min(4, 1 + Math.log2(link.evidence.length) * .65) } : undefined}
      data-traced={route.get(source) === target || undefined} role="button" tabIndex={0}
      aria-label={label} aria-pressed={inspected === link} fill="none"
      onKeyDown={e => {
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onInspect(link) }
      }}>
      <title>{label}</title>
      <path className="edge-hit" stroke="transparent" strokeWidth="12" />
      <path className="edge-line" />
    </g>
  })
}

export default function GraphMap(props) {
  const { nodes, selection, impact, analysis, route, camera, hidden, loading, options, onOptions } = props
  const [settings, setSettings] = useState(false)
  // A filtered file view preserves the original order and object identities.
  // Keep a dense map's mounted elements across Focus / Impact changes. Hidden
  // elements have no geometry selectors, keyboard targets or pointer hits.
  // A view opened directly in Focus still mounts just the requested subset.
  const mounted = useRef(null)
  const full = props.allNodes && nodes === props.allNodes
  const reuse = !full && mounted.current && mounted.current === props.allNodes
  const visibleNodes = reuse ? new Set(nodes) : null
  const visibleLinks = reuse ? new Map(props.links.map((link,i) => [link,i])) : null
  useLayoutEffect(() => {
    if (full && nodes.length + 2 * props.links.length > 1800) mounted.current = nodes
    else if (!reuse) mounted.current = null
  }, [full, reuse, nodes, props.links])
  const svg = useRef(null)
  const motion = useRef(null)
  useLayoutEffect(() => {
    const controller = graphMotion(svg.current, camera)
    motion.current = controller
    return () => controller.dispose()
  }, [camera])
  useLayoutEffect(() => { motion.current.update(props) })

  return <>
    <svg ref={svg} className="graph-map" aria-hidden={hidden} style={hidden ? { visibility: 'hidden' } : undefined}
      width="100%" height="100%" aria-label={props.ariaLabel || (props.system ? "System areas and dependencies" : "Project files and connections")}
      data-arrows={options.arrows || undefined} data-impact={impact || undefined}
      onPointerDown={e => { setSettings(false); motion.current.start(e) }} onPointerMove={e => motion.current.move(e)}
      onPointerUp={e => motion.current.end(e)} onPointerCancel={e => motion.current.end(e, true)}
      onLostPointerCapture={e => motion.current.end(e, true)} onPointerLeave={() => motion.current.hover(null)}>
      <defs>
        <marker id="edge-arrow" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="7" markerHeight="7" orient="auto" markerUnits="userSpaceOnUse">
          <path d="M0 0L8 4L0 8Z" fill="context-stroke" />
        </marker>
      </defs>
      <g className="graph-world">
        <Connections captions={props.captions} links={reuse ? props.allLinks : props.links} visible={visibleLinks} inspected={props.inspected} route={route} onInspect={props.onInspect} />
        {(reuse ? props.allNodes : nodes).map(node => {
          const { id, label, r, folder, custom, tint, caption } = node
          const shown = !reuse || visibleNodes.has(node)
          const state = !impact && props.fileStates?.get(id)
          const name = caption || (custom ? label : id)
          const color = !impact ? options.colors ? colors[category(id)] : '#a5a4ad'
            : id === selection ? '#fafafa' : analysis.cycle.has(id) ? '#ff9a91'
            : analysis.distance.get(id) === 1 ? '#83e0c5' : '#adbcff'
          return <g key={id} data-node={shown ? id : undefined} display={shown ? undefined : 'none'} data-folder={folder || undefined} data-custom={custom || undefined} role="button" aria-label={name} tabIndex={0}
            aria-pressed={selection === id} data-route={route.has(id) || undefined} style={{ '--dot': tint || color }}
            onPointerEnter={() => motion.current.hover(id)} onPointerLeave={() => motion.current.hover(null)}
            onFocus={() => motion.current.hover(id)} onBlur={() => motion.current.hover(null)}
            onKeyDown={e => {
              if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); props.onSelect(id) }
            }}>
            <title>{state ? name + ' · Tasks · ' + labels[state] : name}</title>
            {state && <circle data-task-status={state} r={r + 7} fill="none" stroke={statusColors[state]}
              strokeWidth="1.75" vectorEffect="non-scaling-stroke" pointerEvents="none" />}
            <circle r={r} stroke="transparent" strokeWidth="12" vectorEffect="non-scaling-stroke" fill="transparent" />
            <circle className="node-ring" r={r + 4} />
            <circle className="node-dot" r={r} />
            {folder && <path className="arch-folder" d="M-8 -6H-2L0 -4H8V6H-8Z" transform={'scale(' + r / 15 + ')'} />}
            <text y={r} dy="1.22em" textAnchor="middle">{label}</text>
          </g>
        })}
      </g>
    </svg>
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
