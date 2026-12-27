import { useEffect, useMemo, useRef, useState } from 'react'

const DOT = {
  confirmed: 'var(--confirmed)',
  unclear: 'var(--unclear)',
  missing: 'var(--missing)',
  proposed: 'var(--proposed)',
}

const FILTERS = [
  { key: 'all', label: 'All' },
  { key: 'confirmed', label: 'Confirmed' },
  { key: 'unclear', label: 'Unclear' },
  { key: 'missing', label: 'Missing' },
]

/*
  The requirements list, kept whole and moved off the page into a drawer the
  graph toolbar opens. It reads the same requirement objects the canvas and the
  inspector read, so a click here selects the same node everywhere.

  The drawer floats over the workspace and takes no width from the graph, so
  opening it never re-lays out the canvas.
*/
export default function RequirementsDrawer({ open, onClose, requirements = [], selectedId, onSelect, title }) {
  const [query, setQuery] = useState('')
  const [status, setStatus] = useState('all')
  const panelRef = useRef(null)

  useEffect(() => {
    if (!open) return undefined
    const onKey = (event) => {
      if (event.key === 'Escape') onClose()
    }
    const onPointerDown = (event) => {
      if (panelRef.current && !panelRef.current.contains(event.target)) {
        // The toolbar button that opened the drawer owns its own toggle.
        const owner = event.target.closest && event.target.closest('[data-tour="requirements"]')
        if (!owner) onClose()
      }
    }
    document.addEventListener('keydown', onKey)
    document.addEventListener('mousedown', onPointerDown)
    document.addEventListener('touchstart', onPointerDown)
    return () => {
      document.removeEventListener('keydown', onKey)
      document.removeEventListener('mousedown', onPointerDown)
      document.removeEventListener('touchstart', onPointerDown)
    }
  }, [open, onClose])

  const shown = useMemo(() => {
    const needle = query.trim().toLowerCase()
    return requirements.filter((req) => {
      const key = req.proposed ? 'proposed' : req.status
      if (status !== 'all' && key !== status) return false
      if (!needle) return true
      return `${req.id} ${req.title} ${req.category}`.toLowerCase().includes(needle)
    })
  }, [requirements, query, status])

  return (
    <div
      className="s-drawer"
      id="requirements-drawer"
      ref={panelRef}
      data-open={open ? 'true' : 'false'}
      role="dialog"
      aria-label="Requirements"
      aria-hidden={open ? undefined : 'true'}
    >
      <div className="s-drawer-top">
        <div>
          <div className="s-drawer-title">Requirements</div>
          <div className="s-drawer-sub">
            {title || 'This project'} · {requirements.length}
          </div>
        </div>
        <button type="button" className="s-drawer-close" onClick={onClose} aria-label="Close the requirements list">
          <svg width="14" height="14" viewBox="0 0 14 14" fill="none" aria-hidden="true">
            <path d="M3.5 3.5l7 7M10.5 3.5l-7 7" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
          </svg>
        </button>
      </div>

      <div className="s-drawer-search">
        <svg width="13" height="13" viewBox="0 0 14 14" fill="none" aria-hidden="true">
          <circle cx="6.2" cy="6.2" r="3.9" stroke="currentColor" strokeWidth="1.4" />
          <path d="M9.2 9.2 12 12" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
        </svg>
        <input
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Search requirements"
          aria-label="Search requirements"
        />
      </div>

      <div className="s-drawer-filters" role="group" aria-label="Show only this status">
        {FILTERS.map((item) => (
          <button
            key={item.key}
            type="button"
            className="s-filter s-filter-sm"
            data-active={status === item.key ? 'true' : 'false'}
            aria-pressed={status === item.key}
            onClick={() => setStatus(item.key)}
          >
            {item.label}
          </button>
        ))}
      </div>

      <ul className="s-req-list" data-tour="requirements-list">
        {shown.length === 0 ? (
          <li className="s-req-none">
            {requirements.length === 0
              ? 'No requirements read yet. The analysis is still running, or the brief needs a sentence more.'
              : 'No requirement matches that. Clear the search to see them all.'}
          </li>
        ) : null}
        {shown.map((req) => (
          <li key={req.id}>
            <button
              type="button"
              className="s-req-row"
              data-active={selectedId === req.id ? 'true' : 'false'}
              onClick={() => {
                onSelect(req.id)
                if (typeof window !== 'undefined' && window.innerWidth <= 820) onClose()
              }}
            >
              <span className="s-req-dot" style={{ background: DOT[req.proposed ? 'proposed' : req.status] || DOT.proposed }} aria-hidden="true" />
              <span className="s-req-text">
                <span className="s-req-title">{req.title}</span>
                <span className="s-req-meta">
                  <span className="s-req-id">{req.id}</span> · {req.category}
                </span>
              </span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  )
}
