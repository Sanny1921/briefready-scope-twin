import { useEffect, useRef, useState } from 'react'
import GuideButton from '../guide/GuideButton.jsx'
import { useTour } from '../guide/TourContext.jsx'

export default function Header({ title, fingerprint, hasRun, onNewBrief, onProjects, projectCount, onAddons, onSimulateSection, onScenarios, onExport, onPersonas }) {
  const [menuOpen, setMenuOpen] = useState(false)
  const actionsRef = useRef(null)

  // A phone gets one button that holds the rest, and it closes on its own when
  // the user taps anywhere else or presses Escape.
  useEffect(() => {
    if (!menuOpen) return undefined
    const onPointerDown = (event) => {
      if (actionsRef.current && !actionsRef.current.contains(event.target)) setMenuOpen(false)
    }
    const onKeyDown = (event) => {
      if (event.key === 'Escape') setMenuOpen(false)
    }
    document.addEventListener('mousedown', onPointerDown)
    document.addEventListener('touchstart', onPointerDown)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('mousedown', onPointerDown)
      document.removeEventListener('touchstart', onPointerDown)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [menuOpen])

  // A window widened past the phone breakpoint has no burger, so the menu it
  // opened must not stay on screen.
  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return undefined
    const wide = window.matchMedia('(min-width: 821px)')
    const onChange = () => {
      if (wide.matches) setMenuOpen(false)
    }
    wide.addEventListener('change', onChange)
    return () => wide.removeEventListener('change', onChange)
  }, [])

  const pick = (action) => () => {
    setMenuOpen(false)
    action()
  }

  const showPersonas = Boolean(hasRun && onPersonas)
  const showAddons = Boolean(hasRun && onAddons)
  const showScenarios = Boolean(hasRun && onScenarios)
  const showExport = Boolean(hasRun && onExport)
  const { openPanel } = useTour()

  return (
    <header className="s-top">
      <span className="s-mark" aria-hidden="true">
        <svg width="14" height="14" viewBox="0 0 14 14" fill="none">
          <path d="M2.5 4h9M2.5 7h6M2.5 10h7.5" stroke="#FFFFFF" strokeWidth="1.8" strokeLinecap="round" />
        </svg>
      </span>
      <span className="s-brand">BriefReady</span>
      <span className="s-chip">Scope Twin</span>

      {hasRun ? (
        <div className="s-crumb">
          <span>/</span>
          <b>{title}</b>
          <span>/</span>
          <span>baseline {fingerprint}</span>
        </div>
      ) : (
        <div className="s-crumb">
          <span>/</span>
          <span>new brief</span>
        </div>
      )}

      <span className="s-spacer" />

      <div className="s-top-actions" ref={actionsRef}>
        <GuideButton />

        {showPersonas ? (
          <button
            type="button"
            className="s-btn s-btn-ghost s-top-inline"
            style={{ height: 33, padding: '0 13px' }}
            data-tour="personas"
            onClick={onPersonas}
          >
            Five reviewers
          </button>
        ) : null}

        {showAddons ? (
          <button
            type="button"
            className="s-btn s-btn-ghost s-top-inline s-addons-btn"
            style={{ height: 33, padding: '0 13px' }}
            onClick={onAddons}
          >
            Add-ons
          </button>
        ) : null}

        {showScenarios ? (
          <button
            type="button"
            className="s-btn s-btn-ghost s-top-inline"
            style={{ height: 33, padding: '0 13px' }}
            onClick={onScenarios}
          >
            Scenarios
          </button>
        ) : null}

        {showExport ? (
          <button
            type="button"
            className="s-btn s-btn-ghost s-top-inline"
            style={{ height: 33, padding: '0 13px' }}
            onClick={onExport}
          >
            Export
          </button>
        ) : null}

        <button
          type="button"
          className="s-btn s-btn-ghost s-top-inline"
          style={{ height: 33, padding: '0 13px' }}
          onClick={onProjects}
        >
          Projects{projectCount ? ' · ' + projectCount : ''}
        </button>

        <button
          type="button"
          className="s-btn s-btn-ghost s-top-inline"
          style={{ height: 33, padding: '0 13px' }}
          onClick={onNewBrief}
        >
          New brief
        </button>

        <button
          type="button"
          className="s-burger"
          aria-label="Menu"
          aria-haspopup="true"
          aria-expanded={menuOpen ? 'true' : 'false'}
          onClick={() => setMenuOpen((open) => !open)}
        >
          <span />
          <span />
          <span />
        </button>

        {menuOpen ? (
          <div className="s-menu" role="menu">
            <button type="button" role="menuitem" className="s-menu-item" onClick={pick(openPanel)}>
              User guide
            </button>
            {showPersonas ? (
              <button type="button" role="menuitem" className="s-menu-item" onClick={pick(onPersonas)}>
                Five reviewers
              </button>
            ) : null}
            {showAddons ? (
              <button type="button" role="menuitem" className="s-menu-item" onClick={pick(onAddons)}>
                Add-ons
              </button>
            ) : null}
            {showScenarios ? (
              <button type="button" role="menuitem" className="s-menu-item" onClick={pick(onScenarios)}>
                Scenarios
              </button>
            ) : null}
            {showExport ? (
              <button type="button" role="menuitem" className="s-menu-item" onClick={pick(onExport)}>
                Export the brief
              </button>
            ) : null}
            {showAddons && onSimulateSection ? (
              <button type="button" role="menuitem" className="s-menu-item" onClick={pick(onSimulateSection)}>
                Simulate a change
              </button>
            ) : null}
            <button type="button" role="menuitem" className="s-menu-item" onClick={pick(onProjects)}>
              Projects{projectCount ? ' · ' + projectCount : ''}
            </button>
            <button type="button" role="menuitem" className="s-menu-item" onClick={pick(onNewBrief)}>
              New brief
            </button>
          </div>
        ) : null}
      </div>
    </header>
  )
}
