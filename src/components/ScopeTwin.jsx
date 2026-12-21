export default function ScopeTwin({ change, onChange, onSimulate, loading, baselineFingerprint, error }) {
  return (
    <div className="panel p-5 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="eyebrow">Step 4 · Add one requirement</div>
          <h2 className="h-section mt-1">Add one requirement. See what it drags in.</h2>
        </div>
        <span className="pill pill-neutral" title="The simulation runs on an isolated copy of the project.">
          <svg width="11" height="11" viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <rect x="4" y="10" width="16" height="10" rx="2.5" stroke="currentColor" strokeWidth="2" />
            <path d="M8 10V7.5a4 4 0 0 1 8 0V10" stroke="currentColor" strokeWidth="2" />
          </svg>
          Baseline locked {baselineFingerprint ? <span className="mono">· {baselineFingerprint}</span> : null}
        </span>
      </div>

      <div className="mt-4 flex flex-col gap-2 sm:flex-row">
        <input
          type="text"
          value={change}
          onChange={(event) => onChange(event.target.value)}
          placeholder="Describe one new requirement…"
          aria-label="New requirement"
          onKeyDown={(event) => {
            if (event.key === 'Enter' && !loading) onSimulate()
          }}
        />
        <button type="button" className="btn btn-primary sm:w-auto" onClick={onSimulate} disabled={loading || change.trim().length < 4}>
          {loading ? <span className="spin" aria-hidden="true" /> : null}
          {loading ? 'Simulating…' : 'Simulate impact'}
        </button>
      </div>

      <div className="mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11.5px] text-[var(--muted)]">
        <span>Nothing is written to the original brief until you apply the change.</span>
        <button
          type="button"
          className="underline decoration-dotted underline-offset-2 hover:text-slate-200"
          onClick={() => onChange('Include subscription payments with recurring billing.')}
        >
          Use the example change
        </button>
      </div>

      {error ? (
        <div className="mt-3 rounded-xl border border-red-500/40 bg-red-500/10 px-3 py-2 text-[12.5px] text-red-200">
          {error}
        </div>
      ) : null}
    </div>
  )
}
