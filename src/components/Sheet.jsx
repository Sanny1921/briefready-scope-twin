import { useEffect, useRef } from 'react'

// A sheet is a dialog: opening it moves focus inside, Tab stays inside while it
// is open, Escape closes it, and closing it puts focus back on whatever opened
// it. Without this a keyboard or screen-reader user lands on the page body and
// tabs from the top of the document.
const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'

export default function Sheet({ title, onClose, children }) {
  const panelRef = useRef(null)
  const returnTo = useRef(null)

  useEffect(() => {
    const openedBy = document.activeElement
    returnTo.current = openedBy && openedBy.focus ? openedBy : null
    const panel = panelRef.current
    if (panel) {
      const first = panel.querySelector(FOCUSABLE)
      ;(first || panel).focus({ preventScroll: true })
    }
    return () => {
      const back = returnTo.current
      if (back && document.contains(back) && back.focus) back.focus({ preventScroll: true })
    }
  }, [])

  useEffect(() => {
    const onKey = (event) => {
      if (event.key === 'Escape') {
        onClose()
        return
      }
      if (event.key !== 'Tab') return
      const panel = panelRef.current
      if (!panel) return
      const items = [...panel.querySelectorAll(FOCUSABLE)].filter((node) => node.offsetParent !== null)
      if (!items.length) return
      const first = items[0]
      const last = items[items.length - 1]
      if (event.shiftKey && (document.activeElement === first || document.activeElement === panel)) {
        event.preventDefault()
        last.focus()
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault()
        first.focus()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  return (
    <div className="s-sheet-backdrop" role="presentation" onClick={onClose}>
      <div
        className="s-sheet"
        role="dialog"
        aria-modal="true"
        aria-label={title}
        tabIndex={-1}
        ref={panelRef}
        onClick={(event) => event.stopPropagation()}
      >
        <div className="s-sheet-top">
          <h2>{title}</h2>
          <span className="s-spacer" />
          <button type="button" className="s-btn s-btn-ghost s-btn-sm" onClick={onClose}>
            Close
          </button>
        </div>
        <div className="s-sheet-body">{children}</div>
      </div>
    </div>
  )
}
