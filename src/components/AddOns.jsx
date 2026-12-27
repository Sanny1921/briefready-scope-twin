import { useEffect, useMemo, useRef, useState } from 'react'
import { api } from '../api'
import { describe, logFailure } from '../lib/failures'
import Failure from './Failure.jsx'

const EXAMPLES = [
  'Send an SMS when the order is ready',
  'Customers can pay with UPI',
  'Customers can save their address for next time',
]

function hours(pair) {
  if (!pair) return '—'
  return `${pair.low}–${pair.high} h`
}

function delta(pair) {
  if (!pair) return ''
  return `+${pair.low}–${pair.high} h`
}

/*
  A second simulation, apart from the one-requirement Scope Twin: put several
  add-on requirements in, run them one after another against the project as it
  grows, and read the whole plan back - the order to build them in, what each
  one drags in, and what it does to the hours. The baseline is not touched
  until the plan is applied.
*/
export default function AddOns({ analysis, onClose, onApplyTwin }) {
  const [draft, setDraft] = useState('')
  const [queue, setQueue] = useState([])
  const [running, setRunning] = useState(false)
  const [at, setAt] = useState(-1)
  const [rows, setRows] = useState(null)
  const [error, setError] = useState(null)
  const [applying, setApplying] = useState(false)
  const resultBox = useRef(null)

  // The result renders below the builder inside the sheet, which scrolls on its
  // own. Without this the run finishes off-screen and the press looks dead.
  useEffect(() => {
    if (!rows || rows.length === 0) return
    const node = resultBox.current
    if (node && typeof node.scrollIntoView === 'function') {
      node.scrollIntoView({ block: 'start', behavior: 'smooth' })
    }
  }, [rows])

  const baseline = analysis
    ? { count: analysis.metrics.total, hours: hours(analysis.effort), fingerprint: analysis.fingerprint }
    : null

  const add = (text) => {
    const value = String(text || '').trim()
    if (value.length < 4) return
    setQueue((current) => (current.includes(value) ? current : [...current, value]))
    setDraft('')
  }

  const remove = (index) => {
    setQueue((current) => current.filter((_, i) => i !== index))
  }

  const run = async () => {
    if (!analysis || queue.length === 0) return
    setRunning(true)
    setError(null)
    setRows(null)
    let project = analysis.project
    const done = []
    try {
      for (let i = 0; i < queue.length; i += 1) {
        setAt(i)
        const result = await api.simulate(project, queue[i])
        done.push({ change: queue[i], twin: result.twin, impact: result.impact })
        setRows([...done])
        project = { ...result.twin, engine: project.engine }
      }
      setRows(done)
    } catch (failure) {
      logFailure('addons', failure)
      setError(describe('simulate', failure))
      setRows(done.length ? done : null)
    } finally {
      setRunning(false)
      setAt(-1)
    }
  }

  const summary = useMemo(() => {
    if (!rows || rows.length === 0) return null
    const last = rows[rows.length - 1]
    const twin = last.twin
    const addedIds = new Set()
    rows.forEach((row) => {
      const impact = row.impact
      if (impact.requested_requirement) addedIds.add(impact.requested_requirement.id)
      impact.proposed_requirements.forEach((req) => addedIds.add(req.id))
    })
    const links = rows.reduce((total, row) => total + row.impact.dependencies_added.length, 0)
    const touched = new Map()
    rows.forEach((row) => {
      row.impact.existing_affected.forEach((req) => {
        if (!touched.has(req.id)) touched.set(req.id, { ...req, addons: [] })
        touched.get(req.id).addons.push(row.change)
      })
    })
    const decisions = []
    rows.forEach((row) => {
      row.impact.questions.forEach((question) => {
        if (question.status !== 'open decision' && question.status !== 'missing') return
        if (decisions.some((d) => d.question === question.question)) return
        decisions.push({ ...question, addon: row.change })
      })
    })
    const risks = []
    rows.forEach((row) => {
      row.impact.risks.forEach((risk) => {
        if (risks.some((r) => r.title === risk.title)) return
        risks.push({ ...risk, addon: row.change })
      })
    })
    return {
      added: addedIds.size,
      links,
      hours: twin.requirements.length ? last.impact.effort.after : null,
      touched: [...touched.values()],
      decisions,
      risks,
    }
  }, [rows])

  const applyAll = async () => {
    if (!rows || rows.length === 0 || !onApplyTwin) return
    setApplying(true)
    setError(null)
    try {
      await onApplyTwin(rows[rows.length - 1].twin)
      onClose()
    } catch (failure) {
      logFailure('addons-apply', failure)
      setError(describe('apply', failure))
    } finally {
      setApplying(false)
    }
  }

  return (
    <div className="addons">
      <div className="addons-intro">
        <p className="addons-lead">
          Put the add-ons you are considering in one place and run them in the order you would build them. Nothing
          here touches the project until you apply it.
        </p>
        <div className="addons-baseline">
          <span className="mini-label">Baseline</span>
          <span className="addons-baseline-value">
            {baseline.count} requirements · {baseline.hours} · {baseline.fingerprint}
          </span>
        </div>
      </div>

      <div className="addons-builder">
        <label className="sr-only" htmlFor="addon-input">
          Add-on requirement
        </label>
        <div className="addons-field">
          <input
            id="addon-input"
            className="s-input"
            type="text"
            value={draft}
            placeholder="Describe an add-on requirement…"
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') add(draft)
            }}
          />
          <button type="button" className="s-btn s-btn-primary addons-add" onClick={() => add(draft)} disabled={draft.trim().length < 4}>
            Add
          </button>
        </div>

        {queue.length === 0 ? (
          <div className="addons-examples">
            <span className="mini-label">Try one</span>
            {EXAMPLES.map((example) => (
              <button key={example} type="button" className="s-example" onClick={() => add(example)}>
                {example}
              </button>
            ))}
          </div>
        ) : (
          <ol className="addons-queue">
            {queue.map((item, index) => (
              <li key={item} className="addons-queue-row" data-running={at === index ? 'true' : undefined}>
                <span className="addons-queue-n">{index + 1}</span>
                <span className="addons-queue-text">{item}</span>
                <button
                  type="button"
                  className="addons-queue-remove"
                  onClick={() => remove(index)}
                  aria-label={`Remove ${item}`}
                  disabled={running}
                >
                  ×
                </button>
              </li>
            ))}
          </ol>
        )}

        <div className="addons-run">
          <button
            type="button"
            className="s-btn s-btn-primary"
            onClick={run}
            disabled={queue.length === 0 || running}
          >
            {running
              ? `Simulating ${at + 1} of ${queue.length}…`
              : queue.length === 0
                ? 'Add an add-on to simulate'
                : `Simulate ${queue.length} add-on${queue.length === 1 ? '' : 's'}`}
          </button>
          {rows ? (
            <button type="button" className="s-btn s-btn-ghost" onClick={() => setRows(null)} disabled={running}>
              Clear result
            </button>
          ) : null}
        </div>
      </div>

      {error ? (
        <Failure
          compact
          title="The add-ons could not be simulated"
          sentence={error.sentence}
          onRetry={run}
          onStartOver={onClose}
        />
      ) : null}

      {summary ? (
        <div className="addons-result" ref={resultBox}>
          <div className="addons-headline">
            <div className="addons-stat">
              <span className="addons-stat-value">+{summary.added}</span>
              <span className="addons-stat-label">requirements</span>
            </div>
            <div className="addons-stat">
              <span className="addons-stat-value">{summary.hours ? `${summary.hours.low}–${summary.hours.high}` : '—'}</span>
              <span className="addons-stat-label">hours after</span>
            </div>
            <div className="addons-stat">
              <span className="addons-stat-value">+{summary.links}</span>
              <span className="addons-stat-label">new links</span>
            </div>
            <div className="addons-stat">
              <span className="addons-stat-value">{summary.touched.length}</span>
              <span className="addons-stat-label">existing touched</span>
            </div>
          </div>

          <section className="addons-block">
            <div className="addons-block-head">
              <span className="eyebrow">Build order</span>
              <span className="addons-block-note">Run in this order and each step lands on a project that already has the one before it.</span>
            </div>
            <ol className="addons-order">
              {rows.map((row, index) => {
                const impact = row.impact
                const requested = impact.requested_requirement
                const needs = ((requested && requested.depends_on) || []).slice(0, 4)
                const after = impact.effort.after
                const nothingNew = !requested
                return (
                  <li key={row.change} className="addons-order-row" data-empty={nothingNew ? 'true' : undefined}>
                    <span className="addons-order-n">{index + 1}</span>
                    <div className="addons-order-body">
                      <div className="addons-order-title">{requested ? requested.title : row.change}</div>
                      <div className="addons-order-meta">
                        {nothingNew ? (
                          <>already in the brief · no change</>
                        ) : (
                          <>
                            {needs.length ? <>after {needs.join(', ')} · </> : null}
                            {delta(impact.effort.delta)} · {after.low}–{after.high} h total
                          </>
                        )}
                      </div>
                    </div>
                  </li>
                )
              })}
            </ol>
          </section>

          <section className="addons-block">
            <div className="addons-block-head">
              <span className="eyebrow">What each add-on brings</span>
            </div>
            <div className="addons-cards">
              {rows.map((row) => {
                const impact = row.impact
                const requested = impact.requested_requirement
                const proposed = impact.proposed_requirements || []
                const duplicates = impact.duplicates || []
                return (
                  <div key={row.change} className="mini-card addons-card">
                    <div className="mini-head">
                      <span className="mini-label">{requested ? requested.id : 'no change'}</span>
                      <span className="mini-value">{requested ? delta(impact.effort.delta) : '—'}</span>
                    </div>
                    <div className="addons-card-title">{requested ? requested.title : row.change}</div>
                    <div className="addons-card-change">from “{row.change}”</div>

                    {proposed.length ? (
                      <div className="addons-card-line">
                        <span className="addons-card-key">Brings with it</span>
                        <span className="addons-card-value">
                          {proposed.map((req) => `${req.id} ${req.title}`).join(' · ')}
                        </span>
                      </div>
                    ) : null}

                    {impact.dependencies_added.length ? (
                      <div className="addons-card-line">
                        <span className="addons-card-key">New links</span>
                        <span className="addons-card-value">
                          {impact.dependencies_added.map((edge) => `${edge.from} → ${edge.to}`).join(' · ')}
                        </span>
                      </div>
                    ) : null}

                    {duplicates.length ? (
                      <div className="addons-card-line">
                        <span className="addons-card-key">Already in the brief</span>
                        <span className="addons-card-value">
                          {duplicates.map((dup) => `${dup.existing_id} ${dup.existing_title}`).join(' · ')}
                        </span>
                      </div>
                    ) : null}

                    {impact.risks.length ? (
                      <div className="addons-card-line">
                        <span className="addons-card-key">Risk</span>
                        <span className="addons-card-value">
                          {impact.risks.map((risk) => `${risk.title} (${risk.severity})`).join(' · ')}
                        </span>
                      </div>
                    ) : null}
                  </div>
                )
              })}
            </div>
          </section>

          {summary.touched.length ? (
            <section className="addons-block">
              <div className="addons-block-head">
                <span className="eyebrow">What it reaches in the project you already have</span>
              </div>
              <ul className="addons-touched">
                {summary.touched.map((req) => (
                  <li key={req.id} className="addons-touched-row">
                    <span className="list-id">{req.id}</span>
                    <span className="addons-touched-title">{req.title}</span>
                    <span className="addons-touched-count">{req.addons.length}</span>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}

          {summary.decisions.length ? (
            <section className="addons-block">
              <div className="addons-block-head">
                <span className="eyebrow">Settle these before you start</span>
                <span className="addons-block-note">{summary.decisions.length} open</span>
              </div>
              <ul className="addons-decisions">
                {summary.decisions.slice(0, 8).map((decision) => (
                  <li key={decision.question} className="addons-decision">
                    <span className="addons-decision-q">{decision.question}</span>
                    <span className="addons-decision-from">{decision.addon}</span>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}

          <div className="addons-actions">
            <button type="button" className="s-btn s-btn-primary" onClick={applyAll} disabled={applying || running}>
              {applying ? 'Applying…' : 'Apply all of it'}
            </button>
            <button type="button" className="s-btn s-btn-ghost" onClick={onClose} disabled={applying}>
              Not now
            </button>
          </div>
          <p className="addons-foot">
            Applying adds {summary.added} requirements and {summary.links} links to the project. The baseline is
            untouched until you do.
          </p>
        </div>
      ) : null}
    </div>
  )
}
