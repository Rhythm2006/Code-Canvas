// Follow explicitly named imports and re-exports only. A consumer may rename
// a binding more than once, including in a cycle of barrel modules.
export function symbolConnections(graph, file, symbol) {
  const notes = []
  const imports = []
  const byTarget = new Map()
  const key = (id, name) => JSON.stringify([id, name])
  const unique = graph.symbols[file]?.filter(s => s.name === symbol.name).length === 1
  for (const link of graph.links) {
    if (unique && link.kind === 'reference' && link.target === file && link.anchors?.includes(symbol.name)) {
      notes.push(link.source)
    }
    for (const range of link.occurrences || []) {
      for (const binding of range.bindings || []) {
        const id = key(link.target, binding.name)
        if (!byTarget.has(id)) byTarget.set(id, [])
        byTarget.get(id).push({ file: link.source, target: link.target, range, binding })
      }
    }
  }
  const pending = new Set(symbol.exportNames.map(name => key(file, name)))
  for (const id of pending) {
    for (const match of byTarget.get(id) || []) {
      imports.push(match)
      if (match.binding.exported) pending.add(key(match.file, match.binding.exported))
    }
  }
  return { imports, notes, unique }
}
