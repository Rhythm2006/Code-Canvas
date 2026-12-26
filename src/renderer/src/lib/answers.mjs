import { isDependency } from './impact.mjs'
import { terms } from './retrieval.mjs'

function matches(key, words) {
  return key.toLowerCase().split(/[./-]/).some(t => words.has(t))
}

// A path in a question scopes the evidence. Never turn a suffix such as
// ".ts" into a search term or silently substitute a similarly named file.
const pathPattern = /(?:\.\/)?[\w@.$/-]+\.(?:[cm]?[jt]sx?|py|go|rs|java|vue|svelte|css|json|html|md|rb|php|cpp|c|h)\b/gi
function scopeQuestion(question, refs) {
  const files = new Set(refs.map(r => r.file))
  const mentions = []
  const text = question.replaceAll('\\','/').replace(pathPattern,(token,index) => {
    const path = token.replace(/^\.\//,'')
    const options = (token.startsWith('./') || path.includes('/')) && files.has(path)
      ? [path] : [...files].filter(f => f === path || f.endsWith('/'+path))
    mentions.push({ index, options })
    return ' '.repeat(token.length)
  })
  return { mentions, text }
}

function related(links, text, mentions, verb) {
  const passive = /imported|re-exported|required/.test(verb[0])
  const kind = verb[0].startsWith('re-export') ? 're-export' :
    verb[0].startsWith('import') ? 'import' : verb[0].startsWith('require') ? 'require' : null
  const dependency = /^depends?$/.test(verb[0])
  const directed = kind || dependency
  const before = text.slice(0,verb.index)
  const after = text.slice(verb.index + verb[0].length)
  const object = passive ? before : after
  const subject = passive ? after : before
  const sourceNames = terms(subject.replace(/\b(directly|do|did|module|modules|also|any)\b/g,''))
  const sourceNamed = mentions.some(m => (m.index < verb.index) !== passive)
  const names = terms(object.replace(/\b(types?|directly|module|modules?|other|into|between)\b/g,''))
  const targetNamed = mentions.some(m => (m.index > verb.index) !== passive)
  return links.filter(link => {
    if (kind && kind !== link.edgeKind) return false
    if (dependency && !isDependency({ kind:link.edgeKind, typeOnly:link.typeOnly })) return false
    if (directed && !sourceNamed && sourceNames.size) {
      const stem = link.file.split('/').at(-1).replace(/\.[^.]+$/,'').toLowerCase()
      if (!sourceNames.has(stem) && !(stem.includes('-') && subject.includes(stem))) return false
    }
    if (/\btypes? only\b/.test(object) && !link.typeOnly) return false
    for (const {index,options} of mentions) {
      const endpoint = (index > verb.index) !== passive ? link.target : link.file
      if (directed ? !options.includes(endpoint) :
        !options.includes(link.file) && !options.includes(link.target)) return false
    }
    if (!directed) return mentions.length || matches(link.key,names)
    if (!names.size) return mentions.length > 0 || sourceNames.size > 0
    // A target path or an imported binding can identify the dependency.
    // The importer's name on its own is never evidence of what it imports.
    if (link.bindings.some(name => names.has(name.toLowerCase()))) return true
    if (targetNamed) return false
    return link.target.replace(/\.[^.]+$/,'').toLowerCase().split('/').some(part =>
        names.has(part) || (part.includes('-') && object.includes(part)))
  })
}

function conflicting(records) {
  const seen = new Set()
  for (const r of records) {
    if (r.kind !== 'literal' && r.kind !== 'symbol') continue
    const key = r.kind + ':' + r.key.split('.').at(-1)
    if (seen.has(key)) return true
    seen.add(key)
  }
  return false
}

// These are bounded observations about syntax in the reviewed selection.
// A name match on its own cannot establish a setting or a runtime result.
export function sourceAnswer(question,refs) {
  const { mentions, text } = scopeQuestion(question,refs)
  const query = text.toLowerCase()
  const words = terms(text)
  const relation = /\b(re-export(?:s|ed)?|import(?:s|ed)?|depends?|dependencies|links?|connections?|require(?:s|d)?)\b/.exec(query)
  const records = refs.filter(ref => ref.claim &&
    (relation || !mentions.length || mentions.some(m => m.options.includes(ref.file))))
  const trace = records.filter(r => r.kind === 'trace')
  const links = records.filter(r => r.kind === 'link')
  const literals = records.filter(r => r.kind === 'literal' && matches(r.key.split('.').at(-1),words))
  const identifiers = new Set(text.match(/[A-Za-z_$][\w$]*/g))
  const candidates = records.filter(r => r.kind === 'symbol' && matches(r.key,words))
  // Prefer exact case for each identifier independently (Chalk vs chalk).
  const exact = new Set(candidates.filter(r => identifiers.has(r.key)).map(r => r.key.toLowerCase()))
  const declarations = candidates.filter(r => identifiers.has(r.key) || !exact.has(r.key.toLowerCase()))
  const calls = records.filter(r => r.kind === 'call' && matches(r.key,words))
  const location = /\b(where|declare[ds]?|defined?|defines|exports?|definition|declaration|line)\b/i.test(question)
  const behavior = /\b(how|why|runs?|execute[ds]?|runtime|reach|browser|when|always|will|happens?)\b/i.test(question)
  // A symbol or literal with the same name cannot answer a live measurement.
  if (/\b(right now|in production|at runtime|in the running (?:app|process)|live (?:value|traffic|latency|state)|actual (?:latency|throughput|memory usage)|how (?:often|many times) (?:does|did|is|was))\b/i.test(question)) {
    return { hits:[], limited:false, caveat:'Unknown from this selection. Saved source cannot establish live values or execution counts. Check runtime logs or a debugger.' }
  }
  let relevant = []
  if (!question.trim()) relevant = [...trace,...links]
  else if (relation) relevant = related(links,query,mentions,relation)
  else if (location && !behavior) relevant = [...declarations,...literals]
  else relevant = [...literals,...calls,...(trace.some(r => matches(r.key,words)) ? trace : []),...(behavior ? declarations : [])]
  if (mentions.some(m => !m.options.length)) return { hits:[],limited:false,
    caveat:'Unknown from this selection. Select the named file and check its project path.' }
  const hits = relevant.slice(0,10)
  if (mentions.some(m => m.options.length > 1) || conflicting(relevant)) {
    return { hits,limited:hits.length<relevant.length,ambiguous:true,
      caveat:'Ambiguous reference. Specify the full project path or narrow the selected files. Check each candidate at its cited line.' }
  }
  const caveat = !hits.length
    ? relation ? 'Unknown from this selection. No matching direct connection was found. Check both paths and the direction.'
      : 'Unknown from this selection. Add the defining file or enable its excerpt to look for matching code.'
    : relation ? 'Only direct connections in the selected files are shown. Imports cannot prove execution.'
    : behavior || calls.length || trace.length
      ? 'Runtime behavior is unknown. These are static matches. Check conditions and overrides before inferring execution order.'
      : 'Only the selected files are covered. Later assignments and overrides may change a value.'
  return { hits,caveat, limited:hits.length<relevant.length }
}

const normalize = text => text.trim().replace(/^[-*]\s+/, '').replace(/[.]$/, '').trim()

// Do not mark paraphrases as verified just because they mention a valid ID.
// Only a complete match against a generated, cited observation earns a match.
export function checkAnswer(text,refs) {
  const sources = new Map(refs.map(r => [r.label,r]))
  return text.split(/\r?\n/).filter(line => line.trim()).map(line => {
    const labels = Array.from(line.matchAll(/\[(S\d+)\]/g), m => m[1])
    const unknown = labels.filter(label => !sources.has(label))
    const content = normalize(line.replace(/\[S\d+\]/g,''))
    let status = 'review'
    if (unknown.length) status = 'invalid'
    else if (!labels.length) status = /^unknown[.!]?$/i.test(content) ? 'unknown' : 'uncited'
    else if (labels.length === 1 && /\s\[S\d+\]\.?\s*$/.test(line) &&
        sources.get(labels[0]).claim === content) status = 'matched'
    return { line, status, unknown }
  })
}
