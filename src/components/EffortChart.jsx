export default function EffortChart({ before, after }) {
  const max = Math.max(before.high, after.high) || 1
  const pct = (value) => Math.max(2, Math.round((value / max) * 100))

  return (
    <div className="effort-scale">
      <div className="effort-row">
        <span className="effort-row-label">Before</span>
        <div className="effort-track" role="img" aria-label={`Before: ${before.low} to ${before.high} hours`}>
          <span className="effort-fill" style={{ left: 0, width: `${pct(before.high)}%` }} />
        </div>
        <span className="effort-value">
          {before.low}–{before.high} h
        </span>
      </div>
      <div className="effort-row">
        <span className="effort-row-label">After</span>
        <div className="effort-track" role="img" aria-label={`After: ${after.low} to ${after.high} hours`}>
          <span className="effort-fill effort-fill-delta" style={{ left: 0, width: `${pct(after.high)}%` }} />
          <span
            className="effort-fill effort-fill-after"
            style={{ left: `${pct(before.low)}%`, width: `${Math.max(2, pct(after.high) - pct(before.low))}%` }}
          />
        </div>
        <span className="effort-value">
          {after.low}–{after.high} h
        </span>
      </div>
    </div>
  )
}
