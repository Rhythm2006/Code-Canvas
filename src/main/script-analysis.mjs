import { featureFacts } from './feature-analysis.mjs'
import { parse } from '@babel/parser'
import { createHash } from 'node:crypto'

export const isScript = id => /\.[cm]?[jt]sx?$/i.test(id)
export const revisionOf = text => createHash('sha256').update(text).digest('hex')

// Babel and Monaco both count UTF-16 code units. Monaco starts columns at 1.
function range({ loc: { start, end } }) {
  return {
    startLineNumber: start.line, startColumn: start.column + 1,
    endLineNumber: end.line, endColumn: end.column + 1,
  }
}

// Names are stable across line insertions. Overloads get an ordinal within
// their file. Re-exports remain edges, never fabricated local declarations.
function declarations(id, body) {
  const symbols = []
  const counts = new Map()
  const exported = new Map()
  function expose(local, name) {
    if (!local) return
    if (!exported.has(local)) exported.set(local, new Set())
    exported.get(local).add(name)
  }
  for (const item of body) {
    if (item.type === 'ExportDefaultDeclaration') {
      const decl = item.declaration
      expose(decl.type === 'Identifier' ? decl.name : decl.id?.name, 'default')
    }
    if (item.type !== 'ExportNamedDeclaration' || item.source || item.exportKind === 'type') continue
    for (const spec of item.specifiers) {
      if (spec.local && spec.exportKind !== 'type') expose(spec.local.name, spec.exported.name ?? spec.exported.value)
    }
  }
  function add(binding, kind, direct) {
    if (!binding) return
    if (binding.type === 'ObjectPattern') {
      for (const prop of binding.properties) add(prop.value || prop.argument, kind, direct)
    } else if (binding.type === 'ArrayPattern') {
      for (const element of binding.elements) add(element, kind, direct)
    } else if (binding.type === 'RestElement' || binding.type === 'AssignmentPattern') {
      add(binding.argument || binding.left, kind, direct)
    } else if (binding.type === 'Identifier') {
      const name = binding.name
      const exportNames = [...(exported.get(name) || [])]
      if (direct && !exportNames.includes(name)) exportNames.push(name)
      const isExport = !!exportNames.length
      if (kind === 'value' && !isExport) return
      const key = JSON.stringify([id, kind, name])
      const ordinal = counts.get(key) || 0
      counts.set(key, ordinal + 1)
      const position = range(binding)
      // TypeScript can attach the type annotation to an identifier's span.
      if (binding.typeAnnotation) {
        position.endLineNumber = binding.typeAnnotation.loc.start.line
        position.endColumn = binding.typeAnnotation.loc.start.column + 1
      }
      symbols.push({ id: key + ':' + ordinal, name, kind, exportNames, exported: isExport, range: position })
    }
  }
  for (const item of body) {
    const node = item.declaration || item
    const direct = item.type === 'ExportNamedDeclaration'
    if (node.type === 'ClassDeclaration') add(node.id, 'class', direct)
    if (node.type === 'FunctionDeclaration' || node.type === 'TSDeclareFunction') add(node.id, 'function', direct)
    if (node.type === 'VariableDeclaration') {
      for (const variable of node.declarations) {
        const type = variable.init?.type
        const kind = type === 'ArrowFunctionExpression' || type === 'FunctionExpression'
          ? 'function' : type === 'ClassExpression' ? 'class' : 'value'
        add(variable.id, kind, direct)
      }
    }
  }
  return symbols
}

// Only extract facts from the syntax tree. Resolution depends on other files
// and must run again even when this source file hasn't changed.
export function analyzeScript(id, text, featureBudget) {
  const plugins = []
  if (/\.[cm]?tsx?$/i.test(id)) plugins.push(['typescript', { dts: /\.d\.[cm]?ts$/i.test(id) }], 'decorators-legacy')
  if (!/\.[cm]?ts$/i.test(id)) plugins.push('jsx')
  const ast = parse(text, {
    sourceType: 'unambiguous', plugins, errorRecovery: true,
    createImportExpressions: true, attachComment: false,
  })
  const refs = []
  let computed = 0
  function record(node, literal, kind) {
    if (literal?.type !== 'StringLiteral') {
      computed++
      return
    }
    const specifier = literal.value
    // Only explicit value bindings establish a symbol connection. An import
    // of a namespace or an execution-only import is still a file edge.
    const location = range(node)
    if (node.type === 'ImportExpression') location.dynamic = true
    if (node.importKind === 'type' || node.exportKind === 'type' ||
        (node.specifiers?.length && node.specifiers.every(s => s.importKind === 'type' || s.exportKind === 'type')))
      location.typeOnly = true
    const bindings = []
    if (node.importKind !== 'type' && node.exportKind !== 'type') {
      for (const s of node.specifiers || []) {
        if (s.importKind === 'type' || s.exportKind === 'type') continue
        if (s.type === 'ImportDefaultSpecifier') bindings.push({ name: 'default', local: s.local.name })
        if (s.type === 'ImportSpecifier') bindings.push({ name: s.imported.name ?? s.imported.value, local: s.local.name })
        if (s.type === 'ExportSpecifier') bindings.push({
          name: s.local.name ?? s.local.value, exported: s.exported.name ?? s.exported.value,
        })
      }
    }
    if (bindings.length) location.bindings = bindings
    refs.push({ specifier, kind, range: location })
  }

  function visit(node) {
    if (node.type === 'ImportDeclaration' || node.type === 'ImportExpression') {
      record(node, node.source, 'import')
    } else if (node.type === 'ExportAllDeclaration' || node.type === 'ExportNamedDeclaration') {
      if (node.source) record(node, node.source, 're-export')
    } else if (node.type === 'CallExpression' && node.callee.name === 'require') {
      record(node, node.arguments[0], 'require')
    } else if (node.type === 'TSImportEqualsDeclaration' && node.moduleReference.type === 'TSExternalModuleReference') {
      record(node, node.moduleReference.expression, 'require')
    }
    for (const child of Object.values(node)) {
      if (Array.isArray(child)) {
        for (const item of child) if (item?.type) visit(item)
      } else if (child?.type) visit(child)
    }
  }
  visit(ast.program)
  let features
  if (featureBudget !== undefined) {
    try {
      if (!ast.errors.length) features = featureFacts(ast, range, Math.min(featureBudget, 4000))
    } catch { /* A scope analysis failure should leave file links intact. */ }
    features ??= { items:[], calls:[], skipped:true }
  }
  return { refs, computed, features, symbols: declarations(id, ast.program.body), invalid: ast.errors.length > 0, revision: revisionOf(text) }
}
