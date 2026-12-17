import traverseModule from '@babel/traverse'

const traverse = traverseModule.default || traverseModule
const position = node => node.loc.start.line + ':' + (node.loc.start.column + 1)
const wrappers = new Set(['TSAsExpression','TSSatisfiesExpression','TSNonNullExpression','TSTypeAssertion'])
const unwrap = node => wrappers.has(node?.type) ? unwrap(node.expression) : node
const member = node => node?.type === 'MemberExpression' || node?.type === 'OptionalMemberExpression'
const identifier = node => node?.type === 'Identifier' && node.name.length <= 100 ? node.name : null

// Keep only identifiers and coordinates. Lexical scope prevents a parameter,
// reassignment or inner declaration from being mistaken for an import.
function reference(path, callee) {
  const field = member(callee) && !callee.computed ? identifier(callee.property) : null
  if (field && ['apply','call'].includes(field)) {
    const target = reference(path, unwrap(callee.object))
    return target && { ...target, indirect:field }
  }
  const base = field ? unwrap(callee.object) : callee
  if (field && base.type === 'ThisExpression') {
    const enclosing = path.findParent(p => p.isFunction() && !p.isArrowFunctionExpression())
    if (enclosing?.isClassMethod() && !enclosing.node.static)
      return { local:position(enclosing.parentPath.parent), field }
  }
  const name = identifier(base)
  const binding = name && path.scope.getBinding(name)
  if (!binding?.constant) return
  const { node, parent } = binding.path
  if (parent.type === 'ImportDeclaration') {
    if (parent.importKind === 'type' || node.importKind === 'type') return
    const from = position(parent)
    if (node.type === 'ImportNamespaceSpecifier') return field ? { from, name:field } : undefined
    const imported = node.type === 'ImportDefaultSpecifier' ? 'default' : identifier(node.imported)
    return imported ? { from, name:imported, field } : undefined
  }
  return { local:position(binding.identifier), field }
}

export function featureFacts(ast, range, limit) {
  const items = [], calls = []
  if (!limit) return { items, calls, limited:true }
  const owners = new Map()
  let limited = false
  function add(node, name, kind, extra) {
    if (!name || name.length > 150) return
    items.push({ name, kind, at:position(node), range:range(node), ...extra })
  }
  function visitFunction(path) {
    let parent = path.parentPath
    while (wrappers.has(parent.node.type)) parent = parent.parentPath
    const fn = path.node
    let token = fn.id, name = identifier(token), kind = 'function', extra
    if (parent.isVariableDeclarator()) {
      token = parent.node.id
      name = identifier(token)
    } else if (path.isClassMethod() && !fn.computed && fn.kind === 'method') {
      const cls = parent.parent
      token = fn.key
      name = identifier(token)
      kind = 'method'
      extra = { container:identifier(cls.id), receiver:!fn.static ? position(cls) : null }
    } else if (parent.isObjectProperty() || path.isObjectMethod()) {
      const property = path.isObjectMethod() ? path : parent
      if (property.node.computed || (path.isObjectMethod() && fn.kind !== 'method')) return
      token = property.node.key
      name = identifier(token)
      kind = 'method'
      const object = property.parentPath
      if (object.parentPath.isExportDefaultDeclaration() &&
          !object.node.properties.some(p => p.computed || p.type === 'SpreadElement')) {
        extra = { defaultMember:true }
      }
    } else if (parent.isAssignmentExpression() && member(parent.node.left) && !parent.node.left.computed) {
      token = parent.node.left.property
      name = identifier(token)
      kind = 'method'
      extra = { container:identifier(parent.node.left.object) }
    } else if (parent.isExportDefaultDeclaration() && !name) {
      token = fn
      name = 'default'
      extra = { anonymousDefault:true }
    }
    if (!name) return
    if (kind === 'function' && token.type === 'Identifier' &&
        parent.scope.getBinding(name)?.constant === false) extra = { mutable:true }
    owners.set(fn,position(token))
    add(token,name,kind,extra)
  }
  function call(path) {
    const callee = unwrap(path.node.callee)
    if (!callee) return
    const field = member(callee) && !callee.computed && identifier(callee.property)
    const name = field || identifier(callee)
    if (!name) return
    const owner = owners.get(path.getFunctionParent()?.node)
    const target = reference(path,callee)
    const base = field && (identifier(callee.object) || (callee.object.type === 'ThisExpression' && 'this'))
    calls.push({ owner, name:base ? base + '.' + name : name, range:range(callee), target })
  }
  traverse(ast, {
    enter(path) {
      if (items.length + calls.length >= limit) { limited = true; path.stop() }
    },
    Function:visitFunction,
    'CallExpression|OptionalCallExpression':call,
    ObjectProperty(path) {
      const { node } = path
      if (node.computed || node.shorthand || !path.parentPath.isObjectExpression()) return
      if (/^(NumericLiteral|StringLiteral|BooleanLiteral|NullLiteral|ArrayExpression|ObjectExpression)$/.test(node.value.type))
        add(node.key,identifier(node.key),'property')
    },
  })
  return { items, calls, limited }
}
