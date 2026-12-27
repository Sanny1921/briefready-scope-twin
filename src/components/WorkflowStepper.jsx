const STEPS = [
  { short: 'Brief', label: 'Paste the brief' },
  { short: 'Review', label: 'Check the requirements' },
  { short: 'Dependencies', label: 'See what needs what' },
  { short: 'Decide', label: 'Simulate one change' },
  { short: 'Share', label: 'Send the brief to the client' },
]

/*
  The five stages of the workflow, across the top instead of down a sidebar.
  They report where the user is; they are not buttons, so nothing here pretends
  to be clickable. `active` is the same index the rail used.
*/
export default function WorkflowStepper({ active = 0 }) {
  const current = Math.min(active, STEPS.length - 1)
  return (
    <nav className="s-steps" aria-label="Progress through the workflow">
      <ol>
        {STEPS.map((step, index) => {
          const state = index < current ? 'done' : index === current ? 'active' : 'upcoming'
          return (
            <li
              key={step.short}
              className="s-step"
              data-state={state}
              aria-current={state === 'active' ? 'step' : undefined}
            >
              <span className="s-step-num" aria-hidden="true">
                {state === 'done' ? (
                  <svg width="11" height="11" viewBox="0 0 12 12" fill="none">
                    <path d="M2.4 6.2 4.9 8.6 9.6 3.6" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                ) : (
                  String(index + 1).padStart(2, '0')
                )}
              </span>
              <span className="s-step-label">{step.short}</span>
              <span className="sr-only">
                {state === 'active' ? 'current step: ' : state === 'done' ? 'done: ' : 'not started: '}
                {step.label}
              </span>
            </li>
          )
        })}
      </ol>
    </nav>
  )
}
