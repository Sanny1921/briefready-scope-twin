import { DEFAULT_CHANGE } from '../api'
import Failure from './Failure.jsx'

const EXAMPLE_REQUIREMENTS = ['Send an SMS when the order is ready', 'Customers can cancel an order before pickup']

export default function ScopeTwin({ change, onChange, onSimulate, loading, error, onRetry, onStartOver }) {
  const ready = change.trim().length >= 4 && !loading
  // The field opens with the example requirement in it. The alternates stay
  // in view until the field holds something that is not that default, and
  // they only ever fill the field - nothing runs from here.
  const typed = change.trim().length > 0 && change.trim() !== DEFAULT_CHANGE
  const showExamples = !loading && !typed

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
      {loading ? (
        <p className="helper" style={{ marginTop: 8 }}>
          Simulating the change usually takes a few seconds. Your project is not touched until you apply it.
        </p>
      ) : null}

      {error ? (
        <div style={{ marginTop: 8 }}>
          <Failure
            compact
            title="The change was not simulated"
            sentence={error.sentence}
            onRetry={onRetry}
            onStartOver={onStartOver}
          />
        </div>
      ) : null}
    </div>
  )
}
