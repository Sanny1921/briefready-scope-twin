export default function MetricStrip({ analysis }) {
  const { metrics, effort } = analysis
  return (
    <section className="kpi-band" aria-label="Project metrics">
      <div className="kpi">
        <div className="kpi-label">Requirements</div>
        <div className="kpi-value">{metrics.total}</div>
        <div className="kpi-sub">in scope</div>
      </div>

      <div className="kpi">
        <div className="kpi-label">Status mix</div>
        <div className="mix">
          <div className="mix-row">
            <span className="legend-dot" style={{ background: 'var(--confirmed)' }} aria-hidden="true" />
            Confirmed
            <span className="mix-count">{metrics.confirmed}</span>
          </div>
          <div className="mix-row">
            <span className="legend-dot" style={{ background: 'var(--unclear)' }} aria-hidden="true" />
            Unclear
            <span className="mix-count">{metrics.unclear}</span>
          </div>
          <div className="mix-row">
            <span className="legend-dot" style={{ background: 'var(--missing)' }} aria-hidden="true" />
            Missing
            <span className="mix-count">{metrics.missing}</span>
          </div>
        </div>
      </div>

      <div className="kpi">
        <div className="kpi-label">
          <span className="th-help" title="Links between requirements in the dependency graph.">
            Dependencies
          </span>
        </div>
        <div className="kpi-value">{metrics.dependencies}</div>
        <div className="kpi-sub">links in the graph</div>
      </div>

      <div className="kpi">
        <div className="kpi-label">Effort, illustrative</div>
        <div className="kpi-value">
          {effort.low}–{effort.high} h
        </div>
        <div className="kpi-sub">engineering estimate</div>
      </div>

      <div className="kpi">
        <div className="kpi-label">Blockers</div>
        <div className="kpi-value">{metrics.blockers.length}</div>
        <div className="kpi-sub">
          {metrics.blockers.length ? metrics.blockers.join(', ') : 'nothing blocking'}
        </div>
      </div>
    </section>
  )
}
