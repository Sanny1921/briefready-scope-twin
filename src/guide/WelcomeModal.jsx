import { useEffect, useRef } from 'react'
import BriefVisual from './BriefVisual.jsx'
import { WELCOME } from './tourConfig.js'

export default function WelcomeModal({ onStart, onExplore, onClose, totalSteps = 0 }) {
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
        className="guide-modal guide-welcome"
        role="dialog"
        aria-modal="true"
        aria-labelledby="guide-welcome-title"
        aria-describedby="guide-welcome-desc"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="guide-welcome-head">
          <span className="guide-badge">
            <span className="guide-badge-dot" aria-hidden="true" />
            Scope Twin
          </span>
          <button type="button" className="guide-x" onClick={onClose} aria-label="Close the welcome">
            <svg width="12" height="12" viewBox="0 0 12 12" fill="none" aria-hidden="true">
              <path d="M2 2l8 8M10 2l-8 8" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
            </svg>
          </button>
        </div>

        <div className="guide-welcome-visual">
          <BriefVisual />
        </div>

        <h2 id="guide-welcome-title" className="guide-welcome-title">
          {WELCOME.title}
        </h2>
        <p className="guide-welcome-sub">{WELCOME.subtitle}</p>
        <p id="guide-welcome-desc" className="guide-welcome-desc">
          {WELCOME.description}
        </p>

        <div className="guide-welcome-actions">
          <button type="button" ref={primaryRef} className="guide-btn guide-btn-primary guide-btn-lg" onClick={onStart}>
            {WELCOME.primary}
            <svg width="13" height="13" viewBox="0 0 12 12" fill="none" aria-hidden="true">
              <path d="M2 6h7M6 3l3 3-3 3" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>
          <button type="button" className="guide-btn guide-btn-ghost guide-btn-lg" onClick={onExplore}>
            {WELCOME.secondary}
          </button>
        </div>

        <p className="guide-welcome-foot">
          {totalSteps ? `${totalSteps} short steps` : 'A few short steps'}, about two minutes. You can leave at any
          point and pick it up again from Guide.
        </p>
      </div>
    </div>
  )
}
