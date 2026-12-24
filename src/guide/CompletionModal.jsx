import { useEffect, useRef } from 'react'
import { COMPLETION } from './tourConfig.js'

export default function CompletionModal({ onDashboard, onRestart, onClose }) {
  const primaryRef = useRef(null)

  useEffect(() => {
    const timer = setTimeout(() => primaryRef.current && primaryRef.current.focus({ preventScroll: true }), 40)
    return () => clearTimeout(timer)
  }, [])

  useEffect(() => {
    const onKey = (event) => {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  return (
    <div className="guide-backdrop" role="presentation" onClick={onClose}>
      <div
        className="guide-modal guide-complete"
        role="dialog"
        aria-modal="true"
        aria-labelledby="guide-complete-title"
        aria-describedby="guide-complete-desc"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="guide-complete-mark" aria-hidden="true">
          <svg width="26" height="26" viewBox="0 0 26 26" fill="none">
            <path d="M6 13.5l4.5 4.5L20 8.5" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </div>

        <h2 id="guide-complete-title" className="guide-complete-title">
          {COMPLETION.title}
        </h2>
        <p id="guide-complete-desc" className="guide-complete-desc">
          {COMPLETION.description}
        </p>

        <div className="guide-complete-actions">
          <button type="button" ref={primaryRef} className="guide-btn guide-btn-primary guide-btn-lg" onClick={onDashboard}>
            {COMPLETION.primary}
          </button>
          <button type="button" className="guide-btn guide-btn-ghost guide-btn-lg" onClick={onRestart}>
            {COMPLETION.secondary}
          </button>
        </div>
      </div>
    </div>
  )
}
