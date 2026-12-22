import { useEffect } from 'react'

export default function Sheet({ title, onClose, children }) {
  useEffect(() => {
    const onKey = (event) => {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  return (
    <div className="s-sheet-backdrop" role="dialog" aria-modal="true" aria-label={title} onClick={onClose}>
      <div className="s-sheet" onClick={(event) => event.stopPropagation()}>
        <div className="s-sheet-top">
          <h2>{title}</h2>
          <span className="s-spacer" />
          <button type="button" className="s-btn s-btn-ghost" style={{ height: 30 }} onClick={onClose}>
            Close
          </button>
        </div>
        <div className="s-sheet-body">{children}</div>
      </div>
    </div>
  )
}
