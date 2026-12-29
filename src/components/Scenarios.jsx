import { useEffect, useMemo, useRef, useState } from 'react'
import { cloudCompare, cloudSaveScenario, cloudScenarios } from '../lib/cloud.js'
import Failure from './Failure.jsx'
import RemovalLab from './RemovalLab.jsx'
import { friendly } from '../lib/request.js'

// A kept simulation adds hours; a kept removal takes them out. Both land in the
// same row, so the sign decides the word and the range always reads low to high.
const hours = (delta) => {
  if (!delta || typeof delta.low !== 'number' || typeof delta.high !== 'number') return '—'
  const low = Math.min(delta.low, delta.high)
  const high = Math.max(delta.low, delta.high)
  if (low === 0 && high === 0) return 'no hours moved'
  if (high <= 0) return `saves ${-high}–${-low} h`
  if (low < 0) return `${low}–${high} h`
  return `+${low}–${high} h`
}
const money = (value) => (value === null || value === undefined ? '—' : '₹' + Number(value).toLocaleString('en-IN'))

/*
  Saved what-if variants for one project (improvement 2).

  A simulation can be kept under a name, several can be compared side by side on
  the numbers that decide a scope conversation - requirements, dependency links,
  effort delta, risks, open decisions - and one can be promoted to become the
  working plan. Everything here reads from the server store; if there is no
  store, the panel says so rather than pretending.
*/
export default function Scenarios({ analysis, projectId, ensureProject, sim, baselineFingerprint, rate, onPromote, onClose }) {
  const [rows, setRows] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const [name, setName] = useState('')
  const [chosen, setChosen] = useState([])
  const [comparison, setComparison] = useState(null)
  const [recommendation, setRecommendation] = useState(null)
  // One action in flight, named: the button that is working says so and the
  // other one does not pretend to be working too.
  const [busy, setBusy] = useState(null)
  const compareRef = useRef(null)
  // The project reaches the server a few seconds after an analysis. While that
  // save is in flight this sheet waits for it, and only says the project cannot
  // be kept if the wait really ends without an id.
  const [loadError, setLoadError] = useState(null)
  const [preparing, setPreparing] = useState(false)
  const [prepareFailed, setPrepareFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const autoRetried = useRef(false)

  // Reading the list must always finish: a loading line that never clears is
  // how the sheet used to sit on "Reading the saved scenarios..." with a saved
  // scenario already in the store. The watchdog is the belt to that braces.
  // A read that fails is not an empty list, and it is never data loss. The rows
  // already on screen stay there, the sheet says the refresh did not come back,
  // and it tries once more on its own before asking the person for anything.
  const refresh = async (options = {}) => {
    const { quiet = false } = options
    setLoading(true)
    if (!quiet) setLoadError(null)
    const watchdog = setTimeout(() => setLoading(false), 15000)
    try {
      const list = await cloudScenarios(projectId)
      setRows(list)
      setLoadError(null)
      autoRetried.current = false
    } catch (problem) {
      if (!quiet && !autoRetried.current) {
        autoRetried.current = true
        clearTimeout(watchdog)
        setLoading(false)
        setTimeout(() => refresh({ quiet: true }), 1200)
        return
      }
      setLoadError(friendly(problem, 'The saved scenarios did not come back just now.'))
    } finally {
      clearTimeout(watchdog)
      setLoading(false)
    }
  }

  useEffect(() => {
    if (!projectId) {
      setLoading(false)
      return
    }
    refresh()
  }, [projectId])

  useEffect(() => {
    if (projectId || !ensureProject) return undefined
    let cancelled = false
    setPreparing(true)
    setPrepareFailed(false)
    ensureProject()
      .then((id) => {
        if (cancelled) return
        setPreparing(false)
        if (!id) setPrepareFailed(true)
      })
      .catch(() => {
        if (cancelled) return
        setPreparing(false)
        setPrepareFailed(true)
      })
    return () => {
      cancelled = true
    }
  }, [projectId, ensureProject, attempt])

  const canSave = Boolean(projectId && sim && sim.twin && sim.impact && name.trim().length > 1)

  const save = async () => {
    if (!canSave || busy) return
    setBusy('save')
    setError(null)
    let result = null
    try {
      result = await cloudSaveScenario({
        projectId,
        name: name.trim(),
        changeText: sim.impact.requested_requirement ? sim.impact.requested_requirement.title : name.trim(),
        snapshot: sim.twin,
        impact: sim.impact,
        baselineFingerprint,
      })
    } catch (problem) {
      setBusy(null)
      setError(friendly(problem, 'That scenario could not be saved. Try again.'))
      return
    }
    setBusy(null)
    if (!result || !result.scenario_id) {
      setError('That scenario could not be saved. Try again in a moment.')
      return
    }
    setName('')
    // The row is known from what we just sent and the id the store returned, so
    // show it at once instead of waiting on a list read. The read still happens
    // behind it to pick up anything else that changed.
    const impact = sim.impact || {}
    const snapshot = sim.twin || {}
    const row = {
      id: result.scenario_id,
      name: name.trim(),
      change_text: sim.impact && sim.impact.requested_requirement ? sim.impact.requested_requirement.title : name.trim(),
      created_at: result.created_at,
      promoted_at: null,
      requirements_after: (snapshot.requirements || []).length,
      dependency_count: impact.dependency_count || 0,
      effort_delta: (impact.effort && impact.effort.delta) || {},
      risks: (impact.risks || []).length,
    }
    if (row.id) setRows((current) => [row, ...current.filter((item) => item.id !== row.id)])
    setLoading(false)
    refresh().catch(() => {})
  }

  const toggle = (id) => {
    setChosen((current) => {
      if (current.includes(id)) return current.filter((item) => item !== id)
      if (current.length >= 4) return current
      return [...current, id]
    })
    setComparison(null)
  }

  const compare = async () => {
    if (chosen.length < 2 || busy) return
    setBusy('compare')
    setError(null)
    let result = null
    try {
      result = await cloudCompare(chosen, rate)
    } catch (problem) {
      setBusy(null)
      setError(friendly(problem, 'Those scenarios could not be compared. Try again.'))
      return
    }
    setBusy(null)
    if (!result || !result.rows.length) {
      setError('Those scenarios could not be compared. Try again.')
      return
    }
    setRecommendation(result.recommended)
    setComparison(result.rows)
    // The answer lands below the list, so bring it into view instead of
    // leaving the reader on a button that looks like it did nothing.
    window.setTimeout(() => {
      if (compareRef.current) compareRef.current.scrollIntoView({ behavior: 'smooth', block: 'start' })
    }, 60)
  }

  const promote = async (id) => {
    if (!id) {
      setError('That scenario has no id, so it cannot be promoted. Save it again.')
      return
    }
    setBusy('promote')
    setError(null)
    let data = {}
    let ok = false
    try {
      const response = await fetch('/api/scenarios', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'promote', scenario_id: id }),
      })
      data = await response.json().catch(() => ({}))
      ok = response.ok
      if (!ok) setError('That scenario could not be promoted. Try again.')
    } catch (problem) {
      setError(friendly(problem, 'The promote did not reach the server. Try again.'))
    } finally {
      setBusy(null)
    }
    if (!ok) return
    // The project the store just wrote is in the response. Show it first, then
    // re-read the list in the background: waiting for that list is what left the
    // sheet on "Reading the saved scenarios..." with the old baseline on screen.
    if (onPromote) onPromote(data)
    refresh().catch(() => {})
  }

  // The comparison is read as a table on a wide screen and as one card per
  // scenario on a narrow one, from this one model. The best value in each
  // measurable row is marked, so "which one" is answered by the screen rather
  // than by the reader doing arithmetic.
  const model = useMemo(() => {
    if (!comparison || !comparison.length) return null
    const num = (value) => (typeof value === 'number' && Number.isFinite(value) ? value : null)
    const high = (row) => num(row.effort_after && row.effort_after.high)
    const afterRange = (row) => {
      const low = num(row.effort_after && row.effort_after.low)
      const top = high(row)
      return low === null || top === null ? '—' : `${low}–${top} h`
    }
    const costRange = (row) =>
      row.cost_after && num(row.cost_after.low) !== null && num(row.cost_after.high) !== null
        ? `${money(row.cost_after.low)}–${money(row.cost_after.high)}`
        : '—'
    const metrics = [
      {
        key: 'requirements',
        label: 'Requirements',
        note: 'after the change',
        value: (row) => (num(row.requirements) === null ? '—' : String(row.requirements)),
      },
      {
        key: 'links',
        label: 'Dependency links',
        note: 'links this change moves',
        value: (row) => (num(row.dependency_count) === null ? '—' : String(row.dependency_count)),
        rank: (row) => num(row.dependency_count),
      },
      {
        key: 'effort',
        label: 'Effort',
        note: 'total, after the change',
        value: afterRange,
        sub: (row) => {
          const delta = row.delta || {}
          if (num(delta.low) === null || num(delta.high) === null) return null
          if (delta.low === 0 && delta.high === 0) return 'no hours moved'
          if (delta.high <= 0) {
            // The two ends can cross (the ranges are not the same width), so the
            // saved range is read low to high like every other number here.
            const savedLow = Math.min(-delta.low, -delta.high)
            const savedHigh = Math.max(-delta.low, -delta.high)
            return `saves ${savedLow}–${savedHigh} h`
          }
          if (delta.low < 0) return `changes by ${delta.low}–${delta.high} h`
          return `adds ${delta.low}–${delta.high} h`
        },
        rank: high,
      },
      {
        key: 'cost',
        label: 'Cost at your rate',
        note: 'effort at the rate in the rail',
        value: costRange,
        rank: (row) => num(row.cost_after && row.cost_after.high),
      },
      {
        key: 'complexity',
        label: 'Complexity',
        note: 'links each requirement carries',
        value: (row) =>
          row.complexity && num(row.complexity.links_per_requirement) !== null
            ? String(row.complexity.links_per_requirement)
            : '—',
        rank: (row) => num(row.complexity && row.complexity.links_per_requirement),
      },
      {
        key: 'risks',
        label: 'New risks',
        note: 'raised by the change',
        value: (row) => (num(row.risks) === null ? '—' : String(row.risks)),
        rank: (row) => num(row.risks),
      },
      {
        key: 'decisions',
        label: 'Open decisions',
        note: 'left for the client',
        value: (row) => (num(row.open_decisions) === null ? '—' : String(row.open_decisions)),
        rank: (row) => num(row.open_decisions),
      },
    ]
    // The lowest value in a row wins, and only when the rows actually differ:
    // marking every column best on a tie says nothing.
    const best = {}
    for (const metric of metrics) {
      if (!metric.rank) continue
      const values = comparison.map(metric.rank).filter((value) => value !== null)
      if (values.length < 2) continue
      const low = Math.min(...values)
      if (values.every((value) => value === low)) continue
      best[metric.key] = comparison.filter((row) => metric.rank(row) === low).map((row) => row.id)
    }
    return { rows: comparison, metrics, best }
  }, [comparison])

  return (
    <>
      <p className="helper" style={{ marginTop: 0 }}>
        A scenario is a simulation you kept. Save the change on screen, keep a few, compare them on the numbers that
        decide the conversation, and promote the one you pick.
      </p>

      {analysis ? (
        <RemovalLab
          analysis={analysis}
          projectId={projectId}
          ensureProject={ensureProject}
          rate={rate}
          baselineFingerprint={baselineFingerprint}
          onSaved={(row) => {
            if (row && row.id) setRows((current) => [row, ...current.filter((item) => item.id !== row.id)])
            setLoading(false)
            refresh().catch(() => {})
          }}
        />
      ) : null}

      {!projectId ? (
        preparing ? (
          <div className="s-empty" style={{ marginTop: 10 }}>
            Saving this project so a scenario can be kept…
          </div>
        ) : (
          <div className="s-empty" style={{ marginTop: 10 }}>
            This project has not reached the server yet, so a scenario cannot be kept.{' '}
            {ensureProject ? (
              <button type="button" className="link-title" onClick={() => setAttempt((value) => value + 1)}>
                Try again
              </button>
            ) : null}
          </div>
        )
      ) : (
        <>
          <div className="s-bar-field" style={{ marginTop: 4 }}>
            <label className="sr-only" htmlFor="scenario-name">
              Scenario name
            </label>
            <input
              id="scenario-name"
              className="s-input"
              type="text"
              value={name}
              placeholder={sim ? 'Name this simulation, for example "With online payments"' : 'Simulate a change first'}
              onChange={(event) => setName(event.target.value)}
              disabled={!sim}
            />
            <button type="button" className="s-btn s-btn-primary" onClick={save} disabled={!canSave || Boolean(busy)}>
              {busy === 'save' ? 'Saving…' : 'Save scenario'}
            </button>
          </div>

          {error ? (
            <div style={{ marginTop: 10 }}>
              <Failure compact title="That did not work" sentence={error} />
            </div>
          ) : null}

          <div className="s-sec" style={{ marginTop: 14 }}>
            <div className="s-sec-label">
              Saved scenarios · {loadError && !rows.length ? 'not read' : rows.length}
            </div>
            {loadError ? (
              <div className="s-stale" role="status">
                <div className="s-stale-text">
                  <b>{rows.length ? 'The list on screen may be out of date.' : 'The saved scenarios did not come back.'}</b>{' '}
                  {rows.length
                    ? 'Nothing is lost: what was last read is still here. '
                    : 'Nothing has been deleted. The store did not answer in time. '}
                  {loadError}
                </div>
                <button type="button" className="failure-btn" onClick={() => refresh()} disabled={loading}>
                  {loading ? 'Reading…' : 'Try again'}
                </button>
              </div>
            ) : null}
            {loading && !rows.length ? (
              <div className="s-empty" style={{ marginTop: 7 }}>
                Reading the saved scenarios…
              </div>
            ) : rows.length ? (
              <ul className="proj-list">
                {rows.map((row) => (
                  <li className="proj-item" key={row.id}>
                    <div className="proj-head">
                      <label style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                        <input
                          type="checkbox"
                          checked={chosen.includes(row.id)}
                          onChange={() => toggle(row.id)}
                          aria-label={`Select ${row.name} for comparison`}
                        />
                        <span className="proj-title">{row.name}</span>
                      </label>
                      <span className="proj-date">{row.promoted_at ? 'promoted' : ''}</span>
                    </div>
                    <div className="proj-meta">
                      {row.requirements_after} requirements · {row.dependency_count} links ·{' '}
                      {hours(row.effort_delta)} · {row.risks} risks
                    </div>
                    <div className="proj-actions">
                      <button type="button" className="failure-btn" onClick={() => promote(row.id)} disabled={Boolean(busy)}>
                        Promote to the plan
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            ) : (
              <div className="s-empty" style={{ marginTop: 7 }}>
                Nothing saved yet. Simulate a change, name it above, and it is kept here.
              </div>
            )}
          </div>

          <div className="s-acts">
            <button
              type="button"
              className="s-btn s-btn-ghost"
              onClick={compare}
              disabled={chosen.length < 2 || Boolean(busy)}
            >
              {busy === 'compare'
                ? 'Comparing…'
                : `Compare ${chosen.length ? chosen.length : ''} selected`}
            </button>
          </div>

          {model ? (
            <div className="s-sec cmp" ref={compareRef}>
              <div className="cmp-head">
                <div className="cmp-head-text">
                  <div className="s-sec-label">Side by side</div>
                  <p className="cmp-sub">
                    {model.rows.length} kept simulations on the numbers that decide the scope conversation.
                  </p>
                </div>
                <button
                  type="button"
                  className="cmp-clear"
                  onClick={() => {
                    setComparison(null)
                    setRecommendation(null)
                  }}
                >
                  Clear
                </button>
              </div>

              {recommendation ? (
                <div className="cmp-pick">
                  <span className="cmp-pick-icon" aria-hidden="true">
                    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M20 6 9 17l-5-5" />
                    </svg>
                  </span>
                  <div className="cmp-pick-text">
                    <p className="cmp-pick-title">
                      Most practical: <strong>{recommendation.name}</strong>
                    </p>
                    <p className="cmp-pick-reason">
                      {recommendation.reason}. A judgement from the numbers below, not a computed optimum.
                    </p>
                  </div>
                </div>
              ) : null}

              <div className="cmp-table-wrap">
                <table className="cmp-table">
                  <thead>
                    <tr>
                      <th scope="col" className="cmp-corner">
                        Metric
                      </th>
                      {model.rows.map((row) => (
                        <th
                          scope="col"
                          key={row.id}
                          className="cmp-col-head"
                          data-pick={recommendation && recommendation.id === row.id ? 'true' : 'false'}
                        >
                          <span className="cmp-col-name">{row.name}</span>
                          <span className="cmp-col-note">{row.change_text || 'kept simulation'}</span>
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {model.metrics.map((metric) => (
                      <tr key={metric.key}>
                        <th scope="row" className="cmp-row-head">
                          <span className="cmp-row-label">{metric.label}</span>
                          <span className="cmp-row-note">{metric.note}</span>
                        </th>
                        {model.rows.map((row) => {
                          const winning = (model.best[metric.key] || []).includes(row.id)
                          const sub = metric.sub ? metric.sub(row) : null
                          return (
                            <td key={row.id} className="cmp-cell" data-best={winning ? 'true' : 'false'}>
                              <span className="cmp-value">{metric.value(row)}</span>
                              {sub ? <span className="cmp-cell-sub">{sub}</span> : null}
                            </td>
                          )
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="cmp-cards">
                {model.rows.map((row) => {
                  const pick = recommendation && recommendation.id === row.id
                  return (
                    <article className="cmp-card" key={row.id} data-pick={pick ? 'true' : 'false'}>
                      <header className="cmp-card-head">
                        <span className="cmp-card-name">{row.name}</span>
                        {pick ? <span className="cmp-card-pick">Most practical</span> : null}
                      </header>
                      <p className="cmp-card-change">{row.change_text || 'Kept simulation'}</p>
                      <dl className="cmp-card-rows">
                        {model.metrics.map((metric) => {
                          const winning = (model.best[metric.key] || []).includes(row.id)
                          const sub = metric.sub ? metric.sub(row) : null
                          return (
                            <div className="cmp-card-row" key={metric.key} data-best={winning ? 'true' : 'false'}>
                              <dt>{metric.label}</dt>
                              <dd>
                                {metric.value(row)}
                                {sub ? <span className="cmp-cell-sub">{sub}</span> : null}
                              </dd>
                            </div>
                          )
                        })}
                      </dl>
                    </article>
                  )
                })}
              </div>

              <p className="cmp-foot">
                Effort is a range, not a quote. Cost is that range at the rate in the rail, and the marked value in
                each row is the lowest of the ones compared.
              </p>
            </div>
          ) : null}
        </>
      )}

      <div className="s-acts">

      </div>
    </>
  )
}
