import { isDependency } from './impact.mjs'
import { fileRole } from '../../../shared/file-role.mjs'

const key = (...parts) => JSON.stringify(parts)
const at = r => r.startLineNumber + ':' + r.startColumn
const leaf = id => id.split('/').pop()
const normalize = text => text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu,'')
const ignored = new Set('a an the is are in how does do what where can i find show me this work works flow for of handled implementation defined'.split(' '))

// Calls and file dependencies are separate graphs. A file-level edge can
// never complete a missing step in a function trace.
export function featureIndex(graph) {
  const bodies = new Set()
  const nodes = new Map(), exports = new Map(), imports = new Map(), methods = new Map()
  const facts = graph.features?.files || {}
  function add(file, name, kind, range, container) {
    const id = key(file,range ? at(range) : '')
    const display = container ? container + '.' + name : name
    const item = { id, file, name, kind, display, range, outgoing:[], incoming:[], unresolved:[],
      support:fileRole(file) !== 'Source', term:normalize(name), text:normalize(display + ' ' + file) }
    nodes.set(id,item)
    return item
  }
  function unique(table, id, entry) {
    table.set(id,table.has(id) ? null : entry)
  }
  for (const { id:file } of graph.nodes) {
    add(file,leaf(file),'file')
    for (const item of facts[file]?.items || []) {
      const node = add(file,item.name,item.kind,item.range,item.container)
      if (item.kind === 'function' && !item.mutable) bodies.add(node.id)
      if (item.receiver) unique(methods,key(file,item.receiver,item.name),node)
      if (item.defaultMember) unique(exports,key(file,'default',item.name),{ node })
      if (item.anonymousDefault) unique(exports,key(file,'default',null),{ node })
    }
    for (const symbol of graph.symbols?.[file] || []) {
      const id = key(file,at(symbol.range))
      // Only a function with an indexed body may receive a call edge.
      const node = nodes.get(id)
      if (!node) add(file,symbol.name,symbol.kind,symbol.range)
      else if (bodies.has(node.id)) {
        for (const name of symbol.exportNames) unique(exports,key(file,name,null),{ node })
      }
    }
  }
  function connect(from,to,verb,range,hops = [],inferred = false) {
    const edge = { from:from.id, to:to.id, verb, range, hops, inferred }
    from.outgoing.push(edge)
    to.incoming.push(edge)
  }
  for (const link of graph.links) {
    if (!isDependency(link)) continue
    const { source, target } = link
    const range = link.occurrences?.find(r => !r.typeOnly)
    connect(nodes.get(key(source,'')),nodes.get(key(target,'')),link.kind,range)
    for (const r of link.occurrences || []) {
      if (r.typeOnly) continue
      const hop = { file:source, target, range:r }
      if (link.kind === 'import') imports.set(key(source,at(r)),hop)
      if (link.kind === 're-export') for (const b of r.bindings || []) {
        if (b.exported) unique(exports,key(source,b.exported,null),{ hop, name:b.name })
      }
    }
  }
  function resolve(file, target, hops) {
    if (!target) return
    if (target.local) {
      if (target.field) return methods.get(key(file,target.local,target.field))
      const node = nodes.get(key(file,target.local))
      return bodies.has(node?.id) ? node : null
    }
    let hop = imports.get(key(file,target.from)), name = target.name
    while (hop && hops.length < 24) {
      hops.push(hop)
      const found = exports.get(key(hop.target,name,target.field || null))
      if (!found) return
      if (found.node) return found.node
      hop = found.hop
      name = found.name
    }
  }
  for (const [file, data] of Object.entries(facts)) {
    for (const call of data.calls) {
      const owner = call.owner && nodes.get(key(file,call.owner))
      const hops = []
      const target = resolve(file,call.target,hops)
      if (owner && target) {
        const inferred = !!call.target.field
        connect(owner,target,call.name + '()',call.range,hops,inferred)
      } else if (owner) owner.unresolved.push(call)
      // Calls remain searchable even if the receiver is computed.
      const site = add(file,call.name,'call site',call.range)
      if (owner) site.owner = owner.id
    }
  }
  return nodes
}

export function searchFeatures(index, query, support = false, filter) {
  const tokens = query.toLowerCase().match(/[\p{L}\p{N}]+/gu) || []
  const terms = tokens.filter(t => !ignored.has(t))
  if (!terms.length) terms.push(...tokens)
  if (!terms.length) return []
  const exact = terms.join('')
  const results = []
  for (const node of index.values()) {
    if ((!support && node.support) || (filter && !filter(node))) continue
    if (!terms.every(term => node.text.includes(term))) continue
    let score = node.term === exact ? 120 : normalize(node.display) === exact ? 110 :
      node.term.includes(exact) ? 75 : terms.every(t => node.term.includes(t)) ? 60 : 10
    if (node.support) score -= 35
    if (node.kind === 'call site') score -= 30
    else if (node.kind === 'file') score += score === 10 ? 18 : 0
    else if (node.kind === 'function' || node.kind === 'method') score += 12
    if (node.term !== exact && (node.term.startsWith(exact) || node.term.endsWith(exact))) score += 5
    if (node.name.startsWith('_')) score -= 4
    score += Math.min(node.incoming.length, 4)
    results.push({ node, score })
  }
  return results.sort((a,b) => b.score-a.score || a.node.file.localeCompare(b.node.file) ||
    (a.node.range?.startLineNumber || 0) - (b.node.range?.startLineNumber || 0)).map(r => r.node)
}

// One shortest path per reachable destination. Cycles never repeat a node.
export function routesFrom(index, start, support = false) {
  const depths = new Map([[start,0]]), parents = new Map()
  for (const [id, depth] of depths) {
    if (depth === 12) continue
    for (const edge of index.get(id)?.outgoing || []) {
      if (depths.has(edge.to) || (!support && index.get(edge.to).support)) continue
      depths.set(edge.to,depth+1)
      parents.set(edge.to,edge)
    }
  }
  function path(end) {
    const result = []
    while (parents.has(end)) {
      const edge = parents.get(end)
      result.unshift(edge)
      end = edge.from
    }
    return result
  }
  return { depths, path }
}

// Include only the reviewed route, never the search text or other matches.
export function traceEvidence(index, path) {
  return path.map(edge => {
    const from = index.get(edge.from), to = index.get(edge.to)
    const claim = from.kind === 'file' ? from.file + ' · ' + edge.verb + ' → ' + to.file :
      from.display + ' contains ' + edge.verb + ' → ' + to.display + ' in ' + to.file +
      (edge.inferred ? ' (inferred method target)' : '')
    return { file:from.file, target:to.file, range:edge.range, via:edge.hops.map(h => h.file),
      key:from.display + '.' + to.display, claim }
  })
}
