import PipelineStatus from './PipelineStatus.jsx'

export default function BriefCard({ brief, onChange, onAnalyse, onExample, loading, engine, error, stage }) {
  return (
    <div className="panel p-5 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="eyebrow">Step 1 · Paste the brief</div>
          <h2 className="h-section mt-1">What the client actually wrote</h2>
        </div>
        {engine ? (
          <span className={`pill ${engine.ai ? 'pill-confirmed' : 'pill-neutral'}`} title={engine.detail}>
            {engine.ai ? `${engine.label}${engine.model ? ` · ${engine.model}` : ''}` : engine.fast ? 'Rules pass · asking the model…' : 'Rules engine'}
          </span>
        ) : null}
      </div>

      <textarea
        className="mt-4"
        rows={4}
        value={brief}
        onChange={(event) => onChange(event.target.value)}
        placeholder="Paste the client brief here…"
        aria-label="Project brief"
      />

      <PipelineStatus stage={stage} />

      <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <button type="button" className="btn btn-ghost btn-sm" onClick={onExample} disabled={loading}>
            Use example brief
          </button>
          <span className="text-[11.5px] text-[var(--muted)]">{brief.trim().length} characters</span>
        </div>
        <button type="button" className="btn btn-primary" onClick={onAnalyse} disabled={loading || brief.trim().length < 12}>
          {loading ? <span className="spin" aria-hidden="true" /> : null}
          {loading ? 'Analysing…' : 'Analyse brief'}
        </button>
      </div>

      {error ? (
        <div className="mt-3 rounded-xl border border-red-500/40 bg-red-500/10 px-3 py-2 text-[12.5px] text-red-200">
          {error}
        </div>
      ) : null}

      {engine && (!stage || stage.done) ? (
        <div className="mt-3 text-[11.5px] leading-relaxed text-[var(--muted)]">{engine.detail}</div>
      ) : null}
    </div>
  )
}
