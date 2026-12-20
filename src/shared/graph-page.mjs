// Only the SVG is paged. The inspector, search, architecture and impact
// analysis retain the complete scan, including links across page boundaries.
export const pageSize = 160
export const edgeLimit = 720

// Keep a stable, page-local spiral. Straight import chains would overlap
// on a grid, hiding the shorter edges and their inspection targets.
export function pagePoint(index) {
  const angle = index * Math.PI * (3 - Math.sqrt(5))
  const radius = 70 * Math.sqrt(index)
  return { x: 1.4 * radius * Math.cos(angle), y: radius * Math.sin(angle) }
}

function compactPositions(nodes, selection, pins) {
  const center = nodes.find(n => n.id === selection)
  const origin = center && pins?.has(selection) ? center : { x: 0, y: 0 }
  let next = 0
  return nodes.map(n => {
    if (n === center) return { ...n, x: origin.x, y: origin.y }
    const i = next++
    if (pins?.has(n.id)) return n
    // A small focus neighborhood should show distinct spokes at a glance.
    const angle = 2 * Math.PI * i / Math.max(1, nodes.length - 1)
    const offset = center && nodes.length <= 13
      ? { x: 210 * Math.cos(angle), y: 155 * Math.sin(angle) }
      : pagePoint(center ? i + 1 : i)
    return { ...n, x: origin.x + offset.x, y: origin.y + offset.y }
  })
}

export function graphPage(nodes, links, page, selection, pins, compact = false) {
  const pages = Math.max(1, Math.ceil(nodes.length / pageSize))
  const index = Math.max(0, Math.min(pages - 1, page))
  const start = index * pageSize
  let visible = nodes
  let edges = links
  if (pages > 1) {
    visible = nodes.slice(start, start + pageSize)
    const ids = new Set(visible.map(n => n.id))
    // Keep the selected hub on subsequent pages of a large focus view.
    if (selection && !ids.has(selection)) {
      const selected = nodes.find(n => n.id === selection)
      if (selected) {
        compact = true
        visible.push(selected)
        ids.add(selection)
      }
    }
    edges = links.filter(l => ids.has(l.source) && ids.has(l.target))
  }
  if (compact) visible = compactPositions(visible, selection, pins)
  const clipped = Math.max(0, edges.length - edgeLimit)
  if (clipped) {
    const incident = l => l.source === selection || l.target === selection
    edges = selection
      ? [...edges.filter(incident), ...edges.filter(l => !incident(l))].slice(0, edgeLimit)
      : edges.slice(0, edgeLimit)
  }
  return { nodes: visible, links: edges, index, pages, clipped }
}
