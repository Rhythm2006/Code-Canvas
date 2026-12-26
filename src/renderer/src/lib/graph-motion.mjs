import { edgeOffsets, edgePath, fitGraph, visibleLabels, zoomAt } from './graph-geometry.mjs'

import { pageSize } from '../../../shared/graph-page.mjs'

const mix = (a, b, t) => t === 1 ? b : a + (b - a) * t

// React owns the graph and inspector. This controller owns just the mounted
// SVG's geometry. Pointer and wheel events coalesce into a single paint.
export function graphMotion(svg, camera) {
  const world = svg.querySelector('.graph-world')
  const layer = svg.parentElement
  const viewport = layer.parentElement
  let rendered, fileLines, dense = false
  function commitView() {
    // Always release the temporary compositor transform, even for a
    // reciprocal zoom that ends at the original camera coordinates.
    if (layer.style.transform) layer.style.transform = ''
    const { x, y, k } = view
    if (rendered && rendered.x === x && rendered.y === y && rendered.k === k) return
    world.setAttribute('transform', 'translate(' + x + ' ' + y + ') scale(' + k + ')')
    rendered = view
  }
  const reduced = matchMedia('(prefers-reduced-motion: reduce)')
  let points = new Map(), edges = [], ranked = []
  let model, view, target, motion, drag, hovered, highlighted
  let frame = 0, previous = 0, labelLevel = 0
  const schedule = () => {
    if (!frame) {
      svg.toggleAttribute('data-moving', true)
      frame = requestAnimationFrame(paint)
    }
  }

  function fit() {
    camera.current = null
    target = fitGraph(model.nodes, svg.clientWidth, svg.clientHeight)
    schedule()
  }

  function zoom(factor, x = svg.clientWidth / 2, y = svg.clientHeight / 2) {
    if (drag || !target) return
    camera.current = target = zoomAt(target, factor, x, y)
    schedule()
  }

  function wheel(e) {
    e.preventDefault()
    const box = viewport.getBoundingClientRect()
    const delta = e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? box.height : 1)
    zoom(Math.exp(-delta * (e.ctrlKey ? .009 : .002)), e.clientX - box.left, e.clientY - box.top)
  }

  function highlight(id) {
    const focus = id || (model.impact ? null : model.selection)
    if (focus === highlighted) return
    const lastCenter = points.get(highlighted)
    const center = points.get(focus)
    highlighted = focus
    world.classList.toggle('has-focus', !!center)
    function mark(node, active) {
      if (!node) return
      node.el.classList.toggle('is-center', active)
      for (const other of node.neighbors) other.el.classList.toggle('is-near', active)
      for (const edge of node.edges) edge.el.classList.toggle('is-near', active)
    }
    mark(lastCenter, false)
    mark(center, true)
    labelLevel = 0
    schedule()
  }

  function hover(id) {
    if (drag) return
    hovered = id
    highlight(id)
  }

  function update(next) {
    if (model && model.mapPage !== next.mapPage) camera.current = null
    const first = !points.size && next.nodes.length
    // A page and a local focus have different coordinate spaces. Fit the
    // new space once instead of animating every path between unrelated layouts.
    const switchSpace = model && next.allNodes?.length > pageSize && model.filtered !== next.filtered
    const old = points
    const oldModel = model
    model = next
    // Don't replace the moving objects during search, selection or inspector edits.
    if (first || next.nodes !== oldModel?.nodes || next.links !== oldModel?.links) {
      drag = null
      svg.classList.remove('is-dragging')
      const elements = world.querySelectorAll('[data-node]')
      points = new Map(next.nodes.map((n, i) => [n.id, {
        ...n, el: elements[i], neighbors: new Set(), edges: [], homeX: n.x, homeY: n.y,
      }]))
      ranked = [...points.values()].sort((a, b) => b.r - a.r)
      const paths = world.querySelectorAll('.graph-edge')
      const offsets = edgeOffsets(next.links)
      edges = next.links.map((l, i) => {
        const a = points.get(l.source), b = points.get(l.target)
        const el = paths[i]
        const edge = { a, b, el, hit: el.querySelector('.edge-hit'), line: el.querySelector('.edge-line'), offset: offsets[i] }
        a.neighbors.add(b)
        b.neighbors.add(a)
        a.edges.push(edge)
        b.edges.push(edge)
        return edge
      })
      motion = null
      // Thousands of SVG path mutations per frame can stall input. Dense
      // views go straight to the final layout and retain eased camera motion.
      // The page ceiling is 160 files and 720 edges. Switch off per-path
      // transitions before a busy page overwhelms the compositor.
      dense = points.size + 2 * edges.length > 600
      svg.toggleAttribute('data-dense', dense)
      fileLines = dense ? world.querySelector('.graph-file-lines') : null
      const animate = !switchSpace && !reduced.matches && !dense
      if (animate && first && !camera.current && next.frames?.length && !next.filtered) {
        motion = { start: performance.now(), duration: 850, frames: next.frames }
      } else if (animate && next.nodes.some(n => {
        const p = old.get(n.id)
        return p && (p.x !== n.x || p.y !== n.y)
      })) {
        motion = { start: performance.now(), duration: 380, old }
      }
      labelLevel = 0
      // React reuses the SVG elements, including transient hover styles.
      for (const p of old.values()) p.el.classList.remove('is-center', 'is-near')
      for (const edge of edges) edge.el.classList.remove('is-near')
      highlighted = undefined
      if (!points.has(hovered)) hovered = null
      if (motion) animateLayout(motion.start)
      else drawGeometry(points.values(), edges, switchSpace && dense)
    }
    highlight(hovered)
    if (!camera.current) fit()
    else {
      target = camera.current
      // Keep a selected file in view when the inspector takes some width.
      const selected = points.get(next.selection)
      if (selected && next.selection !== oldModel?.selection && !first) {
        const x = selected.x * target.k + target.x
        const y = selected.y * target.k + target.y
        const shift = (v, span) => {
          const margin = Math.min(140, span / 2)
          return Math.max(margin, Math.min(v, span - margin)) - v
        }
        target = camera.current = { k: target.k,
          x: target.x + shift(x, svg.clientWidth), y: target.y + shift(y, svg.clientHeight) }
      }
    }
    if (!view || first || switchSpace) {
      view = target
      // Set the first camera before the browser can paint at the origin.
      commitView()
    }
    schedule()
  }

  // Returning from Focus reattaches the previous SVG page. Leave matching
  // geometry in place, but still apply edits and any changed pin positions.
  // During dragging and animation skip the comparison entirely.
  function drawGeometry(moved, changed, retained = false) {
    for (const p of moved) {
      const transform = 'translate(' + p.x + ' ' + p.y + ')'
      if (!retained || p.el.getAttribute('transform') !== transform) p.el.setAttribute('transform', transform)
    }
    for (const e of changed) {
      const d = edgePath(e.a, e.b, e.offset)
      e.path = d
      if (!retained || e.hit.getAttribute('d') !== d) e.hit.setAttribute('d', d)
      if (!retained || e.line.getAttribute('d') !== d) e.line.setAttribute('d', d)
    }
    // Draw the ordinary strokes in one pass, retaining the individual hit
    // paths and keyboard controls. Each subpath starts with an absolute M.
    // During a drag, unchanged edges keep their last computed geometry.
    if (fileLines) {
      let path = ''
      for (let i = 0; i < edges.length; i++) {
        const link = model.links[i]
        if (link.kind !== 'manual' && !link.typeOnly) path += edges[i].path
      }
      if (fileLines.getAttribute('d') !== path) fileLines.setAttribute('d', path)
    }
  }

  function animateLayout(now) {
    const t = reduced.matches ? 1 : Math.min(1, Math.max(0, (now - motion.start) / motion.duration))
    const { frames, old } = motion
    const segment = frames ? t * frames.length : 0
    const index = Math.floor(segment)
    const f = frames ? segment - index : 1 - (1 - t) ** 3
    const a = frames?.[index], b = frames?.[index + 1]
    let i = 0
    for (const p of points.values()) {
      const from = old?.get(p.id)
      p.x = mix(a?.[i] ?? from?.x ?? p.homeX, b?.[i] ?? p.homeX, f)
      p.y = mix(a?.[i + 1] ?? from?.y ?? p.homeY, b?.[i + 1] ?? p.homeY, f)
      i += 2
    }
    drawGeometry(points.values(), edges)
    if (t >= 1) {
      motion = null
      labelLevel = 0
    }
  }

  function paint(now) {
    frame = 0
    const dt = Math.min(250, Math.max(1, now - previous || 16))
    previous = now
    if (motion) animateLayout(now)
    if (drag?.moved && drag.node) drawDrag()
    const close = Math.abs(target.x - view.x) + Math.abs(target.y - view.y) +
      Math.abs(target.k - view.k) * 1000 < .2
    if (close || reduced.matches || drag) view = target
    else {
      const ease = 1 - Math.exp(-dt / 65)
      view = { x: mix(view.x, target.x, ease), y: mix(view.y, target.y, ease), k: mix(view.k, target.k, ease) }
    }
    // Reuse the compositor layer during dense camera motion. The fixed
    // viewport keeps pointer coordinates independent of temporary scaling.
    // Always finish on native SVG geometry, including after a cancelled drag.
    const { x, y, k } = view
    if (dense && rendered && !motion && !reduced.matches &&
        (view !== target || (drag?.moved && !drag.node))) {
      const scale = k / rendered.k
      const dx = x - rendered.x * scale
      const dy = y - rendered.y * scale
      layer.style.transform = 'translate3d(' + dx + 'px,' + dy + 'px,0) scale(' + scale + ')'
      if (view !== target) schedule()
      return
    }
    commitView()
    // Recalculate text placement only when crossing a zoom band.
    const level = 2 ** (Math.round(Math.log2(k) * 6) / 6)
    if (labelLevel !== level) {
      labelLevel = level
      const size = Math.max(10, Math.min(17, 13 * level ** .26))
      world.style.setProperty('--label-size', size / level + 'px')
      world.style.setProperty('--label-opacity', Math.min(1, Math.max(0, (level - .16) / .27)))
      world.style.setProperty('--dot-extra', Math.max(0, 2.8 * (1 - level)) + 'px')
      world.style.setProperty('--line-weight', Math.min(1, Math.max(.25, level * 1.6)))
      const center = points.get(highlighted)
      const ordered = center ? [center, ...center.neighbors, ...ranked.filter(p => p !== center && !center.neighbors.has(p))] : ranked
      const visible = visibleLabels(ordered, level, size)
      for (const p of ranked) p.el.classList.toggle('has-label', visible.has(p.id))
    }
    if (motion || view !== target) schedule()
    else svg.removeAttribute('data-moving')
  }

  function start(e) {
    if (e.button !== 0 || drag || !view || model.loading) return
    const node = points.get(e.target.closest('[data-node]')?.dataset.node)
    const edge = e.target.closest('.graph-edge')
    // Grab the displayed position, even in the middle of a zoom.
    if (view !== target) camera.current = target = view
    if (layer.style.transform) { commitView(); schedule() }
    drag = { pointer: e.pointerId, x: e.clientX, y: e.clientY, node, edge, view }
    svg.setPointerCapture(e.pointerId)
  }

  function move(e) {
    if (!drag || drag.pointer !== e.pointerId) return
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y
    if (!drag.moved && Math.hypot(dx, dy) < 4) return
    if (!drag.moved) {
      drag.moved = true
      svg.classList.add('is-dragging')
      if (drag.node) {
        motion = null
        highlight(drag.node.id)
        drag.origins = new Map([[drag.node, { x: drag.node.x, y: drag.node.y }]])
        if (!reduced.matches) {
          for (const p of drag.node.neighbors) {
            if (!model.pins.has(p.id)) drag.origins.set(p, { x: p.x, y: p.y })
          }
        }
        drag.edges = new Set([...drag.origins.keys()].flatMap(p => p.edges))
      }
    }
    drag.dx = dx / drag.view.k
    drag.dy = dy / drag.view.k
    camera.current = target = drag.node ? drag.view : { ...drag.view, x: drag.view.x + dx, y: drag.view.y + dy }
    schedule()
  }

  function drawDrag() {
    for (const [p, from] of drag.origins) {
      // Let adjacent unpinned files follow gently without changing their pins.
      const pull = p === drag.node ? 1 : .22 / (1 + Math.hypot(drag.dx, drag.dy) / 260)
      p.x = from.x + drag.dx * pull
      p.y = from.y + drag.dy * pull
    }
    drawGeometry(drag.origins.keys(), drag.edges)
  }

  function end(e, cancel = false) {
    if (!drag || e.pointerId !== drag.pointer) return
    const { node, edge, moved } = drag
    if (moved && node) drawDrag()
    drag = null
    svg.classList.remove('is-dragging')
    if (layer.style.transform) schedule()
    hover(null)
    if (moved && node) {
      if (!cancel) model.onMove(node.id, { x: node.x, y: node.y })
      else update({ ...model, nodes: [...model.nodes] })
    } else if (!cancel && !moved) {
      if (edge) model.onInspect(model.links[Number(edge.dataset.index)])
      else model.onSelect(node?.id || null)
    }
  }

  const observer = new ResizeObserver(() => {
    if (model && !camera.current) fit()
  })
  observer.observe(svg)
  viewport.addEventListener('wheel', wheel, { passive: false })
  return {
    update, zoom, fit, start, move, end, hover,
    dispose() {
      observer.disconnect()
      layer.style.transform = ''
      viewport.removeEventListener('wheel', wheel)
      cancelAnimationFrame(frame)
    },
  }
}
