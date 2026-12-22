const EXAMPLE_REQUIREMENTS = ['Pay online before pickup', 'SMS when the order is ready']

export default function ScopeTwin({ change, onChange, onSimulate, loading, error }) {
  const ready = change.trim().length >= 4 && !loading
  // Examples are a writing aid: they fill the field and nothing else.
  const showExamples = change.trim().length === 0 && !loading

  return (
    <div className="s-bar">
      <div className="s-bar-label">Add one requirement</div>
      <div className="s-bar-main">
        {showExamples ? (
          <div className="s-bar-examples">
            <span className="s-bar-examples-label">Try one</span>
            {EXAMPLE_REQUIREMENTS.map((example) => (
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
            className="s-input"
            type="text"
            value={change}
            onChange={(event) => onChange(event.target.value)}
            placeholder="Describe one new requirement…"
            onKeyDown={(event) => {
              if (event.key === 'Enter' && ready) onSimulate()
            }}
          />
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
      </div>
      {error ? (
        <div className="error-box" role="alert" style={{ marginTop: 8, padding: '8px 10px', fontSize: 12 }}>
          {error}
        </div>
      ) : null}
    </div>
  )
}
