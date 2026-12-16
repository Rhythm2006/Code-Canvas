// Planning links are user decisions. They never enter the source dependency graph.
export const stages = { todo: 'To do', doing: 'In progress', done: 'Done' }
export const priorities = ['High', 'Normal', 'Low']
export const labels = { ...stages, blocked: 'Blocked' }
export const statusColors = { todo: '#a1b0c8', doing: '#b59afb', done: '#78d7b8', blocked: '#ffad88' }

export function planIndex(tasks) {
  const byId = new Map(tasks.map(task => [task.id, task]))
  const dependents = new Map(tasks.map(t => [t.id, []]))
  const files = new Map()
  const states = new Map()
  for (const task of tasks) {
    for (const id of task.requires) {
      if (!byId.has(id)) throw new Error('Missing prerequisite.')
      dependents.get(id).push(task)
    }
    const blocked = task.requires.some(id => byId.get(id).status !== 'done')
    states.set(task.id, blocked ? 'blocked' : task.status)
    for (const file of task.files) {
      if (!files.has(file)) files.set(file, [])
      files.get(file).push(task)
    }
  }
  const fileStates = new Map()
  for (const [file, list] of files) {
    const present = new Set(list.map(t => states.get(t.id)))
    fileStates.set(file, ['blocked','doing','todo','done'].find(key => present.has(key)))
  }
  return { byId, dependents, files, states, fileStates }
}

export function validateTasks(tasks, validPath) {
  const unique = list => Array.isArray(list) && new Set(list).size === list.length
  const valid = Array.isArray(tasks) && tasks.length <= 1000 && tasks.every(t =>
    typeof t?.id === 'string' && /^[a-zA-Z0-9-]{1,64}$/.test(t.id) &&
    typeof t.title === 'string' && t.title.trim() && t.title.length <= 160 &&
    typeof t.description === 'string' && t.description.length <= 4096 &&
    typeof t.status === 'string' && Object.hasOwn(stages, t.status) && priorities.includes(t.priority) &&
    unique(t.files) && t.files.every(validPath) && unique(t.requires))
  if (!valid || !unique(tasks.map(t => t.id))) throw new Error('Invalid task data. Check task fields, paths and the 1,000 task limit.')
  if (tasks.reduce((count,t) => count + t.requires.length + t.files.length, 0) > 6000)
    throw new Error('Planning supports up to 6,000 links.')
  const { dependents, states } = planIndex(tasks)
  const remaining = new Map(tasks.map(t => [t.id, t.requires.length]))
  const ready = tasks.filter(t => !t.requires.length)
  for (const task of ready) {
    for (const next of dependents.get(task.id)) {
      const count = remaining.get(next.id) - 1
      remaining.set(next.id, count)
      if (!count) ready.push(next)
    }
  }
  if (ready.length !== tasks.length) throw new Error('Circular task dependency. Remove a prerequisite to break the loop.')
  const conflict = tasks.find(t => t.status === 'done' && states.get(t.id) === 'blocked')
  if (conflict) throw new Error('“' + conflict.title + '” needs an unfinished prerequisite. Reopen that task first or finish its prerequisites.')
}

export function removeTask(tasks, id) {
  return tasks.filter(t => t.id !== id).map(t => ({ ...t, requires: t.requires.filter(other => other !== id) }))
}

export function planGraph(tasks, available) {
  const groups = new Map(), links = []
  for (const t of tasks) {
    const source = ':' + t.id
    groups.set(source, t)
    for (const id of t.requires) links.push({ source, target: ':' + id, kind: 'requires' })
    for (const file of t.files) if (available.has(file)) {
      groups.set(file, null)
      links.push({ source, target: file, kind: 'related' })
    }
  }
  return { groups, links }
}

// Only suggest direct neighbors of explicitly linked files. Never add them automatically.
export function relatedFiles(files, links, available) {
  const selected = new Set(files)
  const options = new Map()
  for (const { source, target, kind } of links) {
    const from = selected.has(source)
    if (from === selected.has(target)) continue
    const file = from ? target : source
    if (!available.has(file)) continue
    const reason = source + ' → ' + target + ' · ' + kind
    if (!options.has(file)) options.set(file, { file, reason, count: 0 })
    options.get(file).count++
  }
  return [...options.values()].sort((a,b) => b.count-a.count || a.file.localeCompare(b.file)).slice(0,4)
}
