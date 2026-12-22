export default function ScopeTwin({ change, onChange, onSimulate, loading, baselineFingerprint, error }) {
  return (
    <section className="scope-twin" aria-labelledby="scope-twin-heading">
      <div className="scope-twin-inner">
        <div className="row" style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
          <div>
            <div className="scope-twin-eyebrow">Step 4 · Add one requirement</div>
            <h2 className="scope-twin-title" id="scope-twin-heading">
              Test a scope change
            </h2>
            <p className="scope-twin-desc">
              Add one new requirement to see how it affects your existing project scope.
            </p>
          </div>
          <span className="locked" title="The simulation runs on an isolated copy of the project.">
            <svg width="11" height="11" viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <rect x="4" y="10" width="16" height="10" rx="2.5" stroke="currentColor" strokeWidth="2" />
              <path d="M8 10V7.5a4 4 0 0 1 8 0V10" stroke="currentColor" strokeWidth="2" />
            </svg>
            Baseline locked
            {baselineFingerprint ? <span className="mono">· {baselineFingerprint}</span> : null}
          </span>
        </div>

        <div className="scope-twin-field">
          <label className="sr-only" htmlFor="change-input">
            New requirement
          </label>
          <input
            id="change-input"
            type="text"
            value={change}
            onChange={(event) => onChange(event.target.value)}
            placeholder="Describe one new requirement..."
            onKeyDown={(event) => {
              if (event.key === 'Enter' && !loading && change.trim().length >= 4) onSimulate()
            }}
          />
          <button
            type="button"
            className="btn btn-primary"
            onClick={onSimulate}
            disabled={loading || change.trim().length < 4}
          >
            {loading ? <span className="spin" aria-hidden="true" /> : null}
            {loading ? 'Simulating…' : 'Simulate impact'}
          </button>
        </div>

        <div className="row" style={{ marginTop: 12, gap: 16 }}>
          <span className="helper">This requirement is hypothetical until you apply it. The original brief stays locked.</span>
          <button
            type="button"
            className="link-inline"
            onClick={() => onChange('Include subscription payments with recurring billing.')}
          >
            Use the example change
          </button>
        </div>

        {loading ? (
          <div className="sim-loading" role="status" aria-live="polite">
            <span className="spin" aria-hidden="true" />
            <div>
              <div className="h-card">Simulating the impact of this change…</div>
              <p>The baseline stays locked while the dependency graph and effort are recomputed.</p>
            </div>
          </div>
        ) : null}

        {error ? (
          <div className="error-box" role="alert" style={{ marginTop: 12 }}>
            {error}
          </div>
        ) : null}
      </div>
    </section>
  )
}
