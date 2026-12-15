import { bounds, cardLinks, extent, sameAnchor, textLines } from '../lib/board.mjs'

function Arrow({ item, automatic }) {
  const { x, y, w, h, color } = item
  return <g transform={`translate(${x} ${y}) rotate(${Math.atan2(h,w)*180/Math.PI})`}>
    <line x2={Math.hypot(w,h)} stroke={color} strokeWidth="2" strokeDasharray={automatic ? '6 5' : undefined} />
    <line x2={Math.hypot(w,h)} stroke="transparent" strokeWidth="12" />
    <path transform={`translate(${Math.hypot(w,h)} 0)`} d="M0 0L-12 -5L-10 0L-12 5Z" fill={color} />
  </g>
}

const shorten = value => value.length > 30 ? '…' + value.slice(-29) : value
function Card({ item, graph, groups }) {
  const { file, group, x, y, color } = item
  const collection = groups.find(g => g.id === group)
  const missing = group ? !collection : item.detached || !graph.nodes.some(n => n.id === file)
  const label = group ? collection?.name || item.name : file.split('/').pop()
  const names = group ? collection?.files : graph.symbols?.[file]?.filter(s => s.exported).map(s => s.name)
  const hint = group ? 'GROUP' : /\.(md|mdx|markdown)$/i.test(file) ? 'MARKDOWN' : 'FILE'
  return <g transform={`translate(${x} ${y})`}>
    <title>{file || label}</title>
    <rect width="246" height="94" fill="#23252c" rx="10" stroke={missing ? '#f79b88' : color} />
    <text x="14" y="23" fontSize="11" fill={missing ? '#f79b88' : color}>{missing ? 'UNAVAILABLE' : hint} · {shorten(group ? (names?.length || 0) + ' files' : file.split('/').slice(0,-1).join('/') || 'root')}</text>
    <text x="14" y="50" fontSize="15" fontWeight="600" fill="#f3f3fc">{shorten(label)}</text>
    <text x="14" y="75" fontSize="12" fill="#babac6">{missing ? 'Check project' : names?.length ? names.join(' · ').slice(0,32) : 'Open file ↗'}</text>
  </g>
}

function Shape({ item, graph, groups }) {
  const { type, color } = item
  const { x, y, w, h } = bounds(item)
  if (type === 'arrow') return <Arrow item={item} />
  if (type === 'card' || type === 'group') return <Card item={item} graph={graph} groups={groups} />
  if (type === 'pen') return <polyline transform={`translate(${item.x} ${item.y})`}
    points={item.points.map(p => p.x+','+p.y).join(' ')} stroke={color} strokeWidth="3"
    strokeLinejoin="round" strokeLinecap="round" fill="none" />
  if (item.text) return <>
    <rect x={x} y={y} width={w} height={h} rx="6" fill={type === 'sticky' ? color : 'transparent'} />
    <text fontSize="14" fontFamily="monospace" fill={type === 'sticky' ? '#212128' : color}>
      {textLines(item).map((line,i) => <tspan key={i} x={x+13} y={y+29+i*20}>{line}</tspan>)}
    </text>
  </>
  const style = { stroke: color, strokeWidth: 2.5, fill: color, fillOpacity: 0.075 }
  return type === 'rect' ? <rect x={x} y={y} width={w} height={h} rx="8" {...style} /> :
    <ellipse cx={x+w/2} cy={y+h/2} rx={w/2} ry={h/2} {...style} />
}

export function Drawing({ items, graph, groups, selected }) {
  const focus = items.find(s => s.id === selected)
  const b = focus && bounds(focus)
  return <>
    <g pointerEvents="none">{cardLinks(items, graph, groups).map(item => <Arrow key={item.id} item={item} automatic />)}</g>
    {items.map(item => <g key={item.id} data-item={item.id}>
      <Shape item={item} graph={graph} groups={groups} />
    </g>)}
    {b && <rect pointerEvents="none" x={b.x-6} y={b.y-6} width={b.w+12} height={b.h+12}
      fill="none" stroke="#c0baff" strokeDasharray="5 3" rx="6" />}
  </>
}

export function SketchButton({ graph, workspace, file, symbol, openBoard }) {
  const b = workspace.boards.find(b => sameAnchor(b, { file, symbol }))
  const box = b && extent(b.items)
  return <button className="file-note sketch-btn" onClick={() => openBoard(file,symbol)}>
    {!!b?.items.length && <svg aria-hidden="true" viewBox={[box.x, box.y, box.w, box.h].join(' ')}>
      <Drawing items={b.items} graph={graph} groups={workspace.groups} />
    </svg>}
    {b ? 'Open sketch' : symbol ? 'Sketch symbol' : 'Sketch file'}
  </button>
}
