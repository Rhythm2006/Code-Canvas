import { terms } from './retrieval.mjs'

function matches(key, words) {
  return key.toLowerCase().split(/[./-]/).some(t => words.has(t))
}

// These are bounded observations about syntax in the reviewed selection.
// A name match on its own cannot establish a setting or a runtime result.
export function sourceAnswer(question,refs) {
  const words = terms(question)
  const records = refs.filter(ref => ref.claim)
  const trace = records.filter(r => r.kind === 'trace')
  const links = records.filter(r => r.kind === 'link')
  const query = question.toLowerCase()
  const direct = /\bre-exports?\b/.test(query) ? 're-export' : /\bimports?\b/.test(query) ? 'import' : null
  const literals = records.filter(r => r.kind === 'literal' && matches(r.key.split('.').at(-1),words))
  const identifiers = new Set(question.match(/[A-Za-z_$][\w$]*/g))
  const candidates = records.filter(r => r.kind === 'symbol' && matches(r.key,words))
  // Prefer exact case for each identifier independently (Chalk vs chalk).
  const exact = new Set(candidates.filter(r => identifiers.has(r.key)).map(r => r.key.toLowerCase()))
  const declarations = candidates.filter(r => identifiers.has(r.key) || !exact.has(r.key.toLowerCase()))
  const calls = records.filter(r => r.kind === 'call' && matches(r.key,words))
  const location = /\b(where|declare[ds]?|defined?|defines|exports?|definition|declaration|line)\b/i.test(question)
  const relation = /\b(imports?|imported|depends?|dependencies|links?|connections?|requires?|re-exports?)\b/i.test(question)
  const behavior = /\b(how|why|runs?|execute[ds]?|runtime|reach|browser|when|always|will|happens?)\b/i.test(question)
  // A symbol or literal with the same name cannot answer a live measurement.
  if (/\b(right now|in production|at runtime|in the running (?:app|process)|live (?:value|traffic|latency|state)|actual (?:latency|throughput|memory usage)|how (?:often|many times) (?:does|did|is|was))\b/i.test(question)) {
    return { hits:[], limited:false, caveat:'Unknown from this selection. Saved source cannot establish live values or execution counts. Check runtime logs or a debugger.' }
  }
  let relevant = []
  if (!question.trim()) relevant = [...trace,...links]
  else if (relation) relevant = links.filter(l => (!direct || direct === l.edgeKind) && matches(l.key,words))
  else if (location && !behavior) relevant = [...declarations,...literals]
  else relevant = [...literals,...calls,...(trace.some(r => matches(r.key,words)) ? trace : []),...(behavior ? declarations : [])]
  const hits = relevant.slice(0,10)
  const caveat = !hits.length
    ? 'Unknown from this selection. Add the defining file or enable its excerpt to look for matching code.'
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
