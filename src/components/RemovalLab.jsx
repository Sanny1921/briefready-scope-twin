import { useEffect, useMemo, useRef, useState } from 'react'
import Failure from './Failure.jsx'
import PanelBoundary from './PanelBoundary.jsx'
import { friendly, useAsyncAction } from '../lib/request.js'
import { api } from '../api'
import { cloudSaveScenario } from '../lib/cloud.js'

/*
  Take something out of the scope, and see what it would cause before anything
  changes.

  Two answers, from two places, and the screen keeps them apart, the same way the
  alternatives panel does.

  The consequences are arithmetic: /api/remove rebuilds the project without the
  requirement or the link and reports the difference between two real runs of the
  same engine - hours saved, links lost, what is left without its prerequisite,
  the risks and the decisions that move. Nothing here is a hand-written estimate.

  "What could take its place" is a model reading this brief and this plan, with
  its own loading line, its own failure and its own Try again. It never invents a
  list in the browser: when it cannot answer, the panel says so.

  Nothing on this panel changes the project. Saving keeps the removal as a
  scenario, which is what the comparison already reads; the working plan moves
  only if someone promotes that scenario later.
*/

const kindLabel = (count, one, many) => `${count} ${count === 1 ? one : many}`

const hoursRange = (range) => {
  if (!range || typeof range.low !== 'number' || typeof range.high !== 'number') return '—'
  return range.low === range.high ? `${range.low} h` : `${range.low}–${range.high} h`
}

const money = (value) =>
  value === null || value === undefined || typeof value !== 'number'
    ? '—'
    : '₹' + Math.round(value).toLocaleString('en-IN')

const moneyRange = (range) => {
  if (!range || typeof range.low !== 'number' || typeof range.high !== 'number') return '—'
  return `${money(range.low)}–${money(range.high)}`
}

const savedLabel = (saved) => {
  if (!saved || typeof saved.low !== 'number' || typeof saved.high !== 'number') return '—'
  if (saved.low === 0 && saved.high === 0) return 'No hours move'
  if (saved.low >= 0) return `${saved.low}–${saved.high} h saved`
  return `${-saved.high}–${-saved.low} h added`
}

// What the API needs to answer, and nothing more: the project, the effort it
// already carries, and the risks and decisions it was read with.
function scopeOf(analysis) {
  return {
    project: analysis.project,
    effort: analysis.effort,
    metrics: analysis.metrics,
    risks: analysis.risks,
    decisions: analysis.decisions,
    fingerprint: analysis.fingerprint,
    engine: analysis.engine,
  }
}

function defaultName(item, replacement) {
  const base =
    item.kind === 'requirement'
      ? `Without "${item.title}"`
      : `Without ${item.fromTitle} waiting for ${item.toTitle}`
  return replacement ? `${base}, with ${replacement.name}` : base
}

export default function RemovalLab({ analysis, projectId, ensureProject, rate, baselineFingerprint, onSaved }) {
  const [kind, setKind] = useState('requirement')
  const [chosen, setChosen] = useState('')
  const [replacement, setReplacement] = useState(null)
  const [name, setName] = useState('')
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState(null)
  const [saved, setSaved] = useState(null)
  const box = useRef(null)

  // The arithmetic half: fast, and safe to repeat.
  const facts = useAsyncAction({ deadlineMs: 12000, attempts: 2, gapMs: 600, slowAfterMs: 2500 })
  // The model's half. One attempt, because a retry inside the call would double
  // a wait the person is already watching; Try again is theirs to press.
  const ideas = useAsyncAction({ deadlineMs: 40000, attempts: 1, slowAfterMs: 5000 })

  const requirements = (analysis && analysis.project && analysis.project.requirements) || []
  const edges = useMemo(() => {
    const fromGraph = analysis && analysis.graph && analysis.graph.edges
    if (Array.isArray(fromGraph) && fromGraph.length) {
      return fromGraph.map((edge) => ({
        key: `dep:${edge.from}>${edge.to}`,
        kind: 'dependency',
        from: edge.from,
        to: edge.to,
        fromTitle: titleOf(requirements, edge.from),
        toTitle: titleOf(requirements, edge.to),
        reason: edge.reason || '',
      }))
    }
    const out = []
    for (const requirement of requirements) {
      for (const dependency of requirement.depends_on || []) {
        out.push({
          key: `dep:${requirement.id}>${dependency}`,
          kind: 'dependency',
          from: requirement.id,
          to: dependency,
          fromTitle: requirement.title,
          toTitle: titleOf(requirements, dependency),
          reason: '',
        })
      }
    }
    return out
  }, [analysis, requirements])

  const requirementItems = useMemo(
    () =>
      requirements.map((requirement) => ({
        key: requirement.id,
        kind: 'requirement',
        id: requirement.id,
        title: requirement.title,
        status: requirement.status,
        category: requirement.category,
        hours: requirement.effort,
        dependents: requirements.filter((other) => (other.depends_on || []).includes(requirement.id)).length,
      })),
    [requirements],
  )

  const list = kind === 'requirement' ? requirementItems : edges
  const selected = list.find((item) => item.key === chosen) || null

  // The plan under the panel can change while the sheet is open: the analysis
  // finishes its later passes a few seconds after the first result, and an
  // applied change moves the baseline. The numbers on screen were read against
  // the earlier plan, so they are read again - for the same item when it is
  // still there, and from nothing when it is not. Nothing is lost silently: the
  // chosen row stays chosen, and the report is rebuilt under it.
  const fingerprint = (analysis && analysis.fingerprint) || ''
  const firstPlan = useRef(true)
  useEffect(() => {
    if (firstPlan.current) {
      firstPlan.current = false
      return
    }
    setSaved(null)
    setSaveError(null)
    if (selected) {
      load(selected)
      return
    }
    setChosen('')
    setReplacement(null)
    setName('')
    facts.reset()
    ideas.reset()
  }, [fingerprint])

  const load = async (item) => {
    if (!analysis || !item) return undefined
    const payload = item.kind === 'requirement' ? { kind: 'requirement', requirement_id: item.id } : { kind: 'dependency', from: item.from, to: item.to }
    const data = await facts.run(() => api.removeImpact(scopeOf(analysis), payload, rate, null))
    if (data && data.impact) {
      ideas.run(() => api.removeReplacements(scopeOf(analysis), payload, data.impact))
    }
    return data
  }

  const choose = (item) => {
    if (!item || item.key === chosen) return
    setChosen(item.key)
    setReplacement(null)
    setSaved(null)
    setSaveError(null)
    setName(item.kind === 'requirement' ? `Without "${item.title}"` : `Without ${item.fromTitle} waiting for ${item.toTitle}`)
    facts.reset()
    ideas.reset()
    load(item)
  }

  // Picking a replacement re-reads the arithmetic with it written in, so the
  // numbers under the card are the ones that would be saved, not an estimate
  // added up in the browser.
  const useReplacement = async (option) => {
    if (!selected) return
    setReplacement(option)
    setSaved(null)
    setSaveError(null)
    setName(defaultName(selected, option))
    const payload =
      selected.kind === 'requirement'
        ? { kind: 'requirement', requirement_id: selected.id }
        : { kind: 'dependency', from: selected.from, to: selected.to }
    await facts.run(() => api.removeImpact(scopeOf(analysis), payload, rate, option))
  }

  const save = async () => {
    if (!selected || saving) return
    setSaving(true)
    setSaveError(null)
    setSaved(null)
    let id = projectId
    try {
      if (!id && ensureProject) id = await ensureProject()
    } catch (problem) {
      id = null
    }
    if (!id) {
      setSaving(false)
      setSaveError('This project has not reached the server yet, so a scenario cannot be kept. Try again in a moment.')
      return
    }
    const payload =
      selected.kind === 'requirement'
        ? { kind: 'requirement', requirement_id: selected.id }
        : { kind: 'dependency', from: selected.from, to: selected.to }
    let result = null
    try {
      result = await api.removeApply(scopeOf(analysis), payload, replacement, rate, name.trim())
    } catch (problem) {
      setSaving(false)
      setSaveError(friendly(problem, 'That removal could not be saved. Try again.'))
      return
    }
    if (!result || !result.scenario) {
      setSaving(false)
      setSaveError('That removal could not be saved. Try again.')
      return
    }
    const scenario = result.scenario
    let stored = null
    try {
      stored = await cloudSaveScenario({
        projectId: id,
        name: scenario.name,
        changeText: scenario.change_text,
        snapshot: scenario.snapshot,
        impact: scenario.impact,
        baselineFingerprint: baselineFingerprint || (analysis && analysis.fingerprint) || '',
      })
    } catch (problem) {
      setSaving(false)
      setSaveError(friendly(problem, 'That scenario could not be saved. Try again.'))
      return
    }
    setSaving(false)
    if (!stored || !stored.scenario_id) {
      setSaveError('That scenario could not be saved. Try again in a moment.')
      return
    }
    const row = {
      id: stored.scenario_id,
      name: scenario.name,
      change_text: scenario.change_text,
      created_at: stored.created_at,
      promoted_at: null,
      requirements_after: (scenario.snapshot.requirements || []).length,
      dependency_count: scenario.impact.dependency_count || 0,
      effort_delta: (scenario.impact.effort && scenario.impact.effort.delta) || {},
      risks: (scenario.impact.risks || []).length,
    }
    setSaved({ row, lines: (result.change && result.change.lines) || [] })
    if (onSaved) onSaved(row)
  }

  // The answer lands under the list the person just pressed, so bring it up
  // instead of leaving them on a row that looks like it did nothing.
  useEffect(() => {
    if (!facts.data || !box.current) return
    const node = box.current
    if (typeof node.getBoundingClientRect !== 'function') return
    const report = node.querySelector('.rmv-report')
    if (report && typeof report.scrollIntoView === 'function') {
      const top = report.getBoundingClientRect().top
      if (top > window.innerHeight - 120) report.scrollIntoView({ behavior: 'smooth', block: 'start' })
    }
  }, [facts.data])

  const report = facts.data && facts.data.impact ? facts.data.impact : null
  const plan = report && report.plan ? report.plan : null
  const options = (ideas.data && ideas.data.replacements) || []
  const ideaError = ideas.error ? friendly(ideas.error) : null
  const factsError = facts.error ? friendly(facts.error) : null

  const planRows = plan
    ? [
        {
          key: 'requirements',
          label: 'Requirements',
          note: 'lines in the scope',
          before: String(plan.before.requirements),
          after: String(plan.after.requirements),
        },
        {
          key: 'links',
          label: 'Dependency links',
          note: 'connections to other work',
          before: String(plan.before.links),
          after: String(plan.after.links),
        },
        {
          key: 'effort',
          label: 'Effort',
          note: 'illustrative range',
          before: hoursRange(plan.before.effort),
          after: hoursRange(plan.after.effort),
        },
        {
          key: 'cost',
          label: 'Cost at your rate',
          note: `₹${Number(rate || 0).toLocaleString('en-IN')} per hour`,
          before: moneyRange(plan.before.cost),
          after: moneyRange(plan.after.cost),
        },
        {
          key: 'complexity',
          label: 'Complexity',
          note: 'links each requirement carries',
          before: String(plan.before.complexity.links_per_requirement),
          after: String(plan.after.complexity.links_per_requirement),
        },
        {
          key: 'risks',
          label: 'Risks',
          note: 'raised by the plan',
          before: String(plan.before.risks),
          after: String(plan.after.risks),
        },
        {
          key: 'decisions',
          label: 'Open decisions',
          note: 'left for the client',
          before: String(plan.before.decisions),
          after: String(plan.after.decisions),
        },
      ]
    : []

  return (
    <section className="rmv" ref={box} data-tour="removal-lab">
      <div className="rmv-head">
        <div className="s-sec-label">Take something out</div>
        <p className="rmv-sub">
          Pick a requirement or a dependency link and see what removing it would cause, before anything changes. What
          you keep becomes a scenario, so you can compare it with the plan and with your other scenarios.
        </p>
      </div>

      <div className="rmv-kinds" role="group" aria-label="What to remove">
        <button
          type="button"
          className="rmv-kind"
          data-active={kind === 'requirement' ? 'true' : 'false'}
          aria-pressed={kind === 'requirement'}
          onClick={() => setKind('requirement')}
        >
          Requirements
          <span className="rmv-kind-count">{requirementItems.length}</span>
        </button>
        <button
          type="button"
          className="rmv-kind"
          data-active={kind === 'dependency' ? 'true' : 'false'}
          aria-pressed={kind === 'dependency'}
          onClick={() => setKind('dependency')}
        >
          Dependency links
          <span className="rmv-kind-count">{edges.length}</span>
        </button>
      </div>

      <ul className="rmv-items">
        {list.length ? (
          list.map((item) => (
            <li key={item.key}>
              <button
                type="button"
                className="rmv-item"
                data-active={chosen === item.key ? 'true' : 'false'}
                onClick={() => choose(item)}
                aria-pressed={chosen === item.key}
              >
                <span className="rmv-item-main">
                  <span className="rmv-item-title">{item.kind === 'requirement' ? item.title : `${item.fromTitle} waits for ${item.toTitle}`}</span>
                  <span className="rmv-item-meta">
                    {item.kind === 'requirement'
                      ? `${item.id} · ${item.category} · ${item.status}${item.dependents ? ` · ${kindLabel(item.dependents, 'line needs', 'lines need')} it` : ''}`
                      : item.reason || 'A recorded ordering rule'}
                  </span>
                </span>
                <span className="rmv-item-hours">
                  {item.kind === 'requirement' ? hoursRange(item.hours) : '−1 link'}
                </span>
              </button>
            </li>
          ))
        ) : (
          <li className="rmv-empty">
            {kind === 'requirement'
              ? 'This plan has no requirements to remove.'
              : 'No requirement in this plan depends on another yet.'}
          </li>
        )}
      </ul>

      <PanelBoundary
        key={`${fingerprint}:${chosen}`}
        fallback={(reset) => (
          <div style={{ marginTop: 10 }}>
            <Failure
              compact
              title="What this removal would cause could not be read"
              sentence="The answer arrived in a shape this screen cannot read. Try again."
              onRetry={() => {
                facts.reset()
                ideas.reset()
                reset()
                load(selected)
              }}
              retryLabel="Try again"
            />
          </div>
        )}
      >
        {selected ? (
          <div className="rmv-report">
            {facts.loading && !report ? (
              <div className="rmv-loading" role="status">
                <span className="rmv-spin" aria-hidden="true" />
                <span>{facts.slow ? 'Still rebuilding the plan without it…' : 'Working out what that would change…'}</span>
              </div>
            ) : null}

            {!facts.loading && factsError ? (
              <div style={{ marginTop: 10 }}>
                <Failure
                  compact
                  title="What this removal would cause could not be worked out"
                  sentence={factsError}
                  onRetry={() => load(selected)}
                  retryLabel="Try again"
                />
              </div>
            ) : null}

            {report ? (
              <>
                <div className="rmv-verdict">
                  <div className="rmv-verdict-head">
                    <span className="rmv-verdict-title">
                      {report.item.kind === 'requirement'
                        ? `Without "${report.item.title}"`
                        : `Without ${report.item.from_title} waiting for ${report.item.to_title}`}
                    </span>
                    {facts.loading ? <span className="rmv-verdict-busy">Reckoning…</span> : null}
                  </div>
                  <div className="rmv-chips">
                    <span className="rmv-chip" data-tone={report.effort.saved.low >= 0 ? 'save' : 'cost'}>
                      <b>{savedLabel(report.effort.saved)}</b>
                      <span>effort</span>
                    </span>
                    <span className="rmv-chip">
                      <b>
                        {report.cost && report.cost.saved && (report.cost.saved.low || report.cost.saved.high)
                          ? moneyRange(report.cost.saved)
                          : 'No change'}
                      </b>
                      <span>at your rate</span>
                    </span>
                    <span className="rmv-chip">
                      <b>{report.breaks.length}</b>
                      <span>{report.breaks.length === 1 ? 'line left without it' : 'lines left without it'}</span>
                    </span>
                  </div>
                </div>

                {plan ? (
                  <div className="rmv-plan" role="table" aria-label="The plan now and without it">
                    <div className="rmv-plan-head" role="row">
                      <span role="columnheader">The plan</span>
                      <span role="columnheader">Now</span>
                      <span role="columnheader">Without it</span>
                    </div>
                    {planRows.map((row) => (
                      <div className="rmv-plan-row" role="row" key={row.key}>
                        <span className="rmv-plan-label" role="rowheader">
                          {row.label}
                          <span className="rmv-plan-note">{row.note}</span>
                        </span>
                        <span className="rmv-plan-cell" role="cell" data-before="true">
                          <span className="rmv-plan-tag">Now</span>
                          {row.before}
                        </span>
                        <span className="rmv-plan-cell" role="cell" data-changed={row.before !== row.after ? 'true' : 'false'}>
                          <span className="rmv-plan-tag">Without it</span>
                          {row.after}
                        </span>
                      </div>
                    ))}
                  </div>
                ) : null}

                <div className="rmv-block">
                  <div className="s-sec-label">
                    {report.item.kind === 'requirement' ? 'What breaks' : 'What changes in the order'}
                  </div>
                  {report.item.kind === 'requirement' ? (
                    report.breaks.length ? (
                      <ul className="rmv-list">
                        {report.breaks.map((row) => (
                          <li key={row.id}>
                            {row.title} <span className="rmv-dim">loses its prerequisite</span>
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p className="rmv-line">Nothing else in the plan needs it.</p>
                    )
                  ) : (
                    <p className="rmv-line">
                      {report.still_reaches
                        ? 'The plan can still reach the second line another way, so the order does not change; only this stated reason goes.'
                        : `Nothing else links ${report.item.from} to ${report.item.to}, so it can now be built before it.`}
                    </p>
                  )}
                  {report.notes && report.notes.length ? (
                    <ul className="rmv-list rmv-list-quiet">
                      {report.notes.map((note) => (
                        <li key={note}>{note}</li>
                      ))}
                    </ul>
                  ) : null}
                </div>

                {report.risks.length || report.risks_removed.length || report.decisions.length || report.decisions_closed.length ? (
                  <div className="rmv-block">
                    <div className="s-sec-label">What it adds and what it settles</div>
                    <ul className="rmv-list">
                      {report.risks.map((risk) => (
                        <li key={`r-${risk.title}`}>
                          New risk: {risk.title} <span className="rmv-dim">{risk.reason}</span>
                        </li>
                      ))}
                      {report.risks_removed.map((risk) => (
                        <li key={`rr-${risk.title}`}>
                          Risk removed: {risk.title}
                        </li>
                      ))}
                      {report.decisions.map((entry) => (
                        <li key={`d-${entry.question}`}>New question: {entry.question}</li>
                      ))}
                      {report.decisions_closed.map((entry) => (
                        <li key={`dc-${entry.question}`}>
                          Stops asking: {entry.question}
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : null}

                <div className="rmv-block">
                  <div className="s-sec-label">What could take its place</div>

                  {ideas.loading && !options.length ? (
                    <div className="rmv-loading" role="status">
                      <span className="rmv-spin" aria-hidden="true" />
                      <span>{ideas.slow ? 'Still working out what would cover it…' : 'Working out what could cover what it covered…'}</span>
                    </div>
                  ) : null}

                  {!ideas.loading && ideaError ? (
                    <Failure
                      compact
                      title="What could take its place could not be worked out"
                      sentence={ideaError}
                      onRetry={() => {
                        if (report) {
                          const payload =
                            selected.kind === 'requirement'
                              ? { kind: 'requirement', requirement_id: selected.id }
                              : { kind: 'dependency', from: selected.from, to: selected.to }
                          ideas.run(() => api.removeReplacements(scopeOf(analysis), payload, report))
                        }
                      }}
                      retryLabel="Try again"
                    />
                  ) : null}

                  {options.length ? (
                    <div className="rmv-options">
                      <button
                        type="button"
                        className="rmv-option rmv-option-none"
                        data-active={replacement ? 'false' : 'true'}
                        onClick={() => useReplacement(null)}
                      >
                        <span className="rmv-option-head">
                          <span className="rmv-option-name">Nothing replaces it</span>
                          <span className="rmv-option-hours">0 h</span>
                        </span>
                        <span className="rmv-option-text">
                          Take it out and leave the gap. The consequence above is the whole answer.
                        </span>
                      </button>

                      {options.map((option) => {
                        const active = Boolean(replacement && replacement.name === option.name)
                        return (
                          <article className="rmv-option" key={option.id} data-active={active ? 'true' : 'false'}>
                            <div className="rmv-option-head">
                              <span className="rmv-option-name">{option.name}</span>
                              <span className="rmv-option-hours">
                                {hoursRange(option.effort)}
                                {report.cost && report.cost.saved
                                  ? ` · ${money(option.effort.low * report.cost.saved.rate)}–${money(option.effort.high * report.cost.saved.rate)}`
                                  : ''}
                              </span>
                            </div>
                            <p className="rmv-option-text">{option.implementation}</p>
                            <div className="rmv-option-cols">
                              <div>
                                <div className="rmv-option-label">What it keeps</div>
                                <ul className="rmv-option-list">
                                  {option.keeps.map((line) => (
                                    <li key={line}>{line}</li>
                                  ))}
                                </ul>
                              </div>
                              <div>
                                <div className="rmv-option-label">What it gives up</div>
                                <ul className="rmv-option-list rmv-option-gives">
                                  {option.gives_up.map((line) => (
                                    <li key={line}>{line}</li>
                                  ))}
                                </ul>
                              </div>
                            </div>
                            <div className="rmv-option-foot">
                              <button
                                type="button"
                                className="s-btn s-btn-primary s-btn-sm"
                                onClick={() => useReplacement(active ? null : option)}
                                disabled={facts.loading}
                              >
                                {active ? 'Remove this replacement' : 'Use this instead'}
                              </button>
                              <span className="rmv-option-note">
                                {active ? 'The numbers above are already counted with it.' : 'Nothing changes until you save.'}
                              </span>
                            </div>
                          </article>
                        )
                      })}
                    </div>
                  ) : null}
                </div>

                <div className="rmv-save">
                  <label className="rmv-save-field">
                    <span className="sr-only">Scenario name</span>
                    <input
                      className="s-input"
                      type="text"
                      value={name}
                      placeholder={defaultName(
                        {
                          kind: report.item.kind,
                          title: report.item.title,
                          fromTitle: report.item.from_title,
                          toTitle: report.item.to_title,
                        },
                        replacement,
                      )}
                      onChange={(event) => setName(event.target.value)}
                      disabled={saving}
                    />
                  </label>
                  <button type="button" className="s-btn s-btn-primary" onClick={save} disabled={saving || facts.loading}>
                    {saving ? 'Saving…' : 'Save as a scenario'}
                  </button>
                </div>
                <p className="rmv-note">
                  Nothing in the project changes here. Saving keeps this as a scenario, which is what the comparison
                  reads; the working plan moves only if you promote that scenario.
                </p>

                {saveError ? (
                  <div style={{ marginTop: 8 }}>
                    <Failure compact title="That removal was not saved" sentence={saveError} onRetry={save} retryLabel="Try again" />
                  </div>
                ) : null}

                {saved ? (
                  <div className="rmv-saved" role="status">
                    <div className="rmv-saved-head">
                      <span className="rmv-saved-badge">Saved</span>
                      <span className="rmv-saved-name">{saved.row.name}</span>
                    </div>
                    <ul className="rmv-list rmv-list-quiet">
                      {saved.lines.map((line) => (
                        <li key={line}>{line}</li>
                      ))}
                    </ul>
                    <p className="rmv-note">
                      It is in the list below. Tick it with another scenario and press Compare to see them side by side.
                    </p>
                  </div>
                ) : null}
              </>
            ) : null}
          </div>
        ) : null}
      </PanelBoundary>
    </section>
  )
}

function titleOf(requirements, id) {
  const found = requirements.find((requirement) => requirement.id === id)
  return found ? found.title : id
}
