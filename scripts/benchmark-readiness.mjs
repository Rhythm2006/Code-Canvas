// Read-only cross-project audit. No dependency installs or project scripts.
import assert from 'node:assert/strict'
import { readFileSync, statSync } from 'node:fs'
import { resolve, relative, sep, basename } from 'node:path'
import ts from 'typescript'
import { buildGraph } from '../src/main/graph.mjs'
import { fileRole } from '../src/shared/file-role.mjs'
import { isScript } from '../src/main/script-analysis.mjs'
import { summarize } from '../src/renderer/src/lib/summary.mjs'
import { systemMap } from '../src/renderer/src/lib/system-map.mjs'
import { isDependency } from '../src/renderer/src/lib/impact.mjs'

// Resolve against the actual scan universe. Don't follow aliases or look
// outside the project. Only count literal relative references to scripts.
function compare(root, graph) {
  const paths = new Set(graph.nodes.map(n => n.id))
  const local = path => relative(root,path).split(sep).join('/')
  const host = {
    fileExists: path => paths.has(local(path)),
    readFile: path => paths.has(local(path)) && statSync(path).size <= 524288 ? readFileSync(path,'utf8') : undefined,
  }
  const options = { allowJs:true, moduleResolution:ts.ModuleResolutionKind.Bundler }
  const actual = new Map()
  for (const link of graph.links) for (const range of link.occurrences || []) {
    const key = [link.source,range.startLineNumber,range.startColumn].join(':')
    actual.set(key,{found:link.target,sibling:range.sibling})
  }
  let declarations=0, expected=0, matched=0, wrong=0, explicitJs=0, unresolved=0
  const examples = []
  let testRefs = 0, testMisses = 0
  // TypeScript also recognizes generated declarations like options.d.json.ts.
  for (const file of paths) {
    if (!isScript(file) || ts.isDeclarationFileName(file)) continue
    const test = fileRole(file) === 'Tests'
    const path = resolve(root,file)
    const text = host.readFile(path)
    if (!text) continue
    const ast = ts.createSourceFile(path,text,ts.ScriptTarget.Latest)
    function visit(node) {
      let specifier
      if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) specifier=node.moduleSpecifier
      if (ts.isCallExpression(node) && ts.isIdentifier(node.expression) && node.expression.text==='require') specifier=node.arguments[0]
      if (specifier && ts.isStringLiteral(specifier) && /^\.{1,2}(\/|$)/.test(specifier.text)) {
        const hit = ts.resolveModuleName(specifier.text,path,options,host).resolvedModule
        const target = hit && local(hit.resolvedFileName)
        if (!target) unresolved++
        // TypeScript can resolve to a type stub while the app follows JS.
        // Report those separately, without scoring either as implementation.
        else if (ts.isDeclarationFileName(target)) declarations++
        else if (target!==file && isScript(target) && paths.has(target)) {
          const loc = ast.getLineAndCharacterOfPosition(node.getStart(ast))
          const key = [file,loc.line+1,loc.character+1].join(':')
          const {found,sibling} = actual.get(key) || {}
          expected++
          if (test) testRefs++
          if (found===target) matched++
          else {
            if (test) testMisses++
            if (found) wrong++
            if (found && sibling === target) explicitJs++
            if (examples.length<4) examples.push({key,target,found})
          }
        }
      }
      ts.forEachChild(node,visit)
    }
    visit(ast)
  }
  return { declarations,expected,matched,wrong,explicitJs,unresolved,testRefs,testMisses,examples }
}

if (!process.argv[2]) throw new Error('Pass one or more local project directories')
for (const path of process.argv.slice(2)) {
  const root=resolve(path), cache={}, state={positions:{},links:[]}
  const start=performance.now()
  const graph=await buildGraph(root,state,cache,true)
  const cold=Math.round(performance.now()-start)
  const summary=summarize(graph)
  const map=systemMap(graph,summary,[],true)
  assert.equal(map.owner.size,graph.nodes.length)
  assert.equal(map.dependencies,graph.links.filter(isDependency).length)
  const before=performance.now()
  const again=await buildGraph(root,state,cache,true)
  const warm=Math.round(performance.now()-before)
  assert.deepEqual(again.links,graph.links)
  assert.deepEqual(again.symbols,graph.symbols)
  const score=compare(root,graph)
  console.log(JSON.stringify({project:basename(root),files:graph.nodes.length,links:graph.links.length,
    entry:summary.entries[0],limited:graph.limited,errors:graph.errors,skipped:graph.skipped,
    coverage:graph.coverage,cold,warm,reparsed:again.stats.parses,...score}))
}
