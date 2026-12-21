function Card({ label, value, sub, accent }) {
  return (
    <div className="panel-flat p-3.5">
      <div className="text-[10.5px] uppercase tracking-[0.13em] text-[var(--muted)]">{label}</div>
      <div className={`mono mt-1.5 text-[19px] font-semibold ${accent || ''}`}>{value}</div>
      <div className="mt-0.5 text-[11.5px] leading-snug text-[var(--muted)]">{sub}</div>
    </div>
  )
}

export default function MetricStrip({ analysis }) {
  const { metrics, effort } = analysis
  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
      <Card label="Requirements" value={metrics.total} sub="in scope" />
      <Card
        label="Status mix"
        value={
          <span className="flex items-baseline gap-2 text-[15px]">
            <span className="text-emerald-300">{metrics.confirmed}</span>
            <span className="text-amber-300">{metrics.unclear}</span>
            <span className="text-red-300">{metrics.missing}</span>
          </span>
        }
        sub="confirmed · unclear · missing"
      />
      <Card label="Dependencies" value={metrics.dependencies} sub="links in the graph" />
      <Card
        label="Effort, illustrative"
        value={`${effort.low}–${effort.high} h`}
        sub="engineering estimate"
        accent="text-orange-300"
      />
      <Card
        label="Blockers"
        value={metrics.blockers.length}
        sub={metrics.blockers.length ? metrics.blockers.join(', ') : 'nothing blocking'}
      />
    </div>
  )
}
