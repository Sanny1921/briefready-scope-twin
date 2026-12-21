const STEPS = [
  { n: 1, label: 'Paste the brief' },
  { n: 2, label: 'Check the requirements' },
  { n: 3, label: 'See what needs what' },
  { n: 4, label: 'Add one requirement' },
  { n: 5, label: 'Apply or discard' },
]

export default function StepRail({ active = 0 }) {
  const current = STEPS[Math.min(active, STEPS.length - 1)]
  return (
    <nav className="wrap" aria-label="Progress through the workflow">
      <ol className="stepper">
        {STEPS.map((step, index) => {
          const state = index < active ? 'done' : index === active ? 'active' : 'upcoming'
          return (
            <li key={step.n} data-state={state} aria-current={state === 'active' ? 'step' : undefined}>
              <span className="stepper-dot" aria-hidden="true">
                {state === 'done' ? '✓' : step.n}
              </span>
              <span className="stepper-label">{step.label}</span>
            </li>
          )
        })}
      </ol>

      <div className="stepper-mobile" aria-hidden="true">
        <div className="stepper-mobile-line">
          <span className="stepper-mobile-count">
            Step {Math.min(active + 1, STEPS.length)} of {STEPS.length}
          </span>
          <span className="stepper-mobile-label">{current.label}</span>
        </div>
        <div className="stepper-mobile-dots">
          {STEPS.map((step, index) => (
            <span
              key={step.n}
              className="stepper-mobile-dot"
              data-state={index < active ? 'done' : index === active ? 'active' : 'upcoming'}
            />
          ))}
        </div>
      </div>
    </nav>
  )
}
