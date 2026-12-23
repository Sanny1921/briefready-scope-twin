export default function Header({ title, fingerprint, hasRun, onReset, onSimulate, onProjects, projectCount }) {
  return (
    <header className="s-top">
      <span className="s-mark" aria-hidden="true">
        <svg width="14" height="14" viewBox="0 0 14 14" fill="none">
          <path d="M2.5 4h9M2.5 7h6M2.5 10h7.5" stroke="#FFFFFF" strokeWidth="1.8" strokeLinecap="round" />
        </svg>
      </span>
      <span className="s-brand">BriefReady</span>
      <span className="s-chip">Scope Twin</span>

      {hasRun ? (
        <div className="s-crumb">
          <span>/</span>
          <b>{title}</b>
          <span>/</span>
          <span>baseline {fingerprint}</span>
        </div>
      ) : (
        <div className="s-crumb">
          <span>/</span>
          <span>new brief</span>
        </div>
      )}

      <span className="s-spacer" />

      <button
        type="button"
        className="s-btn s-btn-ghost"
        style={{ height: 33, padding: '0 13px' }}
        onClick={onProjects}
      >
        Projects{projectCount ? ' · ' + projectCount : ''}
      </button>

      {hasRun ? (
        <>
          <button
            type="button"
            className="s-btn s-btn-ghost"
            style={{ height: 33, padding: '0 13px' }}
            onClick={onReset}
          >
            Start over
          </button>
          <button
            type="button"
            className="s-btn s-btn-primary"
            style={{ height: 33, padding: '0 15px' }}
            onClick={onSimulate}
          >
            Simulate a change
          </button>
        </>
      ) : null}
    </header>
  )
}
