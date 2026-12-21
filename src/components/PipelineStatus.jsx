import { useEffect, useState } from 'react'

// One quiet line that narrates the real pipeline: which step is running now,
// how long it has been running, and what actually answered.
export default function PipelineStatus({ stage }) {
  const [now, setNow] = useState(() => Date.now())

  useEffect(() => {
    if (!stage || stage.done) return undefined
    const id = setInterval(() => setNow(Date.now()), 120)
    return () => clearInterval(id)
  }, [stage])

  if (!stage) return null

  const end = stage.done ? stage.endedAt || now : now
  const seconds = stage.startedAt ? Math.max(0, (end - stage.startedAt) / 1000) : null
  const tone = stage.tone || 'active'

  return (
    <div className={`pipeline pipeline-${tone}`} role="status" aria-live="polite">
      {stage.done ? <span className="pipeline-dot" aria-hidden="true" /> : <span className="spin" aria-hidden="true" />}
      <span className="pipeline-label">{stage.label}</span>
      {stage.detail ? <span className="pipeline-detail">{stage.detail}</span> : null}
      {seconds !== null && seconds >= 0.1 ? <span className="mono pipeline-time">{seconds.toFixed(1)} s</span> : null}
    </div>
  )
}
