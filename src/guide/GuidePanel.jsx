import { useEffect, useMemo, useRef, useState } from 'react'
import { GUIDE_SECTIONS } from './guideContent.js'

export default function GuidePanel({ onClose, onStart, onResume, onRestart, status, resumeStep, totalSteps }) {
  const [query, setQuery] = useState('')
  const [openId, setOpenId] = useState('getting-started')
  const searchRef = useRef(null)

  useEffect(() => {
    const timer = setTimeout(() => searchRef.current && searchRef.current.focus({ preventScroll: true }), 40)
    return () => clearTimeout(timer)
  }, [])

  useEffect(() => {
    const onKey = (event) => {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  const term = query.trim().toLowerCase()
  const sections = useMemo(() => {
    if (!term) return GUIDE_SECTIONS
    return GUIDE_SECTIONS.filter((section) =>
      `${section.title} ${section.intro} ${section.points.join(' ')}`.toLowerCase().includes(term),
    )
  }, [term])

  const revealSection = (id) => {
    // A section opened near the bottom of the panel would show its body off
    // screen, which reads as nothing happening.
    requestAnimationFrame(() => {
      const node = document.getElementById(`guide-sec-${id}`)
      if (node && node.scrollIntoView) node.scrollIntoView({ block: 'start', behavior: 'smooth' })
    })
  }

  // A search result is a way into the guide, not a toggle: pressing one clears
  // the search and opens the section it names, so the press does what the row
  // looks like it will do.
  const chooseSection = (id) => {
    if (term) {
      setQuery('')
      setOpenId(id)
      setTimeout(() => revealSection(id), 60)
      return
    }
    setOpenId((current) => {
      const next = current === id ? '' : id
      if (next) revealSection(id)
      return next
    })
  }

  const tourLine =
    status === 'tour'
      ? 'The tour is open on screen. Leave it and come back here whenever you like.'
      : resumeStep > 0
        ? `You stopped at step ${Math.min(resumeStep + 1, totalSteps)}. Pick it up where you left off.`
        : `${totalSteps} short steps over the real interface, about two minutes.`

  return (
    <div className="guide-drawer-backdrop" role="presentation" onClick={onClose}>
      <aside
        className="guide-drawer"
        role="dialog"
        aria-modal="true"
        aria-labelledby="guide-panel-title"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="guide-drawer-top">
          <div>
            <span className="guide-eyebrow">Help</span>
            <h2 id="guide-panel-title">User guide</h2>
          </div>
          <button type="button" className="guide-x" onClick={onClose} aria-label="Close the user guide">
            <svg width="12" height="12" viewBox="0 0 12 12" fill="none" aria-hidden="true">
              <path d="M2 2l8 8M10 2l-8 8" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
            </svg>
          </button>
        </div>

        <div className="guide-drawer-tour">
          <div className="guide-drawer-tour-text">
            <b>Guided tour</b>
            <span>{tourLine}</span>
          </div>
          <div className="guide-drawer-tour-actions">
            {status === 'tour' ? (
              <button type="button" className="guide-btn guide-btn-primary" onClick={onResume}>
                Back to the tour
              </button>
            ) : resumeStep > 0 ? (
              <>
                <button type="button" className="guide-btn guide-btn-primary" onClick={onResume}>
                  Resume · step {Math.min(resumeStep + 1, totalSteps)}
                </button>
                <button type="button" className="guide-btn guide-btn-ghost" onClick={onRestart}>
                  Start over
                </button>
              </>
            ) : (
              <button type="button" className="guide-btn guide-btn-primary" onClick={onStart}>
                Start guided tour
              </button>
            )}
          </div>
        </div>

        <label className="guide-search">
          <svg width="14" height="14" viewBox="0 0 14 14" fill="none" aria-hidden="true">
            <circle cx="6" cy="6" r="4.2" stroke="currentColor" strokeWidth="1.5" />
            <path d="M9.2 9.2L12 12" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
          </svg>
          <input
            ref={searchRef}
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search the guide"
            aria-label="Search the user guide"
          />
          {query ? (
            <button type="button" className="guide-search-clear" onClick={() => setQuery('')} aria-label="Clear the search">
              Clear
            </button>
          ) : null}
        </label>

        <div className="guide-drawer-body">
          {sections.length === 0 ? (
            <p className="guide-empty">
              Nothing in the guide matches “{query.trim()}”. Try a shorter word, such as graph, effort or simulate.
            </p>
          ) : null}

          {sections.map((section) => {
            const open = term ? true : openId === section.id
            return (
              <section
                key={section.id}
                id={`guide-sec-${section.id}`}
                className="guide-section"
                data-open={open ? 'true' : 'false'}
                aria-current={open ? 'true' : undefined}
              >
                <button
                  type="button"
                  className="guide-section-head"
                  aria-expanded={open}
                  onClick={() => chooseSection(section.id)}
                >
                  <span>{section.title}</span>
                  <span className="guide-section-mark" aria-hidden="true">
                    <svg width="10" height="10" viewBox="0 0 10 10" fill="none">
                      <path d="M2.4 3.8L5 6.4l2.6-2.6" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
                    </svg>
                  </span>
                </button>
                {open ? (
                  <div className="guide-section-body">
                    <p className="guide-section-intro">{section.intro}</p>
                    <ul className="guide-points">
                      {section.points.map((point) => (
                        <li key={point}>{point}</li>
                      ))}
                    </ul>
                    {section.stepId ? (
                      <button type="button" className="guide-inline-link guide-showme" onClick={() => onStart(section.stepId)}>
                        Show me in the app
                        <svg width="12" height="12" viewBox="0 0 12 12" fill="none" aria-hidden="true">
                          <path d="M2 6h7M6 3l3 3-3 3" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
                        </svg>
                      </button>
                    ) : null}
                  </div>
                ) : null}
              </section>
            )
          })}
        </div>

        <div className="guide-drawer-foot">
          <button type="button" className="guide-inline-link guide-restart" onClick={onRestart}>
            <svg width="13" height="13" viewBox="0 0 14 14" fill="none" aria-hidden="true">
              <path d="M12.2 7a5.2 5.2 0 1 1-1.6-3.7" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
              <path d="M12.4 1.9v3.4H9" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
            Restart the walkthrough from the beginning
          </button>
        </div>
      </aside>
    </div>
  )
}
