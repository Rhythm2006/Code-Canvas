import { useState } from 'react'

// Keep long inspector lists out of the DOM until requested, including
// lists inside closed <details> elements. Never drop underlying results.
export default function GraphList({ items, children }) {
  const [limit, setLimit] = useState(50)
  return <>
    {items.slice(0, limit).map(children)}
    {items.length > limit && <button type="button" onClick={() => setLimit(limit + 50)}>
      Show {Math.min(50, items.length - limit)} more · {items.length - limit} remaining
    </button>}
  </>
}
