// One error panel for the whole product: a plain sentence, then the action
// that gets the user moving again. Light red, readable at phone width.
export default function Failure({
  title,
  sentence,
  onRetry,
  retryLabel = 'Try again',
  onStartOver,
  startOverLabel = 'Start over',
  onReload,
  compact = false,
}) {
  return (
    <div className={'failure' + (compact ? ' failure-compact' : '')} role="alert">
      <div className="failure-head">
        <span className="failure-dot" aria-hidden="true" />
        <span className="failure-title">{title}</span>
      </div>
      <p className="failure-sentence">{sentence}</p>
      <div className="failure-actions">
        {onRetry ? (
          <button type="button" className="failure-btn failure-btn-primary" onClick={onRetry}>
            {retryLabel}
          </button>
        ) : null}
        {onStartOver ? (
          <button type="button" className="failure-btn" onClick={onStartOver}>
            {startOverLabel}
          </button>
        ) : null}
        {onReload ? (
          <button type="button" className="failure-btn failure-btn-primary" onClick={() => window.location.reload()}>
            Reload
          </button>
        ) : null}
      </div>
    </div>
  )
}
