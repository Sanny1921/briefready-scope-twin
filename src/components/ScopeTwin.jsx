export default function ScopeTwin({ change, onChange, onSimulate, loading, error }) {
  const ready = change.trim().length >= 4 && !loading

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
        <button type="button" className="s-btn s-btn-primary" onClick={onSimulate} disabled={!ready}>
          {loading ? 'Simulating…' : 'Simulate impact'}
          {loading ? null : (
            <svg width="12" height="12" viewBox="0 0 12 12" fill="none" aria-hidden="true">
              <path d="M2 6h7M6 3l3 3-3 3" stroke="#1a1205" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          )}
        </button>
        <button
          type="button"
          className="s-btn s-btn-ghost"
          style={{ height: 38, flex: '0 0 auto' }}
          onClick={() => onChange('Include subscription payments with recurring billing.')}
          disabled={loading}
        >
          Example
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
