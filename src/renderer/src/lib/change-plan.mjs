import { fileRole } from '../../../shared/file-role.mjs'
import { validateTasks } from '../../../shared/tasks.mjs'
import { analyzeImpact, isDependency } from './impact.mjs'
import { routesFrom, traceEvidence } from './features.mjs'

const skip = new Set(('a an the i we my our want would like need to please can could should help me how do does where what which this that for ' +
  'in on from into with and or of by is are be at when it as make add change modify fix improve update support implement new ' +
  'file files feature project code plan find show get set using use work works start handle handles handling default behavior').split(' '))
const alternatives = [
  ['authentication','auth','authenticate','login','signin','oauth'],
  ['logout','signout'], ['payment','pay','checkout'], ['registration','signup','register'],
  ['cancellation','cancel','abort'], ['retry','retries'], ['timeout','timeouts'],
]
const words = text => text.replace(/([a-z0-9])([A-Z])/g,'$1 $2').toLowerCase().match(/[\p{L}\p{N}]+/gu) || []
const base = file => file.split('/').at(-1)
export const location = n => n.file + (n.range ? ':' + n.range.startLineNumber : '')

function termsFor(goal) {
  const tokens = goal.replace(/\bsign[ -](in|out|up)\b/gi,'sign$1').toLowerCase().match(/[\p{L}\p{N}]+/gu) || []
  const fileAction = tokens.some(t => /^(?:(?:open|read)(?:s|ed|ing)?|(?:writ|sav|mov|renam|delet)(?:e|ed|es|ing))$/.test(t))
  return [...new Set(tokens.filter(t => t.length > 1 &&
    (!skip.has(t) || (fileAction && /^files?$/.test(t)))))].slice(0,12)
}

// Rank name evidence before path evidence. Never treat a synonym as an exact hit.
function match(node, terms) {
  const name = words(node.kind === 'file' ? node.name.replace(/\.[^.]+$/,'') : node.name)
  const path = words(node.file.replace(/\.[^.]+$/,''))
  const exact = name.join('')
  const hits = []
  let score = 0
  for (const term of terms) {
    let value = exact === term ? 90 : name.includes(term) ? 65 :
      term.length >= 4 && exact.includes(term) ? 40 : path.includes(term) ? 22 : 0
    const verb = term.match(/^(sav|mov|delet|renam|updat)(ed|ing)$/)
    const singular = verb ? verb[1]+'e' : term.length > 4 && term.endsWith('s') && !term.endsWith('ss') ? term.slice(0,-1) : null
    const variant = singular && (singular === exact || name.includes(singular)) ? singular : null
    const alias = !value && (variant || alternatives.find(group => group.includes(term))?.find(t =>
      t === exact || name.includes(t) || path.includes(t)))
    if (alias) value = variant ? (variant === exact ? 85 : 61) : (name.includes(alias) || alias === exact ? 44 : 14)
    if (!value) continue
    hits.push({ term, alias: alias || null })
    score += value
  }
  if (hits.length) {
    if (['function','method'].includes(node.kind)) score += 12
    if (node.kind === 'file') score -= 5
    if (node.kind === 'call site') score -= 15
    if (node.name.startsWith('_')) score -= 4
    score += Math.min(4,node.incoming.length)
  }
  return { node, score, hits }
}

export function findStarts(index, goal) {
  const terms = termsFor(goal)
  const ranked = []
  const imports = new Map()
  // A file importing a task module is a better lead for “save tasks” than
  // another equally named save function. Imports never create a match alone.
  if (terms.length > 1) for (const file of index.values()) {
    if (file.kind !== 'file' || !file.outgoing.length) continue
    const related = new Set()
    for (const link of file.outgoing) {
      for (const token of words(base(index.get(link.to).file).split('.')[0])) related.add(token)
    }
    imports.set(file.file,related)
  }
  if (terms.length) for (const node of index.values()) {
    if (node.support) continue
    const candidate = match(node,terms)
    if (!candidate.hits.length) continue
    const related = imports.get(node.file)
    if (related && ['function','method'].includes(node.kind)) {
      for (const term of terms) {
        if (related.has(term) && !candidate.hits.some(h => h.term === term)) candidate.score += 18
      }
    }
    // Bundles and copied translations often repeat the same property hundreds of times.
    if (/(?:^|\/)(?:locales?|translations?|i18n)\/|\.min\.[cm]?js$/i.test(node.file))
      candidate.score -= 65
    ranked.push(candidate)
  }
  // A request phrased as “from A to B” should start at A.
  const beforeTo = goal.toLowerCase().split(/\bto\b/)[0]
  if (terms.length > 1 && beforeTo.includes(terms[0]) && !beforeTo.includes(terms[1])) {
    for (const row of ranked) if (row.node.term === terms[0]) row.score += 55
  }
  ranked.sort((a,b) => b.score - a.score || a.node.file.localeCompare(b.node.file))
  // Give separate files a chance to appear before repeated references in one file.
  const files = new Set(), choices = [], rest = []
  for (const item of ranked) {
    if (files.has(item.node.file)) rest.push(item)
    else { choices.push(item); files.add(item.node.file) }
  }
  return { terms, choices: choices.concat(rest), missing:terms.filter(t => !ranked.some(r => r.hits.some(h => h.term === t && !h.alias))) }
}

function callPaths(index, node, terms) {
  if (node.kind === 'file') return []
  const start = node.owner ? index.get(node.owner) : node
  const routes = routesFrom(index,start.id)
  const options = []
  for (const [id, depth] of routes.depths) {
    if (!depth || depth > 6) continue
    const end = index.get(id)
    const path = routes.path(id)
    // At a call site only follow the particular invocation selected by the user.
    if (node.owner && path[0].range !== node.range) continue
    const score = match(end,terms).score + (end.file !== start.file ? 8 : 0) - depth
    options.push({ path, score })
  }
  if (!node.owner) for (const edge of start.incoming) {
    const caller = index.get(edge.from)
    if (!caller.support && caller !== start) options.push({ path:[edge], score:match(caller,terms).score - 2 })
  }
  return options.sort((a,b) => b.score-a.score).slice(0,24).map(o => o.path)
}

export function changePlan(graph, index, candidate, terms, route = 0) {
  const { node } = candidate
  const focus = node.file
  const paths = callPaths(index,node,terms)
  const calls = paths[route] || paths[0] || []
  const trace = traceEvidence(index,calls)
  const chain = calls.length ? [index.get(calls[0].from), ...calls.map(e => index.get(e.to))] : []
  const via = calls.flatMap(e => e.hops.map(h => h.file))
  const routeFiles = [...new Set([focus,...chain.map(n => n.file),...via])]
  const impact = analyzeImpact(focus,graph.links)
  const consumers = impact.consumers.filter(n => fileRole(n.id) === 'Source')
  const deps = graph.links.filter(isDependency)
  const named = new Set(deps.filter(l => l.target === focus && l.occurrences?.some(r =>
    !r.typeOnly && r.bindings?.some(b => b.name === node.name))).map(l => l.source))
  consumers.sort((a,b) => Number(named.has(b.id))-Number(named.has(a.id)) || a.hops-b.hops)
  const tests = []
  const names = new Set([node.term,base(focus).split('.')[0].toLowerCase()])
  for (const {id} of graph.nodes) {
    if (fileRole(id) !== 'Tests') continue
    const hops = impact.distance.get(id)
    const stem = base(id).split('.')[0].toLowerCase()
    const same = stem.length > 2 && stem !== 'index' && names.has(stem)
    if (hops || same) {
      const reason = named.has(id) ? 'imports ' + node.name : hops ? hops + (hops === 1 ? ' file link' : ' file links') : 'filename only'
      tests.push({id,hops,reason,score:(named.has(id) ? 4 : 0) + (same ? 2 : 0) + (hops ? 1 : 0)})
    }
  }
  tests.sort((a,b) => b.score-a.score || (a.hops || Infinity)-(b.hops || Infinity) || a.id.localeCompare(b.id))
  // Keep complete dependency paths together. Never draw an invented shortcut.
  const scope = new Set(routeFiles.slice(0,12))
  const addPath = id => {
    const next = new Set([...scope,...impact.pathToStart(id)])
    if (next.size <= 12) for (const file of next) scope.add(file)
  }
  for (const t of tests.slice(0,2)) if (t.hops) addPath(t.id)
  for (const c of consumers.slice(0,8)) addPath(c.id)
  const vicinity = Math.min(10,scope.size+2)
  for (const {source,target} of deps) {
    if (scope.size >= vicinity) break
    if (source === focus && fileRole(target) === 'Source') scope.add(target)
  }
  const links = deps.filter(l => scope.has(l.source) && scope.has(l.target))
  return { node, paths, calls, trace, chain, routeFiles, impact, consumers, tests,
    files:[...scope], links, groups:new Map([...scope].map(file => [file,null])) }
}

// Scenarios are prompts for review, never claims about what the source does.
function checks(goal) {
  if (/authenticat|login|sign[ -]?in|oauth/i.test(goal))
    return 'Try a successful sign-in, a cancelled sign-in and an expired session. Confirm rejected attempts leave the user signed out.'
  if (/timeout|time out/i.test(goal))
    return 'Compare a response just inside the timeout with one that exceeds it. Check both the default and an explicit override.'
  if (/cancel|abort/i.test(goal))
    return 'Cancel before starting, then cancel during the operation. Check that a later response cannot complete a cancelled action.'
  if (/retry|retries/i.test(goal))
    return 'Check the attempt count after a temporary failure, after recovery and when the retry limit is exhausted.'
  return 'Compare a valid input with a missing or invalid input. Verify the expected result and the error or fallback.'
}

export function suggestedTasks(plan, goal) {
  const {node,trace,routeFiles,consumers,tests,impact} = plan
  const focus = node.file
  const example = consumers[0]?.id
  const subject = node.display
  const origin = location(node)
  const tasks = []
  function step(key,title,detail,files) {
    tasks.push({key, title:title.slice(0,160), detail:detail.slice(0,3300), files:[...new Set(files)]})
  }
  step('review','Review ' + subject, 'Confirm the change belongs at ' + origin + '. ' +
    (trace.length ? 'Possible static path\n' + trace.map(t => location(t) + ' · ' + t.claim).join('\n') :
      'No resolved call path selected. Inspect the source and confirm the entry point.'),routeFiles)
  step('implement',goal,'Confirm the entry point at ' + origin + '. ' +
    (plan.calls.length ? 'Check how the change crosses ' + plan.calls[0].verb + ' at ' + location(trace[0]) +
      '. Update the related code only if its contract changes.' : 'Check how ' + subject + ' is defined and consumed before editing.') +
    ' Preserve existing behavior for other callers.',[focus,...routeFiles.slice(0,2)])
  if (example) step('impact','Check dependents of ' + base(focus),
    'Review these possible file dependencies. Confirm which workflows actually use the change.\n' +
    consumers.slice(0,3).map(c => impact.pathToStart(c.id).join(' → ')).join('\n'),
    [focus,...consumers.slice(0,3).map(c => c.id)])
  const test = tests[0]
  step('test','Test ' + subject, 'Check the requested behavior at ' + origin +
    '. ' + checks(goal) +
    (test ? '\nInspect ' + test.id + (test.hops ? ' (dependency path).' : ' (filename match only).') +
      ' Confirm coverage before relying on it.' : '\nNo linked or same-name test found. Add a regression case.') +
    (example ? '\nRecheck the previous behavior in ' + example + '.' : ''),
    [focus,...tests.slice(0,2).map(t => t.id),...(example ? [example] : [])])
  return tasks
}

// One workspace write for the entire selection. Connect only the retained steps.
export function appendPlan(existing, drafts, goal, node) {
  if (!drafts.length) throw new Error('Select a task to save.')
  const prefix = goal + '\nStarting point · ' + node.file + ' · ' + node.display + '\n'
  const next = [...existing]
  let previous
  for (const {title,detail,files} of drafts) {
    const description = prefix + detail
    if (existing.some(t => t.title === title.trim() && t.description === description))
      throw new Error('A matching task already exists. Uncheck it or review the Tasks board.')
    const id = crypto.randomUUID()
    next.push({id,title:title.trim(),description,files,priority:'Normal',status:'todo',requires:previous ? [previous] : []})
    previous = id
  }
  validateTasks(next,() => true)
  return next
}
