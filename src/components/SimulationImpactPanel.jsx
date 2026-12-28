import { useState } from 'react'
import StatusPill from './StatusPill.jsx'
import { cloudSave, cloudSaveScenario } from '../lib/cloud.js'
import { friendly } from '../lib/request.js'

/*
  The simulation's own panel. It opens in the inspector column the moment a
  change is simulated and stays hypothetical until the user applies it: the
  baseline fingerprint at the top is the proof that nothing has moved yet.

  Every number here comes from the simulate response; the panel only arranges
  it in the order someone reads it.
*/
function Line({ label, before, after, delta }) {
  return (
    <div className="s-cmp">
      <span className="s-cmp-label">{label}</span>
      <span className="s-cmp-values">
        <span className="s-cmp-before">{before}</span>
        <span className="s-cmp-arrow" aria-hidden="true">
          →
        </span>
        <span className="s-cmp-after">{after}</span>
        {delta ? <span className="s-cmp-delta">{delta}</span> : null}
      </span>
    </div>
  )
}

export default function SimulationImpactPanel({
  sim,
  analysis,
  applied,
  applying,
  onApply,
  onDiscard,
  onOpenReport,
  onSelect,
  projectId,
  ensureProject,
  baselineFingerprint,
  onSavedScenario,
}) {
  const [confirming, setConfirming] = useState(false)
  const [scenarioName, setScenarioName] = useState('')
  const [savingScenario, setSavingScenario] = useState(false)
  const [savedScenario, setSavedScenario] = useState(null)
  const [saveError, setSaveError] = useState(null)
  const impact = sim.impact
  const requested = impact.requested_requirement
  const proposed = impact.proposed_requirements || []
  const affected = impact.existing_affected || []
  const effort = impact.effort
  const baselineCount = analysis ? analysis.metrics.total : 0

  // Keeping the change is separate from applying it: a simulation the client is
  // not ready for is still worth keeping, and it can be applied from Scenarios
  // later. Discarding the simulation does not remove the saved scenario.
  const saveScenario = async () => {
    const name = scenarioName.trim()
    if (!sim || !name) return
    setSavingScenario(true)
    setSaveError(null)
    try {
      let id = projectId
      if (!id && ensureProject) id = await ensureProject()
      if (!id && analysis) {
        const saved = await cloudSave(analysis, analysis.project && analysis.project.brief)
        if (saved && saved.project_id) id = saved.project_id
      }
      if (!id) {
        setSaveError('This project has not reached the server yet, so the change could not be kept. Try again in a moment.')
        return
      }
      const result = await cloudSaveScenario({
        projectId: id,
        name,
        changeText: (requested && requested.title) || name,
        snapshot: sim.twin,
        impact,
        baselineFingerprint,
      })
      if (!result) {
        setSaveError('That scenario could not be saved. Try again.')
      } else {
        setSavedScenario(name)
        setScenarioName('')
        if (onSavedScenario) onSavedScenario(name)
      }
    } catch (problem) {
      setSaveError(friendly(problem, 'That scenario could not be saved. Try again.'))
    } finally {
      setSavingScenario(false)
    }
  }

  const afterCount = sim.twin.requirements.length
  const newCount = Math.max(0, afterCount - baselineCount)
  const nothingNew = !requested && proposed.length === 0

  return (
    <div className="s-sim">
      <div className="s-sim-head" data-tour="baseline">
        <span className="s-sim-eyebrow">{applied ? 'Applied' : 'Simulated'}</span>
        <span className="s-sim-fp">baseline {sim.baseline_fingerprint}</span>
      </div>
      <h2 className="s-sim-title">{applied ? 'Change applied to the project' : 'Baseline unchanged'}</h2>
      <div className="s-sim-status">
        <StatusPill status={applied ? 'confirmed' : 'proposed'} label={applied ? 'Applied' : 'Hypothetical'} />
        <span className="s-sim-note">
          {applied ? 'The project and the updated brief include it now.' : 'Nothing moves until you apply.'}
        </span>
      </div>

      <div className="s-sim-sec" data-tour="impact">
        <div className="s-sec-label">Proposed requirement</div>
        {requested ? (
          <div className="s-sim-item">
            <span className="s-sim-item-title">{requested.title}</span>
            <span className="s-sim-item-meta">
              {requested.category} · {Math.round((requested.confidence || 0) * 100)}% confident
            </span>
          </div>
        ) : (
          <div className="s-empty">No new requirement was proposed. The change is already covered by the brief.</div>
        )}
        {proposed.length ? (
          <div className="s-sim-sub">
            <div className="s-sec-label">Also proposed · {proposed.length}</div>
            {proposed.slice(0, 4).map((req) => (
              <div className="s-dep" key={req.id}>
                <span className="id">{req.id}</span>
                <span>{req.title}</span>
              </div>
            ))}
            {proposed.length > 4 ? <div className="s-empty">+{proposed.length - 4} more in the full report</div> : null}
          </div>
        ) : null}
        {impact.duplicates && impact.duplicates.length ? (
          <div className="s-sim-sub">
            <div className="s-sec-label">Already in the brief · {impact.duplicates.length}</div>
            {impact.duplicates.map((dup) => (
              <div className="s-dep" key={`${dup.existing_id}-${dup.title}`}>
                <span className="id">{dup.existing_id}</span>
                <span>{dup.title}</span>
              </div>
            ))}
          </div>
        ) : null}
      </div>

      <div className="s-sim-sec">
        <div className="s-sec-label">Affected requirements · {affected.length}</div>
        {affected.length ? (
          affected.slice(0, 5).map((req) => (
            <button type="button" key={req.id} className="s-dep s-dep-btn" onClick={() => onSelect && onSelect(req.id)}>
              <span className="id">{req.id}</span>
              <span>{req.title}</span>
            </button>
          ))
        ) : (
          <div className="s-empty">No existing requirement is touched.</div>
        )}
        {affected.length > 5 ? <div className="s-empty">+{affected.length - 5} more in the full report</div> : null}
      </div>

      <div className="s-sim-sec">
        <div className="s-sec-label">Dependency changes</div>
        <Line
          label="Links"
          before={analysis ? analysis.metrics.dependencies : 0}
          after={(analysis ? analysis.metrics.dependencies : 0) + impact.dependency_count}
          delta={`+${impact.dependency_count}`}
        />
        <Line label="Requirements" before={baselineCount} after={afterCount} delta={`+${newCount}`} />
      </div>

      <div className="s-sim-sec">
        <div className="s-sec-label">Effort, illustrative</div>
        <Line
          label="Range"
          before={`${effort.before.low}–${effort.before.high} h`}
          after={`${effort.after.low}–${effort.after.high} h`}
        />
        <div className="s-sim-delta">
          <span>Additional effort</span>
          <b>
            +{effort.delta.low}–{effort.delta.high} h
          </b>
        </div>
      </div>

      <div className="s-sim-sec">
        <div className="s-sec-label">New risks · {impact.risks.length}</div>
        {impact.risks.length ? (
          impact.risks.slice(0, 3).map((risk) => (
            <div className="s-risk" key={risk.title}>
              <b>{risk.title}.</b> {risk.reason}
            </div>
          ))
        ) : (
          <div className="s-empty">This change adds no new risk from the rule set.</div>
        )}
        {impact.risks.length > 3 ? <div className="s-empty">+{impact.risks.length - 3} more in the full report</div> : null}
      </div>

      <div className="s-sim-sec">
        <div className="s-sec-label">Unresolved decisions · {impact.decisions.length}</div>
        {impact.decisions.length ? (
          impact.decisions.slice(0, 4).map((decision) => (
            <div className="s-decision" key={decision.question}>
              {decision.question}
            </div>
          ))
        ) : (
          <div className="s-empty">No open question was raised by this change.</div>
        )}
        {impact.decisions.length > 4 ? (
          <div className="s-empty">+{impact.decisions.length - 4} more in the full report</div>
        ) : null}
      </div>

      <div className="s-sim-acts">
        {confirming && !applied ? (
          <div className="s-confirm">
            <div className="s-confirm-title">Apply to the working project?</div>
            <p>The requirement is merged in and the baseline fingerprint changes.</p>
            <div className="s-confirm-row">
              <button
                type="button"
                className="s-btn s-btn-primary"
                onClick={() => {
                  setConfirming(false)
                  onApply()
                }}
              >
                Confirm apply
              </button>
              <button type="button" className="s-btn s-btn-ghost" onClick={() => setConfirming(false)}>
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
        <div className="save-scenario" data-tour="save-scenario">
          <div className="save-scenario-head">Keep this change without applying it</div>
          {savedScenario ? (
            <p className="helper" style={{ marginTop: 4 }} data-tour="scenario-saved">
              Saved as "{savedScenario}". It is in Scenarios, so it can be compared or applied to the baseline later.
              Discarding this simulation does not remove it.
            </p>
          ) : (
            <>
              <div className="row" style={{ marginTop: 6 }}>
                <input
                  className="s-input"
                  type="text"
                  value={scenarioName}
                  placeholder={'Name this change, for example "With UPI payments"'}
                  onChange={(event) => setScenarioName(event.target.value)}
                  disabled={savingScenario}
                  aria-label="Scenario name"
                />
                <button
                  type="button"
                  className="s-btn s-btn-ghost"
                  onClick={saveScenario}
                  disabled={savingScenario || scenarioName.trim().length < 2}
                >
                  {savingScenario ? 'Saving…' : 'Save to Scenarios'}
                </button>
              </div>
              <p className="helper" style={{ marginTop: 4 }}>
                {savingScenario && !projectId
                  ? 'Saving this project first, then the change…'
                  : 'Saving keeps this change in Scenarios. It does not change the project.'}
              </p>
              {saveError ? (
                <p className="helper" style={{ color: 'var(--missing)' }}>
                  {saveError}{' '}
                  <button type="button" className="link-title" onClick={saveScenario} disabled={savingScenario}>
                    Try saving again
                  </button>
                </p>
              ) : null}
            </>
          )}
        </div>

        <button type="button" className="s-btn s-btn-ghost" onClick={onOpenReport}>
          Open the full report
        </button>
        {!applied ? (
          <button type="button" className="s-btn s-btn-ghost" data-tour="discard" onClick={onDiscard} disabled={applying}>
            Discard simulation
          </button>
        ) : null}
      </div>
    </div>
  )
}
