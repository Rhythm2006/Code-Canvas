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

// Only extract facts from the syntax tree. Resolution depends on other files
// and must run again even when this source file hasn't changed.
export function analyzeScript(id, text) {
  const plugins = []
  if (/\.[cm]?tsx?$/i.test(id)) plugins.push('typescript')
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
    if (!/^\.{1,2}(\/|$)/.test(specifier)) return
    refs.push({ specifier, kind, range: range(node) })
  }

  function visit(node) {
    if (node.type === 'ImportDeclaration' || node.type === 'ImportExpression') {
      record(node, node.source, 'import')
    } else if (node.type === 'ExportAllDeclaration' || node.type === 'ExportNamedDeclaration') {
      if (node.source) record(node, node.source, 're-export')
    } else if (node.type === 'CallExpression' && node.callee.name === 'require') {
      record(node, node.arguments[0], 'require')
    } else if (node.type === 'TSExternalModuleReference') {
      record(node, node.expression, 'require')
    }
    for (const child of Object.values(node)) {
      if (Array.isArray(child)) {
        for (const item of child) if (item?.type) visit(item)
      } else if (child?.type) visit(child)
    }
  }
  visit(ast.program)
  return { refs, computed, invalid: ast.errors.length > 0, revision: revisionOf(text) }
}
