import { useMemo } from 'react'
import StatusPill from './StatusPill.jsx'
import EffortChart from './EffortChart.jsx'

function MiniCard({ label, value, sub, children }) {
  return (
    <div className="panel-flat p-4">
      <div className="flex items-baseline justify-between gap-2">
        <div className="text-[10.5px] uppercase tracking-[0.13em] text-[var(--muted)]">{label}</div>
        {value !== undefined ? <div className="mono text-[19px] font-semibold text-orange-300">{value}</div> : null}
      </div>
      {sub ? <div className="mt-0.5 text-[11.5px] text-[var(--muted)]">{sub}</div> : null}
      {children ? <div className="mt-2.5">{children}</div> : null}
    </div>
  )
}

function Compare({ label, before, after }) {
  return (
    <div className="panel-flat flex items-center justify-between gap-3 px-4 py-3">
      <div className="text-[10.5px] uppercase tracking-[0.13em] text-[var(--muted)]">{label}</div>
      <div className="flex items-baseline gap-2">
        <span className="mono text-[13px] text-[var(--muted)]">{before}</span>
        <span className="text-[11px] text-[var(--muted)]">→</span>
        <span className="mono text-[15px] font-semibold text-orange-300">{after}</span>
      </div>
    </div>
  )
}

export default function ImpactReport({ sim, applied, applying, onApply, onDiscard, baselineDeps = 0 }) {
  const impact = sim.impact
  const titles = useMemo(() => {
    const map = {}
    sim.twin.requirements.forEach((req) => {
      map[req.id] = req.title
    })
    return map
  }, [sim])

  const newCount = sim.twin.requirements.filter((req) => String(req.id).startsWith('N')).length
  const baselineCount = sim.twin.requirements.length - newCount
  const requested = impact.requested_requirement
  const proposed = impact.proposed_requirements
  const affected = impact.existing_affected
  const effort = impact.effort
  const delta = effort.delta

  return (
    <div className="panel p-5 sm:p-6 fade-in">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="eyebrow">Scope Twin result</div>
          <h2 className="h-section mt-1">
            {applied ? 'Change applied to the working project' : 'Simulated in an isolated copy'}
          </h2>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className={`pill ${applied ? 'pill-confirmed' : 'pill-neutral'}`}>
            {applied ? 'Baseline updated' : 'Baseline unchanged'}
          </span>
          <span className="mono text-[11px] text-[var(--muted)]">
            {sim.baseline_fingerprint} → {applied ? sim.twin_fingerprint : sim.baseline_fingerprint}
          </span>
        </div>
      </div>

      <div className="mt-4 grid gap-2 sm:grid-cols-3">
        <Compare label="Requirements" before={baselineCount} after={sim.twin.requirements.length} />
        <Compare label="Dependency links" before={baselineDeps} after={baselineDeps + impact.dependency_count} />
        <Compare
          label="Effort (illustrative)"
          before={`${effort.before.low}–${effort.before.high} h`}
          after={`${effort.after.low}–${effort.after.high} h`}
        />
      </div>

      <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <MiniCard label="Requested requirement" sub={requested ? requested.category : ''}>
          <div className="text-[13.5px] font-semibold leading-snug">{requested ? requested.title : '—'}</div>
          {requested ? (
            <div className="mt-2 flex items-center gap-2">
              <StatusPill status={requested.status} />
              <span className="mono text-[11px] text-[var(--muted)]">{Math.round(requested.confidence * 100)}%</span>
            </div>
          ) : null}
          {requested && requested.evidence ? <div className="evidence mt-2">{requested.evidence}</div> : null}
        </MiniCard>

        <MiniCard label="Proposed requirements" value={`+${proposed.length}`} sub="AI proposals, not yet confirmed">
          <ul className="space-y-1 text-[12px] text-slate-300">
            {proposed.map((req) => (
              <li key={req.id} className="flex items-start gap-1.5">
                <span className="mono pt-0.5 text-[10px] text-orange-300">{req.id}</span>
                <span>{req.title}</span>
              </li>
            ))}
          </ul>
        </MiniCard>

        <MiniCard label="Dependencies" value={`+${impact.dependency_count}`} sub="links this change adds">
          <ul className="space-y-1 text-[11.5px] text-[var(--muted)]">
            {impact.dependencies_added.slice(0, 6).map((edge) => (
              <li key={`${edge.from}-${edge.to}`} className="mono">
                {titles[edge.from] || edge.from} → {titles[edge.to] || edge.to}
              </li>
            ))}
            {impact.dependencies_added.length > 6 ? (
              <li className="mono">+{impact.dependencies_added.length - 6} more</li>
            ) : null}
          </ul>
        </MiniCard>

        <MiniCard label="Existing items affected" value={affected.length} sub="touched by this change">
          <ul className="space-y-1 text-[12px] text-slate-300">
            {affected.map((req) => (
              <li key={req.id} className="flex items-start gap-1.5">
                <span className="mono pt-0.5 text-[10px] text-orange-300">{req.id}</span>
                <span>{req.title}</span>
              </li>
            ))}
            {!affected.length ? <li className="text-[var(--muted)]">No existing requirement is touched.</li> : null}
          </ul>
        </MiniCard>
      </div>

      <div className="mt-3 grid gap-3 lg:grid-cols-[1.05fr_1fr]">
        <div className="panel-flat p-4">
          <div className="flex items-baseline justify-between">
            <div className="text-[10.5px] uppercase tracking-[0.13em] text-[var(--muted)]">Effort impact</div>
            <span className="pill pill-neutral">illustrative</span>
          </div>
          <div className="mt-3 flex flex-wrap items-end gap-x-6 gap-y-2">
            <div>
              <div className="text-[10.5px] text-[var(--muted)]">Before</div>
              <div className="mono text-[17px] text-slate-300">
                {effort.before.low}–{effort.before.high} h
              </div>
            </div>
            <div>
              <div className="text-[10.5px] text-[var(--muted)]">After</div>
              <div className="mono text-[17px] font-semibold text-orange-300">
                {effort.after.low}–{effort.after.high} h
              </div>
            </div>
            <div>
              <div className="text-[10.5px] text-[var(--muted)]">Additional</div>
              <div className="mono text-[17px] text-orange-300">
                +{delta.low}–{delta.high} h
              </div>
            </div>
          </div>
          <EffortChart before={effort.before} after={effort.after} />
          <div className="mt-1 space-y-1">
            {effort.lines.slice(0, 5).map((line) => (
              <div key={line.key} className="flex items-baseline justify-between gap-3 text-[11.5px]">
                <span className={line.state === 'shared' ? 'text-[var(--muted)]' : 'text-slate-200'}>{line.label}</span>
                <span className={`mono whitespace-nowrap ${line.state === 'shared' ? 'text-[var(--muted)]' : 'text-orange-300'}`}>
                  {line.state === 'shared' ? 'counted once' : `+${line.hours} h`}
                </span>
              </div>
            ))}
          </div>
          <div className="mt-2 text-[11px] text-[var(--muted)]">{effort.note}</div>
        </div>

        <div className="panel-flat p-4">
          <div className="text-[10.5px] uppercase tracking-[0.13em] text-[var(--muted)]">New risks</div>
          <div className="mt-2.5 space-y-2">
            {impact.risks.length ? (
              impact.risks.map((risk) => (
                <div key={risk.title} className={`risk ${risk.severity}`}>
                  <div className="flex items-center justify-between gap-2">
                    <div className="text-[12.5px] font-semibold text-slate-100">{risk.title}</div>
                    <span className="mono text-[10px] uppercase tracking-wide text-[var(--muted)]">{risk.severity}</span>
                  </div>
                  <div className="mt-0.5 text-[11.5px] leading-snug text-[var(--muted)]">{risk.reason}</div>
                </div>
              ))
            ) : (
              <div className="text-[12px] text-[var(--muted)]">This change adds no new risk from the rule set.</div>
            )}
          </div>
        </div>
      </div>

      <div className="mt-3 panel-flat p-4">
        <div className="text-[10.5px] uppercase tracking-[0.13em] text-[var(--muted)]">Unresolved decisions</div>
        <ul className="mt-2 grid gap-1.5 text-[12.5px] text-slate-200 sm:grid-cols-2">
          {impact.decisions.map((decision) => (
            <li key={decision.question} className="flex items-start gap-2">
              <span className="mt-[7px] h-1 w-1 shrink-0 rounded-full bg-orange-400" />
              <span>{decision.question}</span>
            </li>
          ))}
        </ul>
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-2">
        <button type="button" className="btn btn-primary" onClick={onApply} disabled={applied || applying}>
          {applying ? <span className="spin" aria-hidden="true" /> : null}
          {applied ? 'Applied to project' : applying ? 'Applying…' : 'Apply to working project'}
        </button>
        <button type="button" className="btn btn-ghost" onClick={onDiscard} disabled={applying}>
          Discard simulation
        </button>
        <span className="text-[11.5px] text-[var(--muted)]">
          Apply merges the twin into the working project and generates the updated brief. Discard leaves the baseline
          exactly as it was.
        </span>
      </div>
    </div>
  )
}
