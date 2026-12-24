import { useState } from 'react'

const STEPS = [
  { label: 'Paste the brief', short: 'Brief' },
  { label: 'Check the requirements', short: 'Requirements' },
  { label: 'See what needs what', short: 'Graph' },
  { label: 'Add one requirement', short: 'Add' },
  { label: 'Apply or discard', short: 'Apply' },
]

const DOT = {
  confirmed: 'var(--confirmed)',
  unclear: 'var(--unclear)',
  missing: 'var(--missing)',
  proposed: 'var(--proposed)',
}

const inr = (value) => '₹' + Math.round(value).toLocaleString('en-IN')

export default function AppRail({ analysis, previousBaseline, sim, applied, selectedId, onSelect, rate = 1200, onRate }) {
  const active = applied ? 4 : sim ? 3 : analysis ? 2 : 0
  const [pickerOpen, setPickerOpen] = useState(false)

  return (
    <aside className="s-rail" aria-label="Project and requirements">
      <div className="s-rail-block">
        <div className="s-label">Project</div>
        <div className="s-project">{analysis ? analysis.project.title : 'No brief yet'}</div>
        <div className="s-project-meta">
          {analysis
            ? `${analysis.project.brief.length} characters · ${analysis.metrics.total} requirements`
            : 'Paste a brief to start'}
        </div>
      </div>

      <ol className="s-steps" aria-label="Progress through the workflow">
        {STEPS.map((step, index) => {
          const state = index < active ? 'done' : index === active ? 'active' : 'upcoming'
          return (
            <li
              key={step.label}
              className="s-step"
              data-state={state}
              aria-current={state === 'active' ? 'step' : undefined}
            >
              <b aria-hidden="true">{state === 'done' ? '✓' : String(index + 1).padStart(2, '0')}</b>
              <span className="s-step-full">{step.label}</span>
              <span className="s-step-short">{step.short}</span>
            </li>
          )
        })}
      </ol>

      {analysis ? (
        <>
          <div className="s-rail-block s-req-head" style={{ borderBottom: 0, paddingBottom: 4 }} data-tour="requirements">
            <div className="s-label">Requirements</div>
            <button
              type="button"
              className="s-reqs-toggle"
              aria-expanded={pickerOpen}
              onClick={() => setPickerOpen((value) => !value)}
            >
              {analysis.project.requirements.length} requirements
              <span aria-hidden="true">{pickerOpen ? '▴' : '▾'}</span>
            </button>
          </div>
          <ul className="s-reqs" data-open={pickerOpen} data-tour="requirements-list">
            {analysis.project.requirements.length === 0 ? (
              <li className="s-req-empty">
                No requirements read yet. The analysis is still running, or the brief needs a sentence more.
              </li>
            ) : null}
            {analysis.project.requirements.map((req) => (
              <li key={req.id}>
                <button
                  type="button"
                  className="s-req"
                  data-active={selectedId === req.id}
                  onClick={() => {
                    onSelect(req.id)
                    setPickerOpen(false)
                  }}
                  title={req.title}
                >
                  <span className="id">{req.id}</span>
                  <span className="t">{req.title}</span>
                  <i
                    style={{ background: DOT[req.proposed ? 'proposed' : req.status] || DOT.proposed }}
                    aria-label={req.proposed ? 'proposed' : req.status}
                  />
                </button>
              </li>
            ))}
          </ul>
        </>
      ) : null}

      <div className="s-rail-foot">
        <div className="s-label">Baseline locked</div>
        <div className="s-foot-value">{analysis ? analysis.fingerprint : '—'}</div>
        <div className="s-foot-effort" data-tour="effort">
          {analysis ? (
            <>
              {analysis.effort.low}–{analysis.effort.high} <small>h</small>
            </>
          ) : (
            '—'
          )}
        </div>
        <div className="s-foot-note">Illustrative effort</div>
        {analysis ? (
          <div className="s-foot-cost" data-tour="cost">
            <div className="s-foot-cost-value">
              {inr(analysis.effort.low * rate)}–{inr(analysis.effort.high * rate)}
            </div>
            <label className="s-foot-rate">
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
        ) : null}
        {previousBaseline ? (
          <div className="s-foot-prev">
            Previous baseline <span className="mono">{previousBaseline.fingerprint}</span> · {previousBaseline.count} requirements
          </div>
        ) : null}
        <div className="s-credit">
          BriefReady · CodeWarriors India 2026
          <br />
          Team POINTLESS.EXE
        </div>
      </div>
    </aside>
  )
}
