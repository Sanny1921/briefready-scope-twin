import { useState } from 'react'
import { DEFAULT_CHANGE } from '../api'
import Failure from './Failure.jsx'

const EXAMPLE_REQUIREMENTS = [
  'Send an SMS when the order is ready',
  'Customers can cancel an order before pickup',
]

/*
  The add-a-requirement control, in the layouts the preview needs:
  compact (one thin row inside the graph panel), card (a block that can sit at
  the end of a list or under the graph), page (its own stage), sheet (inside a
  sheet). Same fields, same behaviour everywhere.
*/
export default function AddRequirement({
  change,
  onChange,
  onSimulate,
  loading,
  error,
  onRetry,
  onStartOver,
  layout = 'card',
  title = 'Add one requirement',
  note = '',
}) {
  const [examplesOpen, setExamplesOpen] = useState(layout !== 'compact')
  const ready = change.trim().length >= 4 && !loading
  const typed = change.trim().length > 0 && change.trim() !== DEFAULT_CHANGE
  const showExamples = !loading && !typed && examplesOpen

  return (
    <div className="addreq" data-layout={layout}>
      {layout === 'compact' ? null : (
        <div className="addreq-head">
          {title ? <span className="addreq-title">{title}</span> : null}
          {note ? <span className="addreq-note">{note}</span> : null}
        </div>
      )}

      {showExamples ? (
        <div className="addreq-examples">
          <span className="addreq-examples-label">Try one</span>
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

      <div className="addreq-field">
        {layout === 'compact' ? (
          <button
            type="button"
            className="addreq-try"
            aria-expanded={examplesOpen}
            onClick={() => setExamplesOpen((value) => !value)}
          >
            Try one
            <span aria-hidden="true">{examplesOpen ? '▴' : '▾'}</span>
          </button>
        ) : null}
        <label className="sr-only" htmlFor={`addreq-input-${layout}`}>
          New requirement
        </label>
        <input
          id={`addreq-input-${layout}`}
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
          className="s-btn s-btn-primary addreq-go"
          onClick={onSimulate}
          disabled={!ready}
          aria-label={loading ? 'Simulating impact' : 'Simulate impact'}
        >
          <span className="s-btn-label">
            {loading ? 'Simulating…' : layout === 'compact' ? 'Simulate' : 'Simulate impact'}
          </span>
        </button>
      </div>

      {loading ? (
        <p className="helper">Simulating the change usually takes a few seconds. Your project is not touched until you apply it.</p>
      ) : null}

      {error ? (
        <Failure
          compact
          title="The change was not simulated"
          sentence={error.sentence}
          onRetry={onRetry}
          onStartOver={onStartOver}
        />
      ) : null}
    </div>
  )
}
