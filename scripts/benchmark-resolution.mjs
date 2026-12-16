// Compare Code Canvas with a separate TypeScript AST and module resolver.
// The fixtures are checkouts. Neither their scripts nor their dependencies run.
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { join, relative, resolve, sep } from 'node:path'
import ts from 'typescript'
import { buildGraph } from '../src/main/graph.mjs'

const fixtures = [
  { name: 'axios', commit: 'b2cb45d5a533a5465c99559b16987e4d5fc08cbc', count: 142,
    scope: /^(index\.js|lib\/.*\.js)$/ },
  { name: 'vue', commit: '6eb29d345aa73746207f80c89ee8b37ff7b949c9', count: 1162,
    scope: /^packages\/[^/]+\/src\/.*\.tsx?$/ },
]
const pair = (a,b) => a + ' → ' + b
function reference(root, files, vue) {
  const config = ts.readConfigFile(join(root, 'tsconfig.json'), ts.sys.readFile)
  const options = { allowJs: !vue, baseUrl: root, paths: config.config.compilerOptions.paths,
    moduleResolution: vue ? ts.ModuleResolutionKind.Bundler : ts.ModuleResolutionKind.Node10 }
  const pairs = new Map()
  for (const id of files) {
    const file = join(root, id)
    const ast = ts.createSourceFile(file, readFileSync(file,'utf8'), ts.ScriptTarget.Latest, true)
    for (const stmt of ast.statements) {
      if (!(ts.isImportDeclaration(stmt) || ts.isExportDeclaration(stmt)) || !stmt.moduleSpecifier) continue
      const spec = stmt.moduleSpecifier.text
      const result = ts.resolveModuleName(spec, file, options, ts.sys).resolvedModule
      if (!result) continue
      const target = relative(root, result.resolvedFileName).split(sep).join('/')
      if (target === id || !files.has(target)) continue
      const key = pair(id,target)
      const rec = pairs.get(key) || { lines: new Set(), typeOnly: true,
        cross: vue && id.split('/')[1] !== target.split('/')[1] }
      const names = stmt.importClause?.namedBindings || stmt.exportClause
      rec.typeOnly &&= !!(stmt.isTypeOnly || stmt.importClause?.isTypeOnly ||
        (!stmt.importClause?.name && names?.elements?.length && names.elements.every(el => el.isTypeOnly)))
      rec.lines.add(ast.getLineAndCharacterOfPosition(stmt.getStart(ast)).line + 1)
      pairs.set(key, rec)
    }
  }
  return pairs
}

async function measure(fixture, root) {
  const git = (...args) => execFileSync('git', args, {cwd: root, encoding:'utf8'}).trim()
  if (git('rev-parse','HEAD') !== fixture.commit || git('status','--porcelain','--untracked-files=no'))
    throw new Error('Use a clean checkout of ' + fixture.name + ' at ' + fixture.commit)
  const files = new Set(git('ls-files','-z').split('\0').filter(id => fixture.scope.test(id) && !id.endsWith('.d.ts')))
  const expected = reference(root,files,fixture.name === 'vue')
  if (expected.size !== fixture.count) throw new Error('Reference changed for ' + fixture.name)
  const cache = {}, state = {positions:{}, links:[]}
  const start = performance.now()
  const graph = await buildGraph(root,state,cache)
  const cold = performance.now()
  const warm = await buildGraph(root,state,cache)
  const end = performance.now()
  const actual = new Map()
  for (const link of graph.links) {
    if (!files.has(link.source) || !files.has(link.target) || link.origin !== 'parsed') continue
    const key = pair(link.source,link.target)
    for (const range of link.occurrences) {
      if (range.dynamic || link.kind === 'require') continue
      const rec = actual.get(key) || { lines: new Set(), typeOnly: true }
      rec.lines.add(range.startLineNumber)
      rec.typeOnly &&= !!range.typeOnly
      actual.set(key,rec)
    }
  }
  const missing = [], wrongLines = [], wrongTypes = []
  const extra = [...actual.keys()].filter(k => !expected.has(k))
  let cross = 0, found = 0
  for (const [key,truth] of expected) {
    const hit = actual.get(key)
    if (truth.cross) { cross++; if (hit) found++ }
    if (!hit) { missing.push(key); continue }
    if (truth.lines.size !== hit.lines.size || [...truth.lines].some(l => !hit.lines.has(l))) wrongLines.push(key)
    if (truth.typeOnly !== hit.typeOnly) wrongTypes.push(key)
  }
  const matched = expected.size - missing.length
  const recall = matched / expected.size, precision = matched / (actual.size || 1)
  const result = { name:fixture.name, files:files.size, matched, expected:expected.size, recall, precision,
    crossPackage:cross ? [found,cross] : null, missing:missing.length, extra:extra.length,
    wrongLines:wrongLines.length, wrongTypes:wrongTypes.length, limited:graph.limited,
    coldMs:Math.round(cold-start), warmMs:Math.round(end-cold), warmParses:warm.stats.parses }
  console.log(JSON.stringify(result))
  if (process.argv.includes('--details')) console.log(JSON.stringify({missing,extra,wrongLines,wrongTypes}))
  if (recall < .99 || precision < .99 || (cross && found/cross < .98) || wrongLines.length ||
      wrongTypes.length || graph.limited || warm.stats.parses || JSON.stringify(graph.links) !== JSON.stringify(warm.links))
    process.exitCode = 1
}

const roots = process.argv.slice(2).filter(arg => arg !== '--details')
if (roots.length !== 2) throw new Error('Provide Axios v1.7.9 and Vue Core v3.5.13 checkout paths, in order.')
for (const [i,fixture] of fixtures.entries()) await measure(fixture,resolve(roots[i]))
