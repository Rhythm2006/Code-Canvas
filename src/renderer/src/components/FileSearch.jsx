import { useImperativeHandle, useRef, useState } from 'react'

const page = 25
// Keep keystrokes local. The SVG may have thousands of paths and should
// only change when the user actually selects a result.
export default function FileSearch({ ref, nodes, select, openFeatures }) {
  const [query, setQuery] = useState('')
  const [limit, setLimit] = useState(page)
  const [active, setActive] = useState(0)
  const list = useRef(null)
  function change(value) {
    setQuery(value)
    setActive(0)
    setLimit(page)
    if (list.current) list.current.scrollTop = 0
  }
  useImperativeHandle(ref, () => ({ query, clear: () => change('') }))
  const term = query.trim().toLowerCase()
  const matches = term ? nodes.filter(n => n.id.toLowerCase().includes(term)) : []
  const rank = n => {
    const name = n.id.toLowerCase()
    return name === term ? 0 : name.endsWith('/' + term) ? 1 : name.split('/').pop().startsWith(term) ? 2 : 3
  }
  matches.sort((a,b) => rank(a) - rank(b))
  const index = Math.min(active,matches.length - 1)
  function navigate(event) {
    if (!term || event.nativeEvent.isComposing) return
    if (event.key === 'Enter') {
      event.preventDefault()
      if (matches.length) select(matches[index].id,true)
      else openFeatures(query)
    } else if (matches.length && ['ArrowDown','ArrowUp'].includes(event.key)) {
      event.preventDefault()
      const next = Math.max(0,Math.min(index + (event.key === 'ArrowDown' ? 1 : -1),matches.length - 1))
      setActive(next)
      if (next >= limit) setLimit(limit + page)
      requestAnimationFrame(() => list.current?.querySelector('[data-active]')?.scrollIntoView({block:'nearest'}))
    }
  }
  return <div className="graph-search">
    <input type="search" placeholder="Find a file…" aria-label="Find a file" value={query}
      onChange={e => change(e.target.value)} onKeyDown={navigate} />
    {term && <div className="graph-results" ref={list}>
      <button onClick={() => openFeatures(query)}>Search features for “{query}”</button>
      <p role="status">{matches.length ? (index+1) + ' of ' + matches.length + ' · ↑ ↓ to choose · Enter to open' : 'No matching files'}</p>
      {matches.slice(0,limit).map((n,i) => <button key={n.id} data-active={i===index || undefined}
        onClick={() => select(n.id,true)}>{n.id}</button>)}
      {matches.length > limit && <button onClick={() => setLimit(limit+page)}>Show more files</button>}
    </div>}
  </div>
}
