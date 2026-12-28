import { useEffect, useRef } from 'react'
import Failure from './Failure.jsx'

export default function ScopeTwin({ change, onChange, onSimulate, loading, error, onRetry, onStartOver, suggestions = [] }) {
  const ready = change.trim().length >= 4 && !loading
  // The field opens with the example requirement in it. The alternates stay
  // in view until the field holds something that is not that default, and
  // they only ever fill the field - nothing runs from here.
  const showExamples = !loading && change.trim().length === 0
  const barRef = useRef(null)

  // The floating controls above the composer (the reopen pill, the toast) sit
  // clear of it only if they know how tall it is. The composer changes height
  // when the TRY ONE row appears, wraps, or the phone's safe area changes, so
  // measure it instead of guessing a number.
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
  }, [showExamples, loading, error])

  return (
    <section className="s-bar" ref={barRef} aria-labelledby="simulate-heading" data-tour="simulate">
      <div className="s-bar-head">
        <h2 id="simulate-heading">Simulate a change</h2>
        <p>Add one requirement and see what it does to your project before you commit. Nothing changes until you apply it.</p>
      </div>
      <div className="s-bar-main">
        {showExamples ? (
          <div className="s-bar-examples">
            <span className="s-bar-examples-label">Try one</span>
            {suggestions.map((example) => (
              <button
                key={example}
                type="button"
                className="s-example"
                onClick={() => onChange(example)}
                aria-label={`Use example requirement: ${example}`}
              >
                {example}
              </button>
            ))}
          </div>
        ) : null}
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
            placeholder="Describe one new requirement the brief does not cover…"
            onKeyDown={(event) => {
              if (event.key === 'Enter' && ready) onSimulate()
            }}
          />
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
      </div>
      {loading ? (
        <p className="helper" style={{ marginTop: 8 }}>
          Simulating the change usually takes a few seconds. Your project is not touched until you apply it.
        </p>
      ) : null}

      {error ? (
        <div style={{ marginTop: 8 }}>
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
