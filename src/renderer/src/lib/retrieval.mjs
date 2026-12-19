import { parse } from '@babel/parser'
import { checkSource, excerptFor } from '../../../shared/context.mjs'

// Only index files explicitly enabled in the panel. A source index never
// becomes part of the preview, the graph cache or a saved project.
const stop = new Set(('a an about all and are as at be by can cite claim claims code connection current ' +
  'default defined declare declared does each evidence exported file files find flag for from function get ' +
  'give how if in is it its let limit line missing name of on one only or please project say selected ' +
  'show simple source terms that the these this to under unknown unknowns use used using value what when ' +
  'where which who why will with words would').split(' '))

export function terms(question) {
  return new Set((question.toLowerCase().match(/[a-z_$][\w$]*/g) || []).filter(t => !stop.has(t)))
}

function literal(node) {
  if (!node) return
  if (node.type === 'NullLiteral') return 'null'
  if (['StringLiteral','NumericLiteral','BooleanLiteral'].includes(node.type)) return JSON.stringify(node.value)
  if (node.type === 'UnaryExpression' && node.operator === '-' && node.argument.type === 'NumericLiteral')
    return '-' + node.argument.value
  if (node.type === 'ArrayExpression' && node.elements.length <= 12 && node.elements.every(n => n?.type.endsWith('Literal'))) {
    const values = node.elements.map(literal)
    if (values.every(v => v !== undefined)) return '[' + values.join(', ') + ']'
  }
}

function name(node) {
  if (node?.type === 'Identifier') return node.name
  if (node?.type === 'MemberExpression' && !node.computed) {
    const base = name(node.object)
    if (base && node.property.type === 'Identifier') return base + '.' + node.property.name
  }
}

// Capture syntax, never evaluate a binding or assume that a call runs.
function statements(id,text) {
  if (!/\.[cm]?[jt]sx?$/i.test(id)) return []
  const plugins = []
  if (/\.[cm]?tsx?$/i.test(id)) plugins.push(['typescript', { dts: /\.d\.[cm]?ts$/i.test(id) }], 'decorators-legacy')
  if (!/\.[cm]?ts$/i.test(id)) plugins.push('jsx')
  const ast = parse(text,{ sourceType:'unambiguous', plugins, attachComment:false })
  const facts = []
  function add(node,kind,key,detail) {
    if (!key || !detail || detail.length > 170 || /[\r\n]|\[S\d+\]/.test(detail)) return
    facts.push({ kind,key,detail,line:node.loc.start.line,end:node.loc.end.line })
  }
  function visit(node,owner,binding) {
    if (!node?.type || facts.length >= 3000) return
    if (node.type === 'VariableDeclarator' || node.type === 'ObjectProperty' || node.type === 'AssignmentExpression') {
      const key = !node.computed && name(node.id || node.key || node.left)
      const value = node.init || node.value || node.right
      const field = node.type === 'ObjectProperty' && binding && key ? binding + '.' + key : key
      const result = literal(value)
      if (field && result !== undefined && (!node.operator || node.operator === '='))
        add(node,'literal',field,field + ' = ' + result)
      return visit(value,owner,field)
    }
    if (node.type === 'ObjectExpression') {
      for (const prop of node.properties) visit(prop,owner,binding)
      return
    }
    if (['TSAsExpression','TSSatisfiesExpression','TSNonNullExpression'].includes(node.type))
      return visit(node.expression,owner,binding)
    if (['FunctionExpression','FunctionDeclaration','ArrowFunctionExpression','ObjectMethod','ClassMethod'].includes(node.type))
      owner = name(node.id) || (!node.computed && name(node.key)) || binding
    if (node.type === 'CallExpression' || node.type === 'NewExpression') {
      const target = name(node.callee) || (node.callee.type === 'MemberExpression' && !node.callee.computed && name(node.callee.property))
      const callee = text.slice(node.callee.start,node.callee.end)
      if (target && /^[\w$.()]+$/.test(callee)) add(node,'call',target,(owner ? 'In ' + owner + ', ' : '') +
        'call to ' + callee + '()')
    }
    for (const child of Object.values(node)) {
      if (Array.isArray(child)) { for (const item of child) if (item?.type) visit(item,owner) }
      else if (child?.type) visit(child,owner)
    }
  }
  visit(ast.program)
  return facts
}

export function indexSource(id,text) {
  checkSource(id,text)
  let facts = []
  try { facts = statements(id,text) } catch { /* Text search is still available on incomplete files. */ }
  const lines = text.split(/\r\n|[\r\n\u2028\u2029]/)
  return { id,text,lines,facts }
}

export function relevance(key,words) {
  const full = key.toLowerCase()
  const parts = full.split('.')
  let score = 0
  for (const word of words) {
    if (parts.includes(word)) score += 12
    else if (word.length > 2 && full.includes(word)) score += 3
  }
  return score
}

// Prefer one window per matching identifier before repeated mentions.
// Keep real line numbers and never fill gaps with invented source.
export function retrieve(index,question) {
  const {id,lines,facts,text} = index
  const words = terms(question)
  if (!words.size) return [excerptFor(id,text)]
  const candidates = []
  for (const f of facts) {
    const score = relevance(f.key,words)
    if (score) candidates.push({line:f.line,score:score + (f.kind === 'literal' ? 18 : 5),key:f.key})
  }
  for (let i=0;i<lines.length;i++) {
    const line = lines[i]
    if (line.length > 700 || /^\s*(\/\/|\*|\/\*)/.test(line)) continue
    const matched = [...new Set(line.toLowerCase().match(/[a-z_$][\w$]*/g))].filter(t => words.has(t))
    if (matched.length) candidates.push({line:i+1,key:matched[0],score:matched.length*8 +
      (/\b(function|class|const|let|var)\s/.test(line) ? 8 : 0)})
  }
  if (!candidates.length) return []
  const anchors = [], seen = new Set()
  for (const {key,line} of candidates.sort((a,b) => b.score-a.score || a.line-b.line)) {
    if (seen.has(key) || anchors.some(n => Math.abs(n-line)<4)) continue
    seen.add(key)
    anchors.push(line)
    if (anchors.length === 4) break
  }
  const keep = new Set()
  let size = 0
  for (const offset of [0,-1,1,2,-2,3,4,-3,5,6]) {
    for (const anchor of anchors) {
      const n = anchor + offset
      if (n<1 || n>lines.length || keep.has(n) || keep.size>=30) continue
      const next = size + lines[n-1].length + 1
      if (next>2400) continue
      keep.add(n)
      size = next
    }
  }
  const spans = []
  for (const n of [...keep].sort((a,b) => a-b)) {
    let span = spans.at(-1)
    if (!span || span.start+span.lines.length !== n) {
      span = { start:n,lines:[],clipped:keep.size<lines.length,facts:[] }
      spans.push(span)
    }
    span.lines.push(lines[n-1])
  }
  for (const span of spans) span.facts = facts.filter(f => f.line >= span.start &&
    f.end < span.start + span.lines.length && relevance(f.key,words)>0)
  return spans
}
