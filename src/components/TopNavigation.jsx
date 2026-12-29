import { useEffect, useRef, useState } from 'react'
import GuideButton from '../guide/GuideButton.jsx'
import { formatSaved, summarise } from '../lib/projects.js'

/*
  One compact navigation bar for the whole workspace.

  Left: the brand, then the project the user is looking at with its baseline
  underneath. Right: the saved projects, everything secondary behind one menu,
  and the single orange action that matters on this screen.

  Nothing here is decorative. Every entry runs the action it names, and the
  actions that used to sit as separate buttons live in the overflow menu.
*/
export default function TopNavigation({
  title,
  meta,
  fingerprint,
  hasRun,
  projectCount = 0,
  projects = [],
  onOpenProject,
  onProjects,
  onNewBrief,
  onPersonas,
  onScenarios,
  onTeam,
  onShare,
  onSimulate,
  sim,
  applied,
  onOpenReport,
  onOpenBrief,
}) {
  const [menu, setMenu] = useState(null)
  const barRef = useRef(null)

  useEffect(() => {
    if (!menu) return undefined
    const onPointerDown = (event) => {
      if (barRef.current && !barRef.current.contains(event.target)) setMenu(null)
    }
    const onKeyDown = (event) => {
      if (event.key === 'Escape') setMenu(null)
    }
    document.addEventListener('mousedown', onPointerDown)
    document.addEventListener('touchstart', onPointerDown)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('mousedown', onPointerDown)
      document.removeEventListener('touchstart', onPointerDown)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [menu])

  // A window that widens past the phone breakpoint must not keep a menu that
  // was opened for the narrow layout.
  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return undefined
    const wide = window.matchMedia('(min-width: 821px)')
    const onChange = () => {
      if (wide.matches) setMenu(null)
    }
    wide.addEventListener('change', onChange)
    return () => wide.removeEventListener('change', onChange)
  }, [])

  const pick = (action) => () => {
    setMenu(null)
    if (action) action()
  }

  const recent = projects.slice(0, 5)
  // Everything that used to sit as its own button lives in this menu. The guide
  // is not one of them any more: it has one entry point, the Guide button.
  const moreItems = Boolean((hasRun && onPersonas) || (hasRun && onScenarios) || (hasRun && onTeam) || sim || applied)

  return (
    <header className="s-top" ref={barRef}>
      <div className="s-top-left">
        <span className="s-mark" aria-hidden="true">
          <svg width="15" height="15" viewBox="0 0 14 14" fill="none">
            <path d="M2.5 4h9M2.5 7h6M2.5 10h7.5" stroke="#FFFFFF" strokeWidth="1.9" strokeLinecap="round" />
          </svg>
        </span>
        <span className="s-brand">BriefReady</span>
        <span className="s-top-sep" aria-hidden="true" />
        <div className="s-project-head">
          <span className="s-project-name" title={title || 'New brief'}>
            {title || 'New brief'}
          </span>
          <span className="s-project-sub">{meta}</span>
        </div>
      </div>

      <span className="s-spacer" />

      <div className="s-top-actions">
        <GuideButton />

        {onNewBrief ? (
          <button
            type="button"
            className="s-nav-btn s-newbrief-btn"
            onClick={onNewBrief}
            aria-label="New brief"
            title="Start again with a new brief"
          >
            <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
              <path
                d="M8 3.2v9.6M3.2 8h9.6"
                stroke="currentColor"
                strokeWidth="1.4"
                strokeLinecap="round"
              />
            </svg>
            <span className="s-nav-label">New brief</span>
          </button>
        ) : null}

        {hasRun && onShare ? (
          <button
            type="button"
            className="s-nav-btn s-share-btn"
            onClick={onShare}
            title="Send this brief to the client: a share link, a PDF or Word"
          >
            <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
              <path
                d="M8 10.5V2.6m0 0L5.2 5.4M8 2.6l2.8 2.8M3.2 9.6v2.6c0 .7.5 1.2 1.2 1.2h7.2c.7 0 1.2-.5 1.2-1.2V9.6"
                stroke="currentColor"
                strokeWidth="1.3"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
            <span className="s-nav-label">Share</span>
          </button>
        ) : null}

        <div className="s-menu-wrap">
          <button
            type="button"
            className="s-nav-btn"
            aria-haspopup="menu"
            aria-expanded={menu === 'projects' ? 'true' : 'false'}
            aria-label={projectCount ? `Projects, ${projectCount} saved` : 'Projects'}
            onClick={() => setMenu((current) => (current === 'projects' ? null : 'projects'))}
          >
            <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
              <path
                d="M2 4.6c0-.8.6-1.4 1.4-1.4h2.3l1.3 1.5h5.6c.8 0 1.4.6 1.4 1.4v5.9c0 .8-.6 1.4-1.4 1.4H3.4c-.8 0-1.4-.6-1.4-1.4V4.6Z"
                stroke="currentColor"
                strokeWidth="1.3"
                strokeLinejoin="round"
              />
            </svg>
            <span className="s-nav-label">Projects</span>
            {projectCount ? <span className="s-nav-count">{projectCount}</span> : null}
            <svg className="s-chev" width="10" height="10" viewBox="0 0 10 10" fill="none" aria-hidden="true">
              <path d="M2.5 4l2.5 2.5L7.5 4" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
            </svg>
          </button>

          {menu === 'projects' ? (
            <div className="s-menu s-menu-projects" role="menu" aria-label="Saved projects">
              {recent.length ? (
                recent.map((project) => {
                  const info = summarise(project.analysis, project.brief)
                  return (
                    <button
                      key={project.id}
                      type="button"
                      role="menuitem"
                      className="s-menu-item s-menu-project"
                      onClick={pick(() => onOpenProject(project.id))}
                    >
                      <span className="s-menu-project-title">{info.title}</span>
                      <span className="s-menu-project-meta">
                        {info.count} requirements · {formatSaved(project.savedAt)}
                      </span>
                    </button>
                  )
                })
              ) : (
                <div className="s-menu-note">
                  No saved projects yet. Every brief you analyse is kept on this device.
                </div>
              )}
              <div className="s-menu-div" />
              <button type="button" role="menuitem" className="s-menu-item" onClick={pick(onProjects)}>
                {projectCount > recent.length ? `All projects · ${projectCount}` : 'Manage projects'}
              </button>
            </div>
          ) : null}
        </div>

        {/* The overflow menu holds only what the other buttons do not: when
            it has nothing left in it, the button that opens it goes too. */}
        {moreItems ? (
          <div className="s-menu-wrap">
            <button
              type="button"
              className="s-nav-btn s-nav-icon"
              aria-haspopup="menu"
              aria-expanded={menu === 'more' ? 'true' : 'false'}
              aria-label="More actions"
              onClick={() => setMenu((current) => (current === 'more' ? null : 'more'))}
            >
              <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                <circle cx="3.4" cy="8" r="1.2" fill="currentColor" />
                <circle cx="8" cy="8" r="1.2" fill="currentColor" />
                <circle cx="12.6" cy="8" r="1.2" fill="currentColor" />
              </svg>
            </button>

            {menu === 'more' ? (
              <div className="s-menu s-menu-right" role="menu" aria-label="More actions">
                {hasRun && onPersonas ? (
                  <button type="button" role="menuitem" className="s-menu-item" onClick={pick(onPersonas)}>
                    Four reviewers
                  </button>
                ) : null}
                {hasRun && onScenarios ? (
                  <button type="button" role="menuitem" className="s-menu-item" onClick={pick(onScenarios)}>
                    Scenarios
                  </button>
                ) : null}
                {hasRun && onTeam ? (
                  <button type="button" role="menuitem" className="s-menu-item" onClick={pick(onTeam)}>
                    Team simulator
                  </button>
                ) : null}
                {sim ? (
                  <button type="button" role="menuitem" className="s-menu-item" onClick={pick(onOpenReport)}>
                    Simulation report
                  </button>
                ) : null}
                {applied ? (
                  <button type="button" role="menuitem" className="s-menu-item" onClick={pick(onOpenBrief)}>
                    Updated brief
                  </button>
                ) : null}
                <div className="s-menu-div" />
              </div>
            ) : null}
          </div>
        ) : null}

        <button
          type="button"
          className="s-btn s-btn-primary s-simulate-cta"
          onClick={onSimulate}
          disabled={!hasRun}
          title={hasRun ? 'Go to the change field' : 'Analyse a brief first'}
        >
          <svg width="13" height="13" viewBox="0 0 16 16" fill="none" aria-hidden="true">
            <path d="M5 3.2 12 8l-7 4.8V3.2Z" fill="currentColor" />
          </svg>
          <span className="s-simulate-label">Simulate change</span>
        </button>
      </div>

      <span className="sr-only">{fingerprint ? `Baseline ${fingerprint}` : ''}</span>
    </header>
  )
}
