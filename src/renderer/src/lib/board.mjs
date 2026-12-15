import { isDependency } from './impact.mjs'

export const boardName = b => b.file ? b.file + (b.symbol ? '#' + b.symbol.name : '') : 'Project board'
export const sameAnchor = (a, b) => !a.detached && a.file === b.file &&
  a.symbol?.name === b.symbol?.name && a.symbol?.kind === b.symbol?.kind

export function resolveBoard(graph, b) {
  if (b.detached) return null
  if (!b.file) return {}
  if (!graph.nodes.some(n => n.id === b.file)) return null
  if (!b.symbol) return { file: b.file }
  const matches = graph.symbols?.[b.file]?.filter(s => s.name === b.symbol.name && s.kind === b.symbol.kind)
  return matches?.length === 1 ? { file: b.file, range: matches[0].range } : null
}

export function historyStep(history, action, items) {
  const { past, present, future } = history
  if (action === 'undo') return past.length ?
    { past: past.slice(0, -1), present: past.at(-1), future: [present, ...future] } : history
  if (action === 'redo') return future.length ?
    { past: [...past, present], present: future[0], future: future.slice(1) } : history
  return { past: [...past.slice(-59), present], present: items, future: [] }
}

export function textLines(s) {
  return s.text.split('\n').flatMap(line => line.match(/.{1,26}/gu) || [''])
}

export function bounds(s) {
  let { x, y, w, h } = s
  if (s.type === 'pen') {
    let minX = 0, minY = 0, maxX = 0, maxY = 0
    for (const p of s.points) {
      minX = Math.min(minX, p.x)
      minY = Math.min(minY, p.y)
      maxX = Math.max(maxX, p.x)
      maxY = Math.max(maxY, p.y)
    }
    return { x: x + minX, y: y + minY, w: maxX - minX, h: maxY - minY }
  }
  if (s.type === 'card' || s.type === 'group') return { x, y, w: 246, h: 94 }
  if (s.text) return { x, y, w: 246, h: 28 + textLines(s).length * 20 }
  return { x: Math.min(x,x+w), y: Math.min(y,y+h), w: Math.abs(w), h: Math.abs(h) }
}

export function extent(items) {
  if (!items.length) return { x: 0, y: 0, w: 1, h: 1 }
  let x = Infinity, y = Infinity, right = -Infinity, bottom = -Infinity
  for (const s of items) {
    const b = bounds(s)
    x = Math.min(x,b.x)
    y = Math.min(y,b.y)
    right = Math.max(right,b.x+b.w)
    bottom = Math.max(bottom,b.y+b.h)
  }
  return { x: x-24, y: y-24, w: right-x+48, h: bottom-y+48 }
}

function center(s) {
  const { x, y, w, h } = bounds(s)
  return { x: x + w/2, y: y + h/2 }
}

function edge(s, point) {
  const { w, h } = bounds(s)
  const c = center(s)
  const dx = point.x - c.x, dy = point.y - c.y
  const scale = s.type === 'ellipse' ? Math.hypot(dx/w, dy/h) : Math.max(Math.abs(dx/w), Math.abs(dy/h))
  const t = scale > 0 ? 0.5 / scale : 0
  return { x: c.x + dx*t, y: c.y + dy*t }
}

// Store references on arrows so moving or editing either end keeps it connected.
export function connect(items) {
  const anchors = new Map(items.filter(s => s.type !== 'arrow').map(s => [s.id, s]))
  return items.map(s => {
    if (s.type !== 'arrow' || !(s.from || s.to)) return s
    const a = anchors.get(s.from), b = anchors.get(s.to)
    const start = a ? center(a) : s
    const end = b ? center(b) : { x: s.x+s.w, y: s.y+s.h }
    const p = a ? edge(a,end) : start, q = b ? edge(b,start) : end
    return { ...s, x: p.x, y: p.y, w: q.x-p.x, h: q.y-p.y }
  })
}

export function cardLinks(items, graph, groups) {
  const cards = new Map()
  for (const s of items) {
    if (s.detached) continue
    if (s.type === 'card') cards.set(s.file, s)
    if (s.type === 'group') {
      for (const file of groups.find(g => g.id === s.group)?.files || []) {
        if (!cards.has(file)) cards.set(file,s)
      }
    }
  }
  const links = new Map()
  for (const link of graph.links) {
    const a = cards.get(link.source), b = cards.get(link.target)
    if (!a || !b || a === b) continue
    const id = JSON.stringify([a.id,b.id])
    const code = isDependency(link)
    if (links.has(id) && !code) continue
    links.set(id, { id, type: 'arrow', from: a.id, to: b.id, color: code ? '#80cfbc' : '#bba6fc' })
  }
  return connect([...new Set(cards.values()), ...links.values()]).filter(s => s.type === 'arrow')
}

// Keep the first board readable. Start at the attached file, or at a hub,
// with up to three incoming and three outgoing neighbors on either side.
export function starterCards(graph, focus) {
  const edges = graph.links.filter(isDependency)
  const sources = new Map()
  for (const { source, target } of edges) {
    if (!sources.has(target)) sources.set(target,new Set())
    sources.get(target).add(source)
  }
  const busiest = [...sources].sort((a,b) => b[1].size-a[1].size)[0]
  const center = focus || busiest?.[0] || graph.links[0]?.source || graph.nodes[0]?.id
  if (!center) return []
  const left = [], right = [], seen = new Set([center])
  for (const { source, target } of [...edges,...graph.links]) {
    if (source !== center && target !== center) continue
    const incoming = target === center
    const side = incoming ? left : right
    const id = incoming ? source : target
    if (seen.has(id) || side.length === 3) continue
    side.push(id)
    seen.add(id)
  }
  const card = (file,x,y,color) => ({ file, x, y, color, type: 'card', id: crypto.randomUUID() })
  return [
    card(center,0,0,'#c0acfc'),
    ...left.map((file,i) => card(file,-392,(2*i-left.length+1)*88,'#8de2ca')),
    ...right.map((file,i) => card(file,392,(2*i-right.length+1)*88,'#f6ce83')),
  ]
}

export function placeCard(items, x, y) {
  const boxes = items.filter(s => s.type !== 'arrow').map(bounds)
  for (let r = 0; r <= 10; r++) {
    for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) {
      if (Math.max(Math.abs(j),Math.abs(i)) !== r) continue
      const a = x+i*306, b = y+j*148
      if (!boxes.some(p => a < p.x+p.w+12 && a+258 > p.x && b < p.y+p.h+12 && b+106 > p.y)) {
        return { x:a, y:b }
      }
    }
  }
  return { x,y }
}
