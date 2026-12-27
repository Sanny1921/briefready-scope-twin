import { useEffect, useRef, useState } from 'react'
import StatusPill from './StatusPill.jsx'
import Advisor from './Advisor.jsx'

function Confidence({ value, color = 'var(--confirmed)' }) {
  const pct = Math.round((value || 0) * 100)
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 8 }}>
      <span style={{ flex: 1, height: 3, borderRadius: 2, background: 'var(--surface-3)', overflow: 'hidden' }}>
        <span style={{ display: 'block', height: '100%', width: `${pct}%`, background: color }} />
      </span>
      <span style={{ fontFamily: '"IBM Plex Mono", monospace', fontSize: 11, color: 'var(--muted)' }}>{pct}%</span>
    </div>
  )
}

function Compare({ label, before, after, delta }) {
  return (
    <div style={{ padding: '8px 0', borderBottom: '1px solid var(--line)' }}>
      <div style={{ fontSize: 12, color: 'var(--muted)' }}>{label}</div>
      <div style={{ display: 'flex', alignItems: 'baseline', gap: 6, marginTop: 4, flexWrap: 'wrap' }}>
        <span style={{ fontFamily: '"IBM Plex Mono", monospace', fontSize: 12, color: 'var(--muted)' }}>{before}</span>
        <span style={{ color: 'var(--text-4)', fontSize: 11 }}>→</span>
        <span style={{ fontFamily: '"IBM Plex Mono", monospace', fontSize: 12.5, color: 'var(--text)' }}>{after}</span>
        {delta ? (
          <span
            style={{
              fontFamily: '"IBM Plex Mono", monospace',
              fontSize: 11,
              color: 'var(--navy)',
              background: 'rgba(244,119,22,0.12)',
              borderRadius: 5,
              padding: '1px 6px',
              marginLeft: 'auto',
            }}
          >
            {delta}
          </span>
        ) : null}
      </div>
    </div>
  )
}

function RequirementDetail({ requirement, titles, onClear, analysis, project, onAdvisorChange }) {
  const req = requirement
  return (
    <>
      <div className="s-insp-head">
        Requirement <b>{req.id}</b>
      </div>
      <div className="s-insp-title">{req.title}</div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <StatusPill status={req.status} proposed={req.proposed} />
        <span style={{ fontFamily: '"IBM Plex Mono", monospace', fontSize: 11, color: 'var(--muted)' }}>
          {req.category}
        </span>
      </div>
      <Confidence
        value={req.confidence}
        color={
          {
            confirmed: 'var(--confirmed)',
            unclear: 'var(--unclear)',
            missing: 'var(--missing)',
            proposed: 'var(--proposed)',
          }[req.proposed ? 'proposed' : req.status] || 'var(--confirmed)'
        }
      />

      <div className="s-sec">
        <div className="s-sec-label">Evidence in the brief</div>
        {req.evidence ? (
          <div className="s-quote">“{req.evidence}”</div>
        ) : (
          <div className="s-empty" style={{ marginTop: 7 }}>
            No direct quote in the brief. This one is implied, not stated.
          </div>
        )}
      </div>

      {/* Improvement 1: who decided what, on the line itself. The reader half
          and the engine half are separate boxes so the split is checkable, not
          asserted in a document. */}
      {req.provenance ? (
        <div className="s-sec">
          <div className="s-sec-label">Who decided what</div>
          <div className="s-split">
            <div className="s-split-box">
              <div className="s-split-head">
                {req.provenance.reader === 'model' ? 'The model read this line' : 'The rules read this line'}
              </div>
              <ul className="s-split-list">
                <li>Title and category</li>
                <li>Status: {req.status}</li>
                <li>Confidence: {Math.round((req.provenance.confidence || req.confidence || 0) * 100)}%</li>
                <li>The quoted evidence</li>
                {req.assumptions && req.assumptions.length ? <li>The assumptions</li> : null}
              </ul>
              {req.provenance.repaired ? (
                <div className="s-split-note">First answer broke the schema; the corrected one is shown.</div>
              ) : null}
              {req.provenance.reason ? <div className="s-split-note">{req.provenance.reason}</div> : null}
            </div>
            <div className="s-split-box">
              <div className="s-split-head">The engine computed</div>
              <ul className="s-split-list">
                <li>What must come first</li>
                <li>Effort, from the work items</li>
                <li>Risk rules that fire</li>
                <li>The question to ask</li>
              </ul>
            </div>
          </div>
        </div>
      ) : null}

      <Advisor analysis={analysis} requirement={req} project={project} onOpenChange={onAdvisorChange} />

      <div className="s-sec">
        <div className="s-sec-label">Needs</div>
        {req.depends_on && req.depends_on.length ? (
          req.depends_on.map((id) => (
            <div className="s-dep" key={id}>
              <span className="id">{id}</span>
              <span>{titles[id] || id}</span>
            </div>
          ))
        ) : (
          <div className="s-empty" style={{ marginTop: 7 }}>
            Nothing. This requirement stands alone.
          </div>
        )}
      </div>

      <div className="s-sec">
        <div className="s-sec-label">Assumptions</div>
        {req.assumptions && req.assumptions.length ? (
          req.assumptions.map((item) => (
            <div className="s-empty" key={item} style={{ marginTop: 6, color: 'var(--text-2)' }}>
              {item}
            </div>
          ))
        ) : (
          <div className="s-empty" style={{ marginTop: 7 }}>
            None recorded.
          </div>
        )}
      </div>

      <div className="s-acts">
        <button type="button" className="s-btn s-btn-ghost" onClick={onClear}>
          Clear selection
        </button>
      </div>
    </>
  )
}

function Overview({ analysis, onSelect }) {
  const { metrics, effort } = analysis
  // A brief the rules pass cannot read yet comes back with zero requirements,
  // so there may be nothing to inspect. That must render, not throw.
  const first = analysis.project.requirements[0] || null
  return (
    <>
      <div className="s-insp-head">Project scope</div>
      <div className="s-insp-title">{analysis.project.title}</div>
      <div className="s-empty" style={{ marginTop: 6 }}>
        Select a requirement in the graph to see the words it came from, what it needs and what it unlocks.
      </div>

      <div className="s-metrics-grid">
        <div className="s-metric">
          <div className="k">Requirements</div>
          <div className="v">{metrics.total}</div>
        </div>
        <div className="s-metric">
          <div className="k">Dependencies</div>
          <div className="v">{metrics.dependencies}</div>
        </div>
        <div className="s-metric">
          <div className="k">Effort</div>
          <div className="v">
            {effort.low}–{effort.high}
            <small>h</small>
          </div>
        </div>
        <div className="s-metric">
          <div className="k">Blockers</div>
          <div className="v">{metrics.blockers.length}</div>
        </div>
      </div>

      <div className="s-sec" data-tour="status-mix">
        <div className="s-sec-label">Status mix</div>
        <div className="s-mix">
          <div className="s-mix-row">
            <i style={{ background: 'var(--confirmed)' }} /> Confirmed <b>{metrics.confirmed}</b>
          </div>
          <div className="s-mix-row">
            <i style={{ background: 'var(--unclear)' }} /> Unclear <b>{metrics.unclear}</b>
          </div>
          <div className="s-mix-row">
            <i style={{ background: 'var(--missing)' }} /> Missing <b>{metrics.missing}</b>
          </div>
        </div>
      </div>

      <div className="s-sec">
        <div className="s-sec-label">Brief</div>
        <div className="s-quote">{analysis.project.brief}</div>
      </div>

      <div className="s-acts">
        {first ? (
          <button type="button" className="s-btn s-btn-ghost" onClick={() => onSelect(first.id)}>
            Inspect {first.id}
          </button>
        ) : (
          <div className="s-empty">No requirement has been read from this text yet.</div>
        )}
      </div>
    </>
  )
}

function ImpactSummary({ sim, analysis, applied, applying, onApply, onDiscard, onOpenReport, onOpenBrief, onSaveScenario, savingScenario, savedScenario }) {
  const [confirming, setConfirming] = useState(false)
  const impact = sim.impact
  // The baseline is the project as it stands now; counting N-prefixed ids
  // would go wrong once an applied change has put those ids in the baseline.
  const baselineCount = analysis.metrics.total
  const afterCount = sim.twin.requirements.length
  const newCount = Math.max(0, afterCount - baselineCount)
  const nothingNew = !impact.requested_requirement && impact.proposed_requirements.length === 0
  const effort = impact.effort

  return (
    <>
      <div className="s-insp-head" data-tour="baseline">
        {applied ? 'Applied' : 'Step 4 · Simulated'} <b>{sim.baseline_fingerprint}</b>
      </div>
      <div className="s-insp-title">{applied ? 'Change applied to the project' : 'Baseline unchanged'}</div>
      <div style={{ marginTop: 8 }}>
        <StatusPill status={applied ? 'confirmed' : 'proposed'} label={applied ? 'Applied' : 'Hypothetical'} />
      </div>

      <div className="s-sec" style={{ marginTop: 14 }} data-tour="impact">
        <Compare
          label="Requirements"
          before={baselineCount}
          after={afterCount}
          delta={`+${newCount}`}
        />
        <Compare
          label="Dependency links"
          before={analysis.metrics.dependencies}
          after={analysis.metrics.dependencies + impact.dependency_count}
          delta={`+${impact.dependency_count}`}
        />
        <Compare
          label="Effort, illustrative"
          before={`${effort.before.low}–${effort.before.high} h`}
          after={`${effort.after.low}–${effort.after.high} h`}
          delta={`+${effort.delta.low}–${effort.delta.high} h`}
        />
      </div>

      {impact.duplicates && impact.duplicates.length ? (
        <div className="s-sec">
          <div className="s-sec-label">Already in the brief · {impact.duplicates.length}</div>
          {impact.duplicates.map((dup) => (
            <div className="s-dep" key={`${dup.existing_id}-${dup.title}`} style={{ fontSize: 12.5 }}>
              <span className="id">{dup.existing_id}</span>
              <span>
                {dup.title}
                <em style={{ fontStyle: 'normal', color: 'var(--text-3)' }}> — already in the brief</em>
              </span>
            </div>
          ))}
          <div className="s-empty" style={{ marginTop: 6 }}>
            Not added again. This change is already part of the project.
          </div>
        </div>
      ) : null}

      <div className="s-sec">
        <div className="s-sec-label">Requested requirement</div>
        <div className="s-dep" style={{ marginTop: 8, fontSize: 13 }}>
          <span>{impact.requested_requirement ? impact.requested_requirement.title : '—'}</span>
        </div>
      </div>

      <div className="s-sec">
        <div className="s-sec-label">Proposed · {impact.proposed_requirements.length}</div>
        {impact.proposed_requirements.length ? (
          <>
            {impact.proposed_requirements.slice(0, 4).map((req) => (
              <div className="s-dep" key={req.id} style={{ fontSize: 12.5 }}>
                <span className="id">{req.id}</span>
                <span>{req.title}</span>
              </div>
            ))}
            {impact.proposed_requirements.length > 4 ? (
              <div className="s-empty" style={{ marginTop: 6 }}>
                +{impact.proposed_requirements.length - 4} more in the full report
              </div>
            ) : null}
          </>
        ) : (
          <div className="s-empty" style={{ marginTop: 7 }}>
            No new requirement was proposed.
          </div>
        )}
      </div>

      <div className="s-sec">
        <div className="s-sec-label">Existing items affected · {impact.existing_affected.length}</div>
        {impact.existing_affected.length ? (
          <>
            {impact.existing_affected.slice(0, 4).map((req) => (
              <div className="s-dep" key={req.id} style={{ fontSize: 12.5 }}>
                <span className="id">{req.id}</span>
                <span>{req.title}</span>
              </div>
            ))}
            {impact.existing_affected.length > 4 ? (
              <div className="s-empty" style={{ marginTop: 6 }}>
                +{impact.existing_affected.length - 4} more in the full report
              </div>
            ) : null}
          </>
        ) : (
          <div className="s-empty" style={{ marginTop: 7 }}>
            No existing requirement is touched.
          </div>
        )}
      </div>

      <div className="s-sec">
        <div className="s-sec-label">New risks · {impact.risks.length}</div>
        {impact.risks.length ? (
          impact.risks.slice(0, 3).map((risk) => (
            <div className="s-empty" key={risk.title} style={{ marginTop: 8, color: 'var(--text-2)' }}>
              <strong style={{ color: 'var(--text)' }}>{risk.title}.</strong> {risk.reason}
            </div>
          ))
        ) : (
          <div className="s-empty" style={{ marginTop: 7 }}>
            This change adds no new risk from the rule set.
          </div>
        )}
        {impact.risks.length > 3 ? (
          <div className="s-empty" style={{ marginTop: 6 }}>
            +{impact.risks.length - 3} more in the full report
          </div>
        ) : null}
      </div>

      <div className="s-sec">
        <div className="s-sec-label">Open decisions · {impact.decisions.length}</div>
        {impact.decisions.length ? (
          impact.decisions.slice(0, 4).map((decision) => (
            <div className="s-empty" key={decision.question} style={{ marginTop: 8, color: 'var(--text-2)' }}>
              {decision.question}
            </div>
          ))
        ) : (
          <div className="s-empty" style={{ marginTop: 7 }}>
            No open question was raised by this change.
          </div>
        )}
        {impact.decisions.length > 4 ? (
          <div className="s-empty" style={{ marginTop: 6 }}>
            +{impact.decisions.length - 4} more in the full report
          </div>
        ) : null}
      </div>

      <div className="s-acts">
        {confirming && !applied ? (
          <div className="confirm-panel" style={{ padding: 12, marginBottom: 4 }}>
            <div className="h-card">Apply to the working project?</div>
            <div className="s-empty" style={{ marginTop: 4 }}>
              The requirement is merged in and the baseline fingerprint changes.
            </div>
            <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
              <button
                type="button"
                className="s-btn s-btn-primary"
                data-tour="confirm-apply"
                style={{ height: 32, flex: 1 }}
                onClick={() => {
                  setConfirming(false)
                  onApply()
                }}
              >
                Confirm apply
              </button>
              <button
                type="button"
                className="s-btn s-btn-ghost"
                style={{ height: 32 }}
                onClick={() => setConfirming(false)}
              >
                Cancel
              </button>
            </div>
          </div>
        ) : null}

        {!applied ? (
          <button
            type="button"
            className="s-btn s-btn-primary"
            data-tour="apply"
            onClick={() => setConfirming(true)}
            disabled={applying || confirming || nothingNew}
          >
            {applying ? 'Applying…' : nothingNew ? 'Nothing to apply' : 'Apply to project'}
          </button>
        ) : null}
        {onSaveScenario ? (
          <button
            type="button"
            className="s-btn s-btn-ghost"
            onClick={onSaveScenario}
            disabled={savingScenario}
            title="Keep this change in Scenarios without applying it"
          >
            {savingScenario ? 'Saving…' : savedScenario ? `Saved as "${savedScenario}"` : 'Save to Scenarios'}
          </button>
        ) : null}
        <button type="button" className="s-btn s-btn-ghost" onClick={onOpenReport}>
          Open the full report
        </button>
        {applied ? (
          <button type="button" className="s-btn s-btn-ghost" data-tour="updated-brief" onClick={onOpenBrief}>
            View the updated brief
          </button>
        ) : (
          <button type="button" className="s-btn s-btn-ghost" data-tour="discard" onClick={onDiscard} disabled={applying}>
            Discard simulation
          </button>
        )}
      </div>
    </>
  )
}

function Panel({ open, onClose, resetKey, children }) {
  const [dy, setDy] = useState(0)
  const startY = useRef(null)
  const asideRef = useRef(null)

  // A new subject (another requirement, a simulation, an applied change) starts
  // at the top of the sheet instead of wherever the last one was scrolled.
  useEffect(() => {
    if (asideRef.current) asideRef.current.scrollTop = 0
  }, [resetKey])

  const onPointerDown = (event) => {
    startY.current = event.clientY
    event.currentTarget.setPointerCapture?.(event.pointerId)
  }

  const onPointerMove = (event) => {
    if (startY.current === null) return
    setDy(Math.max(0, event.clientY - startY.current))
  }

  const onPointerUp = (event) => {
    if (startY.current === null) return
    const distance = Math.max(dy, event.clientY - startY.current)
    startY.current = null
    setDy(0)
    if (distance > 90 && onClose) onClose()
  }

  return (
    <aside
      ref={asideRef}
      className={`s-insp${open ? ' is-open' : ''}`}
      aria-label="Inspector"
      style={dy ? { transform: `translateY(${dy}px)`, transition: 'none' } : undefined}
    >
      <div
        className="s-grab"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        role="presentation"
      >
        <span aria-hidden="true" />
      </div>
      {children}
    </aside>
  )
}

export default function Inspector(props) {
  const {
    analysis,
    requirement,
    titles,
    sim,
    applied,
    applying,
    onApply,
    onDiscard,
    onOpenReport,
    onOpenBrief,
    onSaveScenario,
    savingScenario,
    savedScenario,
    onAdvisorChange,
    onSelect,
    onClear,
    open = false,
    onClose,
  } = props

  if (!analysis) {
    return (
      <Panel open={open} onClose={onClose} resetKey="empty">
        <div className="s-insp-head">Inspector</div>
        <div className="s-insp-title">Nothing to inspect yet</div>
        <div className="s-empty" style={{ marginTop: 8 }}>
          Paste a brief in the middle. BriefReady reads it, marks each requirement Confirmed, Unclear or Missing, and
          shows the dependency graph here. Selecting a requirement opens its evidence in this panel.
        </div>
      </Panel>
    )
  }

  const resetKey = `${sim ? 'sim' : requirement ? requirement.id : 'overview'}:${applied ? 'applied' : 'open'}`

  return (
    <Panel open={open} onClose={onClose} resetKey={resetKey}>
      {sim ? (
        <ImpactSummary
          sim={sim}
          analysis={analysis}
          applied={applied}
          applying={applying}
          onApply={onApply}
          onDiscard={onDiscard}
          onOpenReport={onOpenReport}
          onOpenBrief={onOpenBrief}
          onSaveScenario={onSaveScenario}
          savingScenario={savingScenario}
          savedScenario={savedScenario}
        />
      ) : requirement ? (
        <RequirementDetail
          onAdvisorChange={onAdvisorChange}
          requirement={requirement}
          titles={titles}
          onClear={onClear}
          analysis={analysis}
          project={applied && applied.project ? applied.project : analysis.project}
        />
      ) : (
        <Overview analysis={analysis} onSelect={onSelect} />
      )}
    </Panel>
  )
}
