import { useEffect, useRef, useState } from 'react'

// Three requirements a judge can drop in without inventing one. They only
// fill the field; the simulation starts on the Simulate impact tap.
export const EXAMPLE_CHANGES = [
  'Customers should be able to pay online before pickup',
  'Send an SMS when the order is ready',
  'Customers can cancel an order before pickup',
]

export default function ScopeTwin({ change, onChange, onSimulate, loading, error }) {
  const ready = change.trim().length >= 4 && !loading
  const [menuOpen, setMenuOpen] = useState(false)
  const wrapRef = useRef(null)

  useEffect(() => {
    if (!menuOpen) return undefined
    const onDown = (event) => {
      if (wrapRef.current && !wrapRef.current.contains(event.target)) setMenuOpen(false)
    }
    const onKey = (event) => {
      if (event.key === 'Escape') setMenuOpen(false)
    }
    document.addEventListener('pointerdown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('pointerdown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [menuOpen])

  useEffect(() => {
    if (loading) setMenuOpen(false)
  }, [loading])

  return (
    <div className="s-bar">
      <div className="s-bar-label">Add one requirement</div>
      <div className="s-bar-field">
        <label className="sr-only" htmlFor="change-input">
          New requirement
        </label>
        <input
          id="change-input"
          className="s-input"
          type="text"
          value={change}
          onChange={(event) => onChange(event.target.value)}
          placeholder="Describe one new requirement…"
          onKeyDown={(event) => {
            if (event.key === 'Enter' && ready) onSimulate()
          }}
        />
        <div className="s-try" ref={wrapRef}>
          <button
            type="button"
            className="s-btn s-btn-ghost s-try-btn"
            onClick={() => setMenuOpen((open) => !open)}
            aria-expanded={menuOpen}
            aria-haspopup="menu"
            disabled={loading}
          >
            Try one
          </button>
          {menuOpen ? (
            <div className="s-try-menu" role="menu" aria-label="Example requirements">
              <div className="s-try-head">Example requirements</div>
              {EXAMPLE_CHANGES.map((example) => (
                <button
                  key={example}
                  type="button"
                  role="menuitem"
                  className="s-try-item"
                  onClick={() => {
                    onChange(example)
                    setMenuOpen(false)
                  }}
                >
                  {example}
                </button>
              ))}
              <div className="s-try-foot">Fills the field only. Nothing runs until you tap Simulate impact.</div>
            </div>
          ) : null}
        </div>
        <button
          type="button"
          className="s-btn s-btn-primary"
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
      {error ? (
        <div className="error-box" role="alert" style={{ marginTop: 8, padding: '8px 10px', fontSize: 12 }}>
          {error}
        </div>
      ) : null}
    </div>
  )
}
