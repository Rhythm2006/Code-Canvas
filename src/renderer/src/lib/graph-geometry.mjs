export const clampZoom = k => Math.max(0.035, Math.min(k, 4))

export function fitGraph(nodes, width, height) {
  if (!nodes.length) return { x: 0, y: 0, k: 1 }
  const xs = nodes.map(n => n.x)
  const ys = nodes.map(n => n.y)
  const left = Math.min(...xs), right = Math.max(...xs)
  const top = Math.min(...ys), bottom = Math.max(...ys)
  const k = clampZoom(Math.min(1.45, (width - 154) / (right - left || 1), (height - 128) / (bottom - top || 1)))
  return { k, x: (width - (left + right) * k) / 2, y: (height - (top + bottom) * k) / 2 }
}

// Keeping the same world point under the pointer also holds during a
// linear interpolation of the two transforms.
export function zoomAt(view, factor, x, y) {
  const k = clampZoom(view.k * factor)
  return { x: x - (x - view.x) * k / view.k, y: y - (y - view.y) * k / view.k, k }
}

export function nodeRadius(degree) {
  return 4.4 + Math.min(19, (Math.sqrt(degree + 1) - 1) * 2.25)
}

export function edgeOffsets(links) {
  const totals = new Map()
  const seen = new Map()
  const pair = (a, b) => a + '\0' + b
  for (const l of links) {
    const key = pair(l.source, l.target)
    totals.set(key, (totals.get(key) || 0) + 1)
  }
  return links.map(({ source, target }) => {
    const key = pair(source, target)
    const index = seen.get(key) || 0
    seen.set(key, index + 1)
    return totals.has(pair(target, source)) ? 22 + 34 * index : 34 * (index - (totals.get(key) - 1) / 2)
  })
}

// Lines meet the perimeter of both circles. Reciprocal and parallel
// connections have distinct curves and distinct pointer targets.
export function edgePath(a, b, offset) {
  const length = Math.hypot(b.x - a.x, b.y - a.y) || 1
  const x = (a.x + b.x) / 2 - (b.y - a.y) * offset / length
  const y = (a.y + b.y) / 2 + (b.x - a.x) * offset / length
  const start = Math.min(1, a.r / (Math.hypot(x - a.x, y - a.y) || 1))
  const end = Math.min(1, (b.r + 1) / (Math.hypot(x - b.x, y - b.y) || 1))
  return 'M' + (a.x + (x - a.x) * start) + ' ' + (a.y + (y - a.y) * start) +
    (offset ? 'Q' + x + ' ' + y + ' ' : 'L') + (b.x + (x - b.x) * end) + ' ' + (b.y + (y - b.y) * end)
}

// As the map gets denser, reserve space for hubs first. Use screen-space
// bins to keep collision checks local even for a thousand files.
export function visibleLabels(nodes, scale, size) {
  const bins = new Map()
  const visible = new Set()
  function cells(box) {
    const keys = []
    for (let col = Math.floor((box.x - box.w) / 96); col <= Math.floor((box.x + box.w) / 96); col++) {
      for (let row = Math.floor((box.y - box.h) / 32); row <= Math.floor((box.y + box.h) / 32); row++) {
        keys.push(col + '/' + row)
      }
    }
    return keys
  }
  function reserve(box, keys) {
    for (const key of keys) {
      if (!bins.has(key)) bins.set(key, [])
      bins.get(key).push(box)
    }
  }
  // A label can obscure a dot even when no other label is nearby.
  for (const n of nodes) {
    const r = n.r * scale
    const dot = { x: n.x * scale, y: n.y * scale, w: r, h: r }
    reserve(dot, cells(dot))
  }
  for (const n of nodes) {
    const label = {
      x: n.x * scale, y: (n.y + n.r) * scale + size * .9,
      w: n.label.length * size * .3 + 4, h: size * .6,
    }
    const keys = cells(label)
    const overlaps = box => Math.abs(box.y - label.y) < label.h + box.h &&
      Math.abs(box.x - label.x) < label.w + box.w
    if (keys.some(key => bins.get(key)?.some(overlaps))) continue
    visible.add(n.id)
    reserve(label, keys)
  }
  return visible
}
