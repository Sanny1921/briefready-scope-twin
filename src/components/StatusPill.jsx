const LABELS = {
  confirmed: 'Confirmed',
  unclear: 'Unclear',
  missing: 'Missing',
  proposed: 'Proposed',
  'open decision': 'Open decision',
}

export default function StatusPill({ status, proposed = false, label }) {
  const key = proposed ? 'proposed' : status
  const text = label || LABELS[key] || key
  return (
    <span className={`pill pill-${key}`}>
      <span className="pill-dot" aria-hidden="true" />
      {text}
    </span>
  )
}
