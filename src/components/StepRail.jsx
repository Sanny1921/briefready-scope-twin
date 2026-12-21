const STEPS = [
  { n: 1, label: 'Paste the brief' },
  { n: 2, label: 'Check the requirements' },
  { n: 3, label: 'See what needs what' },
  { n: 4, label: 'Add one requirement' },
  { n: 5, label: 'Apply or discard' },
]

export default function StepRail({ active = 0 }) {
  return (
    <nav className="wrap" aria-label="How it works">
      <ol className="rail">
        {STEPS.map((step, index) => (
          <li key={step.n} data-done={index <= active}>
            <span className="rail-num" aria-hidden="true">
              {step.n}
            </span>
            <span>{step.label}</span>
            {index < STEPS.length - 1 ? (
              <span className="rail-arrow" aria-hidden="true">
                →
              </span>
            ) : null}
          </li>
        ))}
      </ol>
    </nav>
  )
}
