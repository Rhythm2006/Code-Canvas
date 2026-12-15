import { useLayoutEffect, useRef } from 'react'

export default function WorkspaceDialog({ title, close, children, wide = false }) {
  const ref = useRef(null)
  useLayoutEffect(() => {
    const el = ref.current
    el.showModal()
    return () => el.close()
  }, [])
  return <dialog ref={ref} aria-label={title} className={'workspace-dialog' + (wide ? ' board-dialog' : '')}
    onCancel={e => { e.preventDefault(); close() }} onKeyDown={e => e.stopPropagation()}>
    {children}
  </dialog>
}
