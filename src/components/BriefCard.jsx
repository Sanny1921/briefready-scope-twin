import PipelineStatus from './PipelineStatus.jsx'
import Failure from './Failure.jsx'

export default function BriefCard({ brief, onChange, onAnalyse, onExample, loading, engine, error, stage, onRetry, onStartOver, savedError }) {
  return (
    <section className="section section-write" aria-labelledby="brief-heading">
      <div className="section-head">
        <div>
          <div className="eyebrow">Step 1 · Paste the brief</div>
          <h2 className="h-section" id="brief-heading">
            Start with your client&apos;s brief
          </h2>
          <p className="section-desc">
            Paste the original project requirements to identify scope, gaps and dependencies.
          </p>
        </div>
        {engine ? (
          <span
            className={`pill ${engine.ai ? 'pill-confirmed' : 'pill-neutral'}`}
            title={engine.detail}
          >
            {engine.ai ? 'AI extraction' : engine.fast ? 'Rules pass · asking the model…' : 'Rule-based extraction'}
          </span>
        ) : null}
      </div>

      <div className="section-body">
        <label className="sr-only" htmlFor="brief-input">
          Project brief
        </label>
        <textarea
          id="brief-input"
          rows={6}
          value={brief}
          onChange={(event) => onChange(event.target.value)}
          placeholder="Paste the client brief here..."
        />

        <PipelineStatus stage={stage} />

        <div className="field-foot">
          <button type="button" className="btn btn-ghost btn-sm" onClick={onExample} disabled={loading}>
            Use example brief
          </button>
          <div className="row" style={{ gap: 12 }}>
            <span className="count">{brief.trim().length} characters</span>
            <button
              type="button"
              className="btn btn-primary"
              onClick={onAnalyse}
              disabled={loading || brief.trim().length < 12}
            >
              {loading ? <span className="spin" aria-hidden="true" /> : null}
              {loading ? 'Analysing…' : 'Analyse brief'}
            </button>
          </div>
        </div>

        {savedError ? (
          <div style={{ marginTop: 12 }}>
            <Failure
              title="Your saved project could not be opened"
              sentence={savedError.sentence}
              onStartOver={onStartOver}
            />
          </div>
        ) : null}

        {error ? (
          <div style={{ marginTop: 12 }}>
            <Failure
              title="The brief was not analysed"
              sentence={error.sentence}
              onRetry={onRetry}
              onStartOver={onStartOver}
            />
          </div>
        ) : null}

        {loading ? (
          <p className="helper" style={{ marginTop: 10 }}>
            Reading the brief usually takes five to ten seconds. You can leave this page open.
          </p>
        ) : null}

        {engine && (!stage || stage.done) ? (
          <p className="helper" style={{ marginTop: 12 }}>
            {engine.detail}
          </p>
        ) : null}
      </div>
    </section>
  )
}
