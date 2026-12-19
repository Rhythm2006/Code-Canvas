import { parse } from '@babel/parser'

// Keep the graph and the opt-in excerpt index on the same syntax. TypeScript
// constructor parameters need legacy decorators. Decorated computed fields
// can instead require the current grammar. Babel cannot enable both at once.
export function parseScript(id, text, options = {}) {
  const syntax = ['decoratorAutoAccessors']
  if (/\.[cm]?tsx?$/i.test(id)) syntax.push(['typescript', { dts: /\.d\.[cm]?ts$/i.test(id) }])
  if (!/\.[cm]?ts$/i.test(id)) syntax.push('jsx')
  const read = decorators => parse(text, {
    sourceType:'unambiguous', attachComment:false, ...options, plugins:[...syntax, decorators],
  })
  try {
    return read('decorators-legacy')
  } catch (err) {
    if (!(err instanceof SyntaxError) || !text.includes('@')) throw err
    return read('decorators')
  }
}
