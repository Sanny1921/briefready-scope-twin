import { useEffect, useMemo, useRef, useState } from 'react'
import { cloudCompare, cloudSaveScenario, cloudScenarios } from '../lib/cloud.js'
import Failure from './Failure.jsx'
import { friendly } from '../lib/request.js'

const hours = (delta) => (delta && typeof delta.low === 'number' ? `+${delta.low}–${delta.high} h` : '—')
const money = (value) => (value === null || value === undefined ? '—' : '₹' + Number(value).toLocaleString('en-IN'))

/*
  Saved what-if variants for one project (improvement 2).

  A simulation can be kept under a name, several can be compared side by side on
  the numbers that decide a scope conversation - requirements, dependency links,
  effort delta, risks, open decisions - and one can be promoted to become the
  working plan. Everything here reads from the server store; if there is no
  store, the panel says so rather than pretending.
*/
export default function Scenarios({ projectId, ensureProject, sim, baselineFingerprint, rate, onPromote, onClose }) {
  const [rows, setRows] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const [name, setName] = useState('')
  const [chosen, setChosen] = useState([])
  const [comparison, setComparison] = useState(null)
  const [recommendation, setRecommendation] = useState(null)
  const [busy, setBusy] = useState(false)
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
  // A read that fails is not an empty list. The rows already on screen are
  // kept, the sheet says the refresh did not come back, and it tries once more
  // on its own before it asks the person to do anything. Nothing a person saved
  // ever disappears from the screen because a request timed out.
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
    if (!canSave) return
    setBusy(true)
    setError(null)
    const result = await cloudSaveScenario({
      projectId,
      name: name.trim(),
      changeText: sim.impact.requested_requirement ? sim.impact.requested_requirement.title : name.trim(),
      snapshot: sim.twin,
      impact: sim.impact,
      baselineFingerprint,
    })
    setBusy(false)
    if (!result) {
      setError('That scenario could not be saved. The store may be unavailable.')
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
    if (chosen.length < 2) return
    setBusy(true)
    const result = await cloudCompare(chosen, rate)
    setBusy(false)
    if (!result.rows.length) {
      setError('Those scenarios could not be compared.')
      return
    }
    setRecommendation(result.recommended)
    setComparison(result.rows)
  }

  const promote = async (id) => {
    if (!id) {
      setError('That scenario has no id, so it cannot be promoted. Save it again.')
      return
    }
    setBusy(true)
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
      if (!ok) setError(data.error || 'That scenario could not be promoted.')
    } catch (problem) {
      setError(friendly(problem, 'The promote did not reach the server. Try again.'))
    } finally {
      setBusy(false)
    }
    if (!ok) return
    // The project the store just wrote is in the response. Show it first, then
    // re-read the list in the background: waiting for that list is what left the
    // sheet on "Reading the saved scenarios..." with the old baseline on screen.
    if (onPromote) onPromote(data)
    refresh().catch(() => {})
  }

  const totals = useMemo(() => {
    if (!comparison) return null
    return comparison.map((row) => ({
      id: row.id,
      name: row.name,
      requirements: row.requirements,
      links: row.dependency_count,
      delta: hours(row.delta),
      cost: row.cost_after ? `${money(row.cost_after.low)}–${money(row.cost_after.high)}` : '—',
      complexity: row.complexity ? `${row.complexity.links_per_requirement} links per requirement` : '—',
      risks: row.risks,
      decisions: row.open_decisions,
    }))
  }, [comparison])

  return (
    <>
      <p className="helper" style={{ marginTop: 0 }}>
        A scenario is a simulation you kept. Save the change on screen, keep a few, compare them on the numbers that
        decide the conversation, and promote the one you pick.
      </p>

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
            <button type="button" className="s-btn s-btn-primary" onClick={save} disabled={!canSave || busy}>
              {busy ? 'Saving…' : 'Save scenario'}
            </button>
          </div>

          {error ? (
            <div style={{ marginTop: 10 }}>
              <Failure compact title="That did not work" sentence={error} />
            </div>
          ) : null}

          <div className="s-sec" style={{ marginTop: 14 }}>
            <div className="s-sec-label">Saved scenarios · {rows.length}</div>
            {loadError ? (
              <div className="s-stale" role="status">
                <div className="s-stale-text">
                  <b>{rows.length ? 'The list on screen may be out of date.' : 'The saved scenarios did not come back.'}</b>{' '}
                  {rows.length
                    ? 'Nothing is lost: what was last read is still here. '
                    : 'Nothing has been deleted - the store did not answer in time. '}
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
                      <button type="button" className="failure-btn" onClick={() => promote(row.id)} disabled={busy}>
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
              disabled={chosen.length < 2 || busy}
            >
              Compare {chosen.length ? chosen.length : ''} selected
            </button>
          </div>

          {totals ? (
            <div className="s-sec">
              <div className="s-sec-label">Side by side</div>
              {recommendation ? (
                <p className="s-note" style={{ marginBottom: 8 }}>
                  Most practical of these: <strong>{recommendation.name}</strong> - {recommendation.reason}. That is a
                  judgement from the numbers below, not a computed optimum.
                </p>
              ) : null}
              <table className="compare-table">
                <thead>
                  <tr>
                    <th>Scenario</th>
                    <th>Requirements</th>
                    <th>Links</th>
                    <th>Effort</th>
                    <th>Cost at your rate</th>
                    <th>Complexity</th>
                    <th>Risks</th>
                    <th>Open decisions</th>
                  </tr>
                </thead>
                <tbody>
                  {totals.map((row) => (
                    <tr key={row.id}>
                      <td>{row.name}</td>
                      <td>{row.requirements}</td>
                      <td>{row.links}</td>
                      <td>{row.delta}</td>
                      <td>{row.cost}</td>
                      <td>{row.complexity}</td>
                      <td>{row.risks}</td>
                      <td>{row.decisions}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : null}
        </>
      )}

      <div className="s-acts">
        <button type="button" className="s-btn s-btn-ghost" onClick={onClose}>
          Close
        </button>
      </div>
    </>
  )
}
