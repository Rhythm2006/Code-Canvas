// Only the SVG is paged. The inspector, search, architecture and impact
// analysis retain the complete scan, including links across page boundaries.
export const pageSize = 160
export const edgeLimit = 720

// Large maps share a page-local coordinate space. A stable serpentine
// ordering keeps consecutive siblings close, including across row breaks.
export function pagePoint(index) {
  const row = Math.floor(index / 16)
  const col = index % 16
  return { x: 108 * ((row % 2 ? 15 - col : col) - 7.5), y: 100 * (row - 4.5) }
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
        visible.push(selected)
        ids.add(selection)
      }
    }
    edges = links.filter(l => ids.has(l.source) && ids.has(l.target))
  }
  if (compact || visible.length > pageSize) {
    visible = visible.map((n, i) => pins?.has(n.id) ? n : { ...n, ...pagePoint(i) })
  }
  const clipped = Math.max(0, edges.length - edgeLimit)
  if (clipped) {
    const incident = l => l.source === selection || l.target === selection
    edges = selection
      ? [...edges.filter(incident), ...edges.filter(l => !incident(l))].slice(0, edgeLimit)
      : edges.slice(0, edgeLimit)
  }
  return { nodes: visible, links: edges, index, pages, clipped }
}
