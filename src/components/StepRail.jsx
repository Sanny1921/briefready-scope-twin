const STEPS = [
  { n: 1, label: 'Paste the brief' },
  { n: 2, label: 'Check the requirements' },
  { n: 3, label: 'See what needs what' },
  { n: 4, label: 'Add one requirement' },
  { n: 5, label: 'Apply or discard' },
]

export default function StepRail({ active = 0 }) {
  return (
    <nav aria-label="How it works" className="wrap">
      <ol className="grid grid-cols-2 gap-x-3 gap-y-1.5 pb-4 text-[11.5px] text-[var(--muted)] sm:flex sm:flex-wrap sm:items-center sm:gap-x-2 sm:gap-y-2">
        {STEPS.map((step, index) => (
          <li key={step.n} className="flex items-center gap-2">
            <span
              className={`flex h-5 w-5 items-center justify-center rounded-full border text-[10.5px] font-semibold ${
                index <= active
                  ? 'border-orange-500/60 bg-orange-500/15 text-orange-200'
                  : 'border-[var(--line)] text-[var(--muted)]'
              }`}
            >
              {step.n}
            </span>
            <span className={index <= active ? 'text-slate-200' : ''}>{step.label}</span>
            {index < STEPS.length - 1 ? <span className="hidden text-[var(--line)] sm:inline">→</span> : null}
          </li>
        ))}
      </ol>
    </nav>
  )
}
