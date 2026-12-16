import { useEffect, useState } from 'react'

export function useMapLayout(data) {
  const [result, setResult] = useState(null)
  // A source edit that keeps the same topology needs no new layout.
  const key = JSON.stringify({
    paths: [...data.groups.keys()],
    links: data.links.map(({ source, target }) => ({ source, target })),
  })
  useEffect(() => {
    const request = JSON.parse(key)
    if (!request.paths.length) return
    const worker = new Worker(new URL('../lib/architecture.worker.mjs', import.meta.url), { type: 'module' })
    worker.onmessage = e => { setResult({ ...e.data, key }); worker.terminate() }
    worker.onerror = () => setResult({ key, error: 'Could not arrange the map. Refresh and try again.' })
    worker.postMessage(request)
    return () => worker.terminate()
  }, [key])
  return result?.key === key ? result : null
}
