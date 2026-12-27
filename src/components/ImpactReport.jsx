import { useMemo, useState } from 'react'
import StatusPill from './StatusPill.jsx'
import { cloudSaveScenario } from '../lib/cloud.js'
import EffortChart from './EffortChart.jsx'
import Failure from './Failure.jsx'

function Compare({ label, before, after, delta }) {
  return (
    <div className="cmp-row">
      <span className="cmp-label">{label}</span>
      <span className="cmp-values">
        <span className="cmp-before">{before}</span>
        <span className="cmp-arrow" aria-hidden="true">
          →
        </span>
        <span className="cmp-after">{after}</span>
        {delta ? <span className="cmp-delta">{delta}</span> : null}
      </span>
    </div>
  )
}

function MiniCard({ label, value, sub, children }) {
  return (
    <div className="mini-card">
      <div className="mini-head">
        <span className="mini-label">{label}</span>
        {value !== undefined ? <span className="mini-value">{value}</span> : null}
      </div>
      {sub ? <div className="mini-sub">{sub}</div> : null}
      {children ? <div className="mini-body">{children}</div> : null}
    </div>
  )
}

export default function ImpactReport({ sim, applied, applying, onApply, onDiscard, baselineDeps = 0, error, onRetry, projectId, baselineFingerprint, onSaved }) {
  const impact = sim.impact

  // Keeping the change is a decision of its own, separate from applying it: a
  // simulation the client is not ready for is still worth keeping, so it can be
  // found in Scenarios later and applied then. Discarding the simulation does
  // not touch the saved scenario.
  const saveScenario = async () => {
    const name = scenarioName.trim()
    if (!projectId || !sim || !name) return
    setSavingScenario(true)
    setSaveError(null)
    try {
      const result = await cloudSaveScenario({
        projectId,
        name,
        changeText: (impact.requested_requirement && impact.requested_requirement.title) || name,
        snapshot: sim.twin,
        impact,
        baselineFingerprint,
      })
      if (!result) {
        setSaveError('That scenario could not be saved. The store may be unavailable.')
      } else {
        setSavedScenario(name)
        setScenarioName('')
        if (onSaved) onSaved(name)
      }
    } catch (problem) {
      setSaveError('That scenario could not be saved.')
    } finally {
      setSavingScenario(false)
    }
  }

  const [confirming, setConfirming] = useState(false)
  const [scenarioName, setScenarioName] = useState('')
  const [savingScenario, setSavingScenario] = useState(false)
  const [savedScenario, setSavedScenario] = useState(null)
  const [saveError, setSaveError] = useState(null)
  const [copied, setCopied] = useState(false)
  const [copyFailed, setCopyFailed] = useState(false)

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

  const copyQuestions = async () => {
    const text = impact.decisions.map((decision) => `- ${decision.question}`).join('\n')
    try {
      await navigator.clipboard.writeText(text)
      setCopied(true)
      setCopyFailed(false)
      setTimeout(() => setCopied(false), 2200)
    } catch (error) {
      setCopied(false)
      setCopyFailed(true)
    }
  }

  return (
    <section className="section fade-in" aria-labelledby="twin-heading">
      <div className="result-head">
        <div>
          <div className="eyebrow">Scope Twin result</div>
          <h2 className="h-section" id="twin-heading">
            {applied ? 'Change applied to the working project' : 'Simulated in an isolated copy'}
          </h2>
          <p className="section-desc">
            {applied
              ? 'The new requirement is now part of the working project and the updated brief.'
              : 'This result is hypothetical. The original brief and its fingerprint stay exactly as they were until you apply.'}
          </p>
        </div>
        <div style={{ textAlign: 'right' }}>
          <span className={`pill ${applied ? 'pill-confirmed' : 'pill-proposed'}`}>
            <span className="pill-dot" aria-hidden="true" />
            {applied ? 'Baseline updated' : 'Baseline unchanged'}
          </span>
          <div className="fingerprint-pair">
            {sim.baseline_fingerprint} → {applied ? sim.twin_fingerprint : sim.baseline_fingerprint}
          </div>
        </div>
      </div>

      <div className="section-body">
        <div className="cmp-block">
          <Compare
            label="Requirements"
            before={baselineCount}
            after={sim.twin.requirements.length}
            delta={`+${sim.twin.requirements.length - baselineCount}`}
          />
          <Compare
            label="Dependency links"
            before={baselineDeps}
            after={baselineDeps + impact.dependency_count}
            delta={`+${impact.dependency_count}`}
          />
        </div>

        <div className="mini-grid">
          <MiniCard label="Requested requirement" sub={requested ? requested.category : ''}>
            <div className="req-title" style={{ fontSize: 13.5 }}>
              {requested ? requested.title : '—'}
            </div>
            {requested ? (
              <div className="row" style={{ gap: 8, marginTop: 8 }}>
                <StatusPill status={requested.status} proposed={requested.proposed} />
                <span className="mono" style={{ fontSize: 11.5, color: 'var(--text-2)' }}>
                  {Math.round(requested.confidence * 100)}%
                </span>
              </div>
            ) : null}
            {requested && requested.evidence ? (
              <p className="evidence" style={{ marginTop: 8 }}>
                {requested.evidence}
              </p>
            ) : null}
          </MiniCard>

          <MiniCard label="Proposed requirements" value={`+${proposed.length}`} sub="AI proposals, not yet confirmed">
            {proposed.length ? (
              <ul className="list-plain">
                {proposed.map((req) => (
                  <li key={req.id}>
                    <span className="list-id">{req.id}</span>
                    <span>{req.title}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="evidence-empty">No new requirement was proposed.</p>
            )}
          </MiniCard>

          <MiniCard label="Dependencies" value={`+${impact.dependency_count}`} sub="links this change adds">
            {impact.dependencies_added.length ? (
              <ul className="list-plain">
                {impact.dependencies_added.slice(0, 6).map((edge) => (
                  <li key={`${edge.from}-${edge.to}`} className="mono" style={{ fontSize: 11.5 }}>
                    {titles[edge.from] || edge.from} → {titles[edge.to] || edge.to}
                  </li>
                ))}
                {impact.dependencies_added.length > 6 ? (
                  <li className="mono" style={{ fontSize: 11.5, color: 'var(--text-2)' }}>
                    +{impact.dependencies_added.length - 6} more
                  </li>
                ) : null}
              </ul>
            ) : (
              <p className="evidence-empty">No new dependency link.</p>
            )}
          </MiniCard>

          <MiniCard label="Existing items affected" value={affected.length} sub="touched by this change">
            {affected.length ? (
              <ul className="list-plain">
                {affected.map((req) => (
                  <li key={req.id}>
                    <span className="list-id">{req.id}</span>
                    <span>{req.title}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="evidence-empty">No existing requirement is touched.</p>
            )}
          </MiniCard>
        </div>

        <div className="mini-grid-2">
          <div className="mini-card effort-block">
            <div className="mini-head">
              <span className="mini-label">Effort impact</span>
              <span className="pill pill-proposed">Simulated</span>
            </div>

            <div className="effort-hero">
              <div className="effort-hero-pair">
                <div className="effort-hero-figure">
                  <span className="effort-hero-label">Before</span>
                  <span className="effort-hero-value mono">
                    {effort.before.low}–{effort.before.high} h
                  </span>
                </div>
                <div className="effort-hero-figure">
                  <span className="effort-hero-label">After</span>
                  <span className="effort-hero-value mono effort-hero-after">
                    {effort.after.low}–{effort.after.high} h
                  </span>
                </div>
              </div>
              <div className="effort-hero-total">
                <span className="effort-hero-label">Additional estimated effort</span>
                <strong className="mono">
                  +{delta.low}–{delta.high} h
                </strong>
                <small>Illustrative estimate, not a quote. Shared work is counted once.</small>
              </div>
            </div>
            <EffortChart before={effort.before} after={effort.after} />
            <p className="helper" style={{ marginTop: 6 }}>
              Light bar: hours already in scope. Solid bar: hours this change adds.
            </p>

            <div className="effort-lines">
              {effort.lines.slice(0, 5).map((line) => (
                <div className="effort-line" key={line.key}>
                  <span style={{ color: line.state === 'shared' ? 'var(--text-2)' : 'var(--text)' }}>{line.label}</span>
                  <span className={`effort-line-value${line.state === 'shared' ? ' shared' : ''}`}>
                    {line.state === 'shared' ? 'counted once' : `+${line.hours} h`}
                  </span>
                </div>
              ))}
            </div>
          </div>

          <div className="mini-card">
            <div className="mini-head">
              <span className="mini-label">New risks</span>
              <span className="mini-sub">{impact.risks.length}</span>
            </div>
            <div className="stack-8" style={{ marginTop: 10 }}>
              {impact.risks.length ? (
                impact.risks.map((risk) => (
                  <div key={risk.title} className={`risk ${risk.severity}`}>
                    <div className="mini-head">
                      <span className="risk-title">{risk.title}</span>
                      <span className="risk-meta">{risk.severity}</span>
                    </div>
                    <div className="risk-reason">{risk.reason}</div>
                  </div>
                ))
              ) : (
                <p className="evidence-empty">This change adds no new risk from the rule set.</p>
              )}
            </div>
          </div>
        </div>

        <div className="mini-card" style={{ marginTop: 12 }}>
          <div className="mini-head">
            <span className="mini-label">Unresolved decisions</span>
            <button type="button" className="btn btn-ghost btn-sm" onClick={copyQuestions}>
              {copied ? 'Copied' : 'Copy questions'}
            </button>
          </div>
          {copyFailed ? <p className="copy-fail">Copy failed. Select the questions and copy them manually.</p> : null}
          {impact.decisions.length ? (
            <ul className="list-plain" style={{ marginTop: 10, display: 'grid', gap: 6 }}>
              {impact.decisions.map((decision) => (
                <li key={decision.question}>
                  <span className="legend-dot" style={{ background: 'var(--proposed)', marginTop: 7 }} aria-hidden="true" />
                  <span>{decision.question}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="evidence-empty">No open question was raised by this change.</p>
          )}
        </div>

            {error ? (
              <div style={{ marginBottom: 10 }}>
                <Failure
                  compact
                  title="The change was not applied"
                  sentence={error.sentence}
                  onRetry={onRetry}
                />
              </div>
            ) : null}
        <div className="save-scenario">
          <div className="save-scenario-head">Keep this change without applying it</div>
          {savedScenario ? (
            <p className="helper" style={{ marginTop: 4 }}>
              Saved as "{savedScenario}". It is in Scenarios now, so it can be compared with another one or applied to
              the baseline later. Discarding the simulation does not remove it.
            </p>
          ) : (
            <>
              <div className="row" style={{ marginTop: 6 }}>
                <input
                  className="s-input"
                  type="text"
                  value={scenarioName}
                  placeholder={projectId ? 'Name this change, for example "With UPI payments"' : 'Save the project first'}
                  onChange={(event) => setScenarioName(event.target.value)}
                  disabled={!projectId || savingScenario}
                  aria-label="Scenario name"
                />
                <button
                  type="button"
                  className="btn btn-ghost"
                  onClick={saveScenario}
                  disabled={!projectId || savingScenario || scenarioName.trim().length < 2}
                >
                  {savingScenario ? 'Saving...' : 'Save to Scenarios'}
                </button>
              </div>
              <p className="helper" style={{ marginTop: 4 }}>
                {projectId
                  ? 'Saving keeps this change in Scenarios. It does not change the project; apply it now or later.'
                  : 'This project is not saved on the server yet, so a scenario cannot be kept.'}
              </p>
              {saveError ? <p className="helper" style={{ color: 'var(--missing)' }}>{saveError}</p> : null}
            </>
          )}
        </div>

        <div className="row" style={{ marginTop: 16 }}>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => setConfirming(true)}
            disabled={applied || applying || confirming}
          >
            {applying ? <span className="spin" aria-hidden="true" /> : null}
            {applied ? 'Applied to project' : applying ? 'Applying…' : 'Apply to working project'}
          </button>
          <button type="button" className="btn btn-ghost" onClick={onDiscard} disabled={applying}>
            Discard simulation
          </button>
          <span className="helper">
            Apply merges the twin into the working project and generates the updated brief. Discard leaves the baseline
            exactly as it was.
          </span>
        </div>

        {confirming && !applied ? (
          <div className="confirm-panel">
            <div className="h-card">Apply this change to the working project?</div>
            <p className="helper" style={{ marginTop: 4 }}>
              This creates a new scope version: the requirement is merged in, the baseline fingerprint changes, and the
              updated brief is generated. You can discard the simulation instead to leave the baseline untouched.
            </p>
            <div className="row" style={{ marginTop: 10 }}>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => {
                  setConfirming(false)
                  onApply()
                }}
              >
                Confirm apply
              </button>
              <button type="button" className="btn btn-ghost" onClick={() => setConfirming(false)}>
                Cancel
              </button>
            </div>
          </div>
        ) : null}
      </div>
    </section>
  )
}
