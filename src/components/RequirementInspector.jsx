import { useEffect, useRef, useState } from 'react'
import StatusPill from './StatusPill.jsx'
import SimulationImpactPanel from './SimulationImpactPanel.jsx'
import Advisor from './Advisor.jsx'

const STATUS_COLOUR = {
  confirmed: 'var(--confirmed)',
  unclear: 'var(--unclear)',
  missing: 'var(--missing)',
  proposed: 'var(--proposed)',
}

const inr = (value) => '₹' + Math.round(value).toLocaleString('en-IN')

function Confidence({ value, status, proposed }) {
  const pct = Math.round((value || 0) * 100)
  const colour = STATUS_COLOUR[proposed ? 'proposed' : status] || 'var(--confirmed)'
  return (
    <div className="s-conf">
      <div className="s-conf-top">
        <span className="s-sec-label">Confidence</span>
        <span className="s-conf-val">{pct}%</span>
      </div>
      <div className="s-conf-track">
        <span className="s-conf-fill" style={{ width: `${pct}%`, background: colour }} />
      </div>
    </div>
  )
}

function Accordion({ children, title = 'How was this determined?' }) {
  const [open, setOpen] = useState(false)
  return (
    <div className="s-acc" data-open={open ? 'true' : 'false'}>
      <button type="button" className="s-acc-head" aria-expanded={open ? 'true' : 'false'} onClick={() => setOpen((value) => !value)}>
        <span>{title}</span>
        <svg width="10" height="10" viewBox="0 0 10 10" fill="none" aria-hidden="true">
          <path d="M2.5 3.7 5 6.2l2.5-2.5" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
        </svg>
      </button>
      {open ? <div className="s-acc-body">{children}</div> : null}
    </div>
  )
}

function RequirementDetail({
  requirement,
  titles,
  decision,
  onClear,
  onSelect,
  onSimulateChange,
  analysis,
  project,
  onApplyAlternative,
  onUndoAlternative,
}) {
  const req = requirement
  return (
    <>
      <div className="s-insp-head">
        <span>Requirement</span>
        <b>{req.id}</b>
      </div>
      <h2 className="s-insp-title">{req.title}</h2>
      <div className="s-insp-tags">
        <StatusPill status={req.status} proposed={req.proposed} />
        <span className="s-insp-cat">{req.category}</span>
      </div>

      <Confidence value={req.confidence} status={req.status} proposed={req.proposed} />

      <Advisor
        analysis={analysis}
        requirement={requirement}
        project={project}
        onApplyAlternative={onApplyAlternative}
        onUndoAlternative={onUndoAlternative}
      />

      <div className="s-sec">
        <div className="s-sec-label">Evidence in the brief</div>
        {req.evidence ? (
          <blockquote className="s-quote">“{req.evidence}”</blockquote>
        ) : (
          <div className="s-empty">
            No direct quote in the brief. This one is implied, not stated.
          </div>
        )}
      </div>

      <div className="s-sec">
        <div className="s-sec-label">Dependencies</div>
        {req.depends_on && req.depends_on.length ? (
          req.depends_on.map((id) => (
            <button type="button" key={id} className="s-dep s-dep-btn" onClick={() => onSelect(id)}>
              <span className="id">{id}</span>
              <span>{titles[id] || id}</span>
              <svg width="10" height="10" viewBox="0 0 10 10" fill="none" aria-hidden="true">
                <path d="M3.5 2 6.5 5l-3 3" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
              </svg>
            </button>
          ))
        ) : (
          <div className="s-empty">Nothing. This requirement stands alone.</div>
        )}
      </div>

      <div className="s-sec">
        <div className="s-sec-label">Assumptions</div>
        {req.assumptions && req.assumptions.length ? (
          req.assumptions.map((item) => (
            <div className="s-bullet" key={item}>
              {item}
            </div>
          ))
        ) : (
          <div className="s-empty">None recorded.</div>
        )}
      </div>

      <div className="s-sec">
        <div className="s-sec-label">Decision needed</div>
        {decision ? (
          <div className="s-callout">
            <span className="s-callout-icon" aria-hidden="true">
              !
            </span>
            <span>{decision}</span>
          </div>
        ) : (
          <div className="s-empty">Nothing is waiting on the client for this requirement.</div>
        )}
      </div>

      <Accordion>
        <div className="s-acc-line">
          <b>The model read this line</b>
          <span>{req.evidence ? `“${req.evidence}”` : 'Nothing in the brief names it directly.'}</span>
        </div>
        <div className="s-acc-line">
          <b>The engine computed</b>
          <span>
            {req.work_items ? `${req.work_items.length} work items, ${req.effort.low}–${req.effort.high} h` : 'No work items'}
            {' · '}
            {Math.round((req.confidence || 0) * 100)}% confidence, graded {req.proposed ? 'proposed' : req.status}
          </span>
        </div>
        <div className="s-acc-line">
          <b>Where it came from</b>
          <span>{req.source === 'change' ? 'The change you simulated, not the original brief.' : 'The brief as pasted.'}</span>
        </div>
      </Accordion>

      <div className="s-acts">
        <button type="button" className="s-btn s-btn-primary" onClick={onSimulateChange}>
          Simulate a change
        </button>
        <button type="button" className="s-btn s-btn-ghost" onClick={onClear}>
          Clear selection
        </button>
      </div>
    </>
  )
}

function Overview({ analysis, onSelect, rate, onRate, previousBaseline }) {
  const { metrics, effort } = analysis
  const first = analysis.project.requirements[0] || null
  return (
    <>
      <div className="s-insp-head">
        <span>Project scope</span>
      </div>
      <h2 className="s-insp-title">{analysis.project.title}</h2>
      <p className="s-empty s-insp-lede">
        Select a requirement in the graph to see the words it came from, what it needs and what it unlocks.
      </p>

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

      <div className="s-sec" data-tour="effort">
        <div className="s-sec-label">Illustrative effort</div>
        <div className="s-effort">
          {effort.low}–{effort.high} <small>h</small>
        </div>
        <div className="s-foot-note">A range, not a quote. Shared work is counted once.</div>
      </div>

      <div className="s-sec" data-tour="cost">
        <div className="s-sec-label">Cost at your rate</div>
        <div className="s-cost">
          {inr(effort.low * rate)}–{inr(effort.high * rate)}
        </div>
        <label className="s-rate">
          <span>at ₹</span>
          <input
            type="number"
            min="1"
            step="50"
            inputMode="numeric"
            value={rate}
            onChange={(event) => {
              const next = Number(event.target.value)
              if (onRate && Number.isFinite(next) && next > 0) onRate(next)
            }}
            aria-label="Hourly rate used for the cost estimate"
          />
          <span>per hour</span>
        </label>
        <div className="s-foot-note">Hours × your rate. Change the rate to match what you charge.</div>
      </div>

      <div className="s-sec">
        <div className="s-sec-label">Baseline locked</div>
        <div className="s-foot-value">{analysis.fingerprint}</div>
        {previousBaseline ? (
          <div className="s-foot-note">
            Previous baseline {previousBaseline.fingerprint} · {previousBaseline.count} requirements
          </div>
        ) : null}
      </div>

      <div className="s-sec">
        <div className="s-sec-label">Brief</div>
        <blockquote className="s-quote">{analysis.project.brief}</blockquote>
      </div>

      <div className="s-acts">
        {first ? (
          <button type="button" className="s-btn s-btn-ghost" onClick={() => onSelect(first.id)}>
            Inspect {first.id}
          </button>
        ) : (
          <div className="s-empty">No requirement has been read from this text yet.</div>
        )}
        <div className="s-credit">
          BriefReady · CodeWarriors India 2026
          <br />
          Team POINTLESS.EXE
        </div>
      </div>
    </>
  )
}

function EmptyPanel() {
  return (
    <>
      <div className="s-insp-head">
        <span>Inspector</span>
      </div>
      <h2 className="s-insp-title">Nothing to inspect yet</h2>
      <p className="s-empty s-insp-lede">
        Paste a brief in the middle. BriefReady reads it, marks each requirement Confirmed, Unclear or Missing, and
        draws the dependency graph here. Selecting a requirement opens its evidence in this panel.
      </p>
    </>
  )
}

export default function RequirementInspector(props) {
  const {
    analysis,
    requirement,
    titles = {},
    decisions = [],
    sim,
    applied,
    applying,
    onApply,
    onDiscard,
    onOpenReport,
    onSelect,
    onClear,
    open = false,
    onClose,
    collapsed = false,
    onToggleCollapse,
    onSimulateChange,
    projectId,
    ensureProject,
    baselineFingerprint,
    onSavedScenario,
    rate = 1200,
    onRate,
    previousBaseline,
    onApplyAlternative,
    onUndoAlternative,
  } = props

  const [dy, setDy] = useState(0)
  const startY = useRef(null)
  const asideRef = useRef(null)

  const resetKey = `${sim ? 'sim' : requirement ? requirement.id : analysis ? 'overview' : 'empty'}:${applied ? 'applied' : 'open'}`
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

  const decision = requirement
    ? requirement.question ||
      (decisions.find((item) => item.source_requirement === requirement.id) || {}).question ||
      ''
    : ''

  return (
    <aside
      ref={asideRef}
      className={`s-insp${open ? ' is-open' : ''}${collapsed ? ' is-collapsed' : ''}`}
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

      <button
        type="button"
        className="s-insp-expand"
        onClick={onToggleCollapse}
        aria-label="Expand the inspector"
        aria-expanded={collapsed ? 'false' : 'true'}
        title="Expand the inspector"
      >
        <svg width="12" height="12" viewBox="0 0 12 12" fill="none" aria-hidden="true">
          <path d="M7 2.5 3.5 6 7 9.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>

      <div className="s-insp-body">
        {!collapsed ? (
          <button
            type="button"
            className="s-insp-collapse"
            onClick={onToggleCollapse}
            aria-label="Collapse the inspector"
            title="Collapse the inspector"
          >
            <svg width="12" height="12" viewBox="0 0 12 12" fill="none" aria-hidden="true">
              <path d="M5 2.5 8.5 6 5 9.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>
        ) : null}

        {!analysis ? (
          <EmptyPanel />
        ) : sim ? (
          <SimulationImpactPanel
            sim={sim}
            analysis={analysis}
            applied={applied}
            applying={applying}
            onApply={onApply}
            onDiscard={onDiscard}
            onOpenReport={onOpenReport}
            onSelect={onSelect}
            projectId={projectId}
            ensureProject={ensureProject}
            baselineFingerprint={baselineFingerprint}
            onSavedScenario={onSavedScenario}
          />
        ) : requirement ? (
          <RequirementDetail
            requirement={requirement}
            titles={titles}
            decision={decision}
            onClear={onClear}
            onSelect={onSelect}
            onSimulateChange={onSimulateChange}
            analysis={analysis}
            project={analysis ? analysis.project : null}
            onApplyAlternative={onApplyAlternative}
            onUndoAlternative={onUndoAlternative}
          />
        ) : (
          <Overview
            analysis={analysis}
            onSelect={onSelect}
            rate={rate}
            onRate={onRate}
            previousBaseline={previousBaseline}
          />
        )}
      </div>
    </aside>
  )
}
