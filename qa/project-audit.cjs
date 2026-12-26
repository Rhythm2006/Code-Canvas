// Audit pinned public snapshots as data. Do not run package managers,
// build commands, or project code in any fixture.
const { execFileSync } = require('node:child_process')
const { mkdtempSync,rmSync } = require('node:fs')
const { join,resolve } = require('node:path')
const { tmpdir } = require('node:os')
const assert = require('node:assert/strict')
const projects = Object.entries(require('./projects.json'))
const count = 5
const shard = process.argv[2] === undefined ? null : Number(process.argv[2])
assert.ok(shard === null || (Number.isInteger(shard) && shard >= 0 && shard < count))
assert.equal(projects.length,50)
assert.equal(new Set(projects.map(([repo]) => repo.toLowerCase())).size,50)
assert.equal(new Set(projects.map(([,sha]) => sha)).size,50)

function audit(repo,sha,root) {
  const git = (...args) => execFileSync('git',['-C',root,...args],{
    encoding:'utf8', timeout:240000,env:{...process.env,GIT_TERMINAL_PROMPT:'0',GIT_LFS_SKIP_SMUDGE:'1'},
  }).trim()
  git('init','--quiet')
  git('fetch','--no-tags','--depth=1','--quiet','https://github.com/'+repo+'.git',sha)
  git('checkout','--quiet','--detach','FETCH_HEAD')
  assert.equal(git('rev-parse','HEAD'),sha)
  assert.equal(git('status','--porcelain'),'')
  const result = JSON.parse(execFileSync(process.execPath,
    [resolve(__dirname,'../scripts/benchmark-readiness.mjs'),root],{encoding:'utf8',timeout:480000}))
  assert.equal(git('status','--porcelain'),'')
  assert.ok(result.files>0)
  // A parser depth limit or a full cache can force re-analysis. Record
  // the cost. The benchmark separately requires identical links and symbols.
  if (result.reparsed) console.log('Warm scan reparsed',result.reparsed,'in',repo)
  result.project = repo.split('/')[1]
  console.log('AUDIT '+JSON.stringify({repo,sha,...result}))
}
for (const [index,[repo,sha]] of projects.entries()) {
  if (shard !== null && index % count !== shard) continue
  assert.match(repo,/^[\w.-]+\/[\w.-]+$/)
  assert.match(sha,/^[a-f0-9]{40}$/)
  console.log('Scanning',repo,sha)
  const root = mkdtempSync(join(tmpdir(),'canvas-audit-'))
  try { audit(repo,sha,root) }
  finally { rmSync(root,{recursive:true,force:true,maxRetries:3}) }
}
