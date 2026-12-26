import test from 'node:test'
import assert from 'node:assert/strict'
import { projectHints } from '../src/main/project-hints.mjs'
import { summarize } from '../src/renderer/src/lib/summary.mjs'
import { systemMap } from '../src/renderer/src/lib/system-map.mjs'

function project(paths, deps = [], metadata = {}) {
  return {
    nodes: paths.map(id => ({ id })),
    links: deps.map(([source,target,kind = 'import',typeOnly]) => ({ source,target,kind,typeOnly })),
    packages: projectHints(new Map(Object.entries(metadata)), id => paths.includes(id) && id),
  }
}

test('root exports win even with test importers, private metadata stays out of the profile', () => {
  const paths = ['package.json','lib/public.ts','lib/util.ts','src/main.ts','test/index.ts',
    'tool.spec.ts','bin/build.ts','docs/example.ts','vite.config.ts','types.d.ts','README.md']
  const graph = project(paths, [
    ['lib/public.ts','lib/util.ts'], ['src/main.ts','lib/public.ts'],
    ...paths.slice(4).flatMap(path => [[path,'lib/public.ts'],[path,'lib/util.ts']]),
  ], {
    'package.json': { exports: { '.': { types:'./types.d.ts', import:{ default:'./lib/public.ts' } },
      './extra':'./lib/util.ts' }, dependencies:{react:'secret'}, devDependencies:{electron:'secret'},
      scripts:{dev:'secret'} },
  })
  const { entries, profile } = summarize(graph)
  assert.deepEqual(entries,['lib/public.ts','src/main.ts'])
  assert.equal(profile.starts[0].reason,'package.json · exports')
  assert.equal(profile.importance.get('lib/util.ts'),1)
  assert.deepEqual(profile.stack.map(s => s.label),['React','Electron'])
  assert.doesNotMatch(JSON.stringify(graph.packages),/secret|types.d.ts|lib\/util.ts/)
  assert.equal(profile.counts.get('Tests'),2)
  assert.equal(profile.counts.get('Documentation'),2)
})

test('package hints stay inside the package and respect explicit CLI declarations', () => {
  const graph = project(['package.json','bin/run.js','lib/internal.js','nested/package.json'], [], {
    'package.json': { bin:{run:'bin/run.js'}, main:'out/missing.js' },
    'nested/package.json': { source:'../lib/internal.js', exports:{default:'/lib/internal.js'} },
  })
  assert.deepEqual(summarize(graph).entries,['bin/run.js'])
  assert.deepEqual(graph.packages[1].entries,[])
})

test('connected package sources outrank generated wrappers and type-only dependencies', () => {
  const paths = ['packages/app/package.json','packages/app/index.js','packages/app/src/index.ts',
    'packages/core/package.json','packages/core/src/index.ts','unrelated.ts']
  const graph = project(paths, [[paths[2],paths[4],'re-export'],[paths[5],paths[4],'import',true]],
    { [paths[0]]:{main:'index.js'}, [paths[3]]:{} })
  const s = summarize(graph)
  assert.equal(s.entries[0],paths[2])
  assert.equal(s.profile.starts[0].declared,false)
  assert.equal(s.entries.includes('unrelated.ts'),false)
  const view = systemMap(graph,s)
  assert.equal(view.links.length,1)
  assert.deepEqual(view.links[0].evidence,[graph.links[0]])
})

test('drill, restore, toggle support and recover after a deletion without losing evidence', () => {
  const a = 'src/auth/token.ts', b = 'src/auth/session.ts', c = 'src/api/request.ts'
  const graph = project([a,b,c,'tests/run.ts','readme.md','settings.json'], [
    [a,b],[b,c],[a,c,'manual'],[c,b,'reference'],['tests/run.ts',a],
  ])
  const s = summarize(graph)
  const root = systemMap(graph,s)
  assert.equal(root.owner.size,3)
  assert.equal(root.groups.size,2)
  assert.equal(root.groups.get(a).internal,1)
  assert.deepEqual(root.links[0].evidence,[graph.links[1]])
  const inside = systemMap(graph,s,[a])
  assert.equal(inside.crumbs[0].label,'Auth')
  assert.deepEqual(inside.links[0].evidence,[graph.links[0]])
  assert.equal(systemMap(graph,s,[],true).owner.size,6)
  assert.equal(systemMap(graph,s,['gone']).crumbs.length,0)
  const notes = project(['README.md'])
  assert.equal(systemMap(notes,summarize(notes)).owner.size,1)
})

test('a flat 1,000 file project stays bounded and every leaf remains reachable', () => {
  const paths = Array.from({length:1000},(_,i) => 'src/file' + i + '.js')
  const graph = project(paths,paths.slice(1,500).map((id,i) => [id,paths[i]]))
  const s = summarize(graph)
  const seen = []
  function visit(path, size) {
    const view = systemMap(graph,s,path)
    assert.equal(view.crumbs.length,path.length)
    assert.ok(view.groups.size <= 10)
    for (const group of view.groups.values()) {
      if (group.leaf) seen.push(group.id)
      else {
        assert.ok(group.files.length < size)
        visit([...path,group.id],group.files.length)
      }
    }
  }
  visit([],1001)
  assert.deepEqual(seen.sort(),paths.sort())
})

test('a wide workspace can be drilled without endlessly paging through smaller areas', () => {
  const paths = Array.from({length:300},(_,i) => 'packages/module' + i + '/index.js')
  const graph = project(paths)
  const s = summarize(graph)
  const target = paths.at(-1)
  const trail = []
  for (let i = 0; i < 5; i++) {
    const view = systemMap(graph,s,trail)
    const area = view.groups.get(view.owner.get(target))
    assert.ok(area)
    if (area.files.length === 1) return
    trail.push(area.id)
  }
  assert.fail('Area was still buried after five levels')
})

test('root source and the primary workspace outrank incidental package indexes', () => {
  const app='src/index.ts', site='website/src/index.ts', core='packages/chart/src/index.ts'
  const manifests={'package.json':{name:'chart-monorepo'}, 'website/package.json':{}, 'packages/chart/package.json':{}}
  const common=[site,'website/src/home.ts', ...Object.keys(manifests)]
  const siteLink=[site,'website/src/home.ts']
  for (const file of [app, core]) {
    const g=project([...common,file,'shared.ts'],[siteLink,[file,'shared.ts']],manifests)
    assert.equal(summarize(g).entries[0],file)
  }
})

test('recognizes public entry folders and Python package entry points', () => {
  for (const file of ['src/index/index.ts','src/public/index.ts','src/shop/__init__.py']) {
    const g = project([file,'src/store.ts','src/_internal/setup.ts'],[[file,'src/store.ts'],['src/_internal/setup.ts',file]])
    assert.equal(summarize(g).entries[0],file)
  }
})

test('workspace public source outranks unrelated packages even with an unconventional entry', () => {
  const manifest = 'packages/music/package.json', tool = 'packages/effects/src/index.js'
  const data = {
    'package.json':{name:'@music-internal/monorepo'},
    'packages/effects/package.json':{exports:'./src/index.js'},
    [manifest]:{exports:{'.':{import:'./src/exports/index.js'}}},
  }
  const entry = 'packages/music/src/exports/index.js'
  const paths = [...Object.keys(data),tool,'packages/effects/src/helper.js',entry]
  const s = summarize(project(paths,[[tool,'packages/effects/src/helper.js']],data))
  assert.equal(s.entries[0],entry)
  assert.equal(s.profile.starts[0].reason,manifest+' · exports')
  data[manifest] = {main:'index.js'}
  const inferred = 'packages/music/src/index.ts'
  const inferredStart = summarize(project([...paths,inferred],[],data)).profile.starts[0]
  assert.equal(inferredStart.id,inferred)
  assert.equal(inferredStart.declared,false)
  assert.match(inferredStart.reason,/Likely source/)
})

test('a shared prefix never merges unrelated packages or hides a small entry package', () => {
  const entry = 'packages/zone-core/src/index.ts'
  const paths = [entry,'packages/zone-utils/src/index.ts',...Array.from({length:10},(_,i) => 'packages/a'+i+'/src/main.ts')]
  const graph = project(paths,[],{'package.json':{source:entry}})
  const view = systemMap(graph,summarize(graph))
  assert.equal(view.groups.size,10)
  assert.deepEqual(view.groups.get(view.owner.get(entry)).files,[entry])
  assert.equal(view.groups.get(view.owner.get(entry)).label,'Zone core')
  assert.equal(view.groups.get(view.owner.get(paths[1])).page,true)
  assert.equal(view.dependencies,0)
  assert.equal(view.owner.size,paths.length)
})

test('root entry modules with real re-exports outrank stub packages', () => {
  const entry = 'src/node-entry.ts', helper = 'src/run.ts', stub = 'stubs/tool/index.js'
  const data = { 'package.json': { main:'dist/app.js' }, 'stubs/tool/package.json': { main:'index.js' } }
  const paths = [...Object.keys(data), entry, helper, stub, 'src/browser-entry.ts']
  const g = project(paths, [[entry, helper, 're-export'], ['src/browser-entry.ts', helper, 're-export', true]], data)
  assert.equal(summarize(g).entries[0], entry)
})

test('a dotted package name and a compiled index identify a likely lib source', () => {
  const entry = 'packages/mail.io/lib/index.ts', adapter = 'packages/adapter/index.js'
  const data = { 'package.json': {name:'mail.io'},
    'packages/mail.io/package.json': {name:'mail.io', main:'./dist/index.js'},
    'packages/adapter/package.json': {name:'mail-helper', main:'index.js'} }
  const paths = [...Object.keys(data), entry, adapter, 'packages/mail.io/lib/server.ts']
  const g = project(paths, [[entry,paths.at(-1)]], data)
  const [first] = summarize(g).profile.starts
  assert.equal(first.id, entry)
  assert.equal(first.declared, false)
  assert.match(first.reason, /Likely/)
})

test('package consumers break index ties without exposing dependency names or counting tools', () => {
  const entry = 'packages/shared/src/index.ts', adapter = 'packages/adapter/src/index.ts'
  const data = { 'package.json': {name:'root', devDependencies:{addon:'1'}},
    'packages/shared/package.json': {name:'private-name'},
    'packages/adapter/package.json': {name:'addon', dependencies:{'private-name':'*'}, peerDependencies:{'private-name':'*'}},
    'examples/package.json': {dependencies:{addon:'1'}} }
  const paths = [...Object.keys(data), entry, adapter, 'packages/shared/src/run.ts', 'packages/adapter/src/run.ts']
  const g = project(paths, [[entry,paths.at(-2)],[adapter,paths.at(-1)]], data)
  assert.deepEqual(g.packages.map(p => p.usedBy), [undefined,1,undefined,undefined])
  assert.doesNotMatch(JSON.stringify(g.packages), /private-name|addon/)
  assert.equal(summarize(g).entries[0], entry)
})
