import { useEffect, useRef, useState } from 'react'
import Failure from './Failure.jsx'

/*
  The simulation, reduced to one bar at the foot of the workspace: what it does,
  one field, one button. The suggestions the analysis produced sit behind the
  Try one control and only ever fill the field.

  The bar measures itself and publishes --composer-h, because the toast and the
  reopen pill have to sit clear of it whatever height it takes.
*/
export default function SimulationCommandBar({
  change,
  onChange,
  onSimulate,
  loading,
  error,
  onRetry,
  onStartOver,
  suggestions = [],
  onFocusField,
}) {
  const ready = change.trim().length >= 4 && !loading
  const [tryOneOpen, setTryOneOpen] = useState(false)
  const barRef = useRef(null)
  const popRef = useRef(null)

  useEffect(() => {
    const node = barRef.current
    if (!node || typeof ResizeObserver === 'undefined') return undefined
    const publish = () => {
      document.documentElement.style.setProperty('--composer-h', `${Math.round(node.offsetHeight)}px`)
    }
    publish()
    const observer = new ResizeObserver(publish)
    observer.observe(node)
    window.addEventListener('resize', publish)
    window.addEventListener('orientationchange', publish)
    return () => {
      observer.disconnect()
      window.removeEventListener('resize', publish)
      window.removeEventListener('orientationchange', publish)
    }
  }, [loading, error, tryOneOpen])

  useEffect(() => {
    if (!tryOneOpen) return undefined
    const onPointerDown = (event) => {
      if (popRef.current && !popRef.current.contains(event.target)) setTryOneOpen(false)
    }
    const onKey = (event) => {
      if (event.key === 'Escape') setTryOneOpen(false)
    }
    document.addEventListener('mousedown', onPointerDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onPointerDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [tryOneOpen])

  return (
    <section className="s-bar" ref={barRef} aria-labelledby="simulate-heading" data-tour="simulate">
      <div className="s-bar-lead">
        <span className="s-bar-spark" aria-hidden="true">
          <svg width="15" height="15" viewBox="0 0 16 16" fill="none">
            <path
              d="M8 1.8l1.5 4.1 4.1 1.5-4.1 1.5L8 13l-1.5-4.1L2.4 7.4l4.1-1.5L8 1.8Z"
              stroke="currentColor"
              strokeWidth="1.3"
              strokeLinejoin="round"
            />
            <path d="M12.6 11.2l.6 1.6 1.6.6-1.6.6-.6 1.6-.6-1.6-1.6-.6 1.6-.6.6-1.6Z" fill="currentColor" opacity=".55" />
          </svg>
        </span>
        <div className="s-bar-copy">
          <h2 id="simulate-heading">Simulate a scope change</h2>
          <p>Add one requirement and see what it does to the project. Nothing changes until you apply it.</p>
        </div>
      </div>

      <div className="s-bar-field">
        <label className="sr-only" htmlFor="change-input">
          New requirement
        </label>
        <input
          id="change-input"
          data-tour="change-input"
          data-has-text={change.trim() ? 'true' : 'false'}
          className="s-input"
          type="text"
          value={change}
          onChange={(event) => onChange(event.target.value)}
          onFocus={onFocusField}
          placeholder="e.g. Add a delivery slot selector to checkout"
          onKeyDown={(event) => {
            if (event.key === 'Enter' && ready) onSimulate()
          }}
        />
        {suggestions.length ? (
          <div className="s-tryone-wrap" ref={popRef}>
            <button
              type="button"
              className="s-tryone"
              aria-expanded={tryOneOpen ? 'true' : 'false'}
              onClick={() => setTryOneOpen((value) => !value)}
              title="Examples from this brief"
            >
              Try one
              <svg width="9" height="9" viewBox="0 0 10 10" fill="none" aria-hidden="true">
                <path d="M2.5 6.2 5 3.7l2.5 2.5" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
              </svg>
            </button>
            {tryOneOpen ? (
              <div className="s-tryone-pop" role="list">
                {suggestions.map((example) => (
                  <button
                    key={example}
                    type="button"
                    className="s-tryone-item"
                    onClick={() => {
                      onChange(example)
                      setTryOneOpen(false)
                    }}
                  >
                    {example}
                  </button>
                ))}
              </div>
            ) : null}
          </div>
        ) : null}
        <button
          type="button"
          className="s-btn s-btn-primary"
          data-tour="simulate-button"
          onClick={onSimulate}
          disabled={!ready}
          aria-label={loading ? 'Simulating impact' : 'Simulate impact'}
        >
          <span className="s-btn-label">{loading ? 'Simulating…' : 'Simulate impact'}</span>
          {loading ? null : (
            <svg width="12" height="12" viewBox="0 0 12 12" fill="none" aria-hidden="true">
              <path d="M2 6h7M6 3l3 3-3 3" stroke="#FFFFFF" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          )}
        </button>
      </div>

      {loading ? (
        <p className="s-bar-note">Simulating the change usually takes a few seconds. Your project is not touched until you apply it.</p>
      ) : null}

      {error ? (
        <div className="s-bar-error">
          <Failure
            compact
            title="The change was not simulated"
            sentence={error.sentence}
            onRetry={onRetry}
            onStartOver={onStartOver}
          />
        </div>
      ) : null}
    </section>
  )
}
