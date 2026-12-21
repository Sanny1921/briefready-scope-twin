import { useEffect } from 'react'
import StatusPill from './StatusPill.jsx'

export default function RequirementDrawer({ requirement, titles = {}, onClose }) {
  useEffect(() => {
    const onKey = (event) => {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  if (!requirement) return null
  const req = requirement

  return (
    <div className="drawer-backdrop" role="dialog" aria-modal="true" aria-labelledby="drawer-title" onClick={onClose}>
      <div className="drawer" onClick={(event) => event.stopPropagation()}>
        <div className="row" style={{ justifyContent: 'space-between' }}>
          <span className="mono" style={{ fontSize: 12, color: 'var(--text-2)' }}>
            {req.id}
          </span>
          <button type="button" className="btn btn-ghost btn-sm" onClick={onClose} aria-label="Close requirement details">
            Close
          </button>
        </div>

        <h2 className="h-section" id="drawer-title" style={{ marginTop: 8 }}>
          {req.title}
        </h2>

        <div style={{ marginTop: 10 }}>
          <StatusPill status={req.status} proposed={req.proposed} />
        </div>

        <dl style={{ margin: '16px 0 0' }}>
          <div className="drawer-row">
            <dt>Category</dt>
            <dd>{req.category}</dd>
          </div>
          <div className="drawer-row">
            <dt>Confidence</dt>
            <dd className="mono">{Math.round(req.confidence * 100)}%</dd>
          </div>
          <div className="drawer-row">
            <dt>Status</dt>
            <dd>{req.proposed ? 'Proposed' : req.status}</dd>
          </div>
          <div className="drawer-row">
            <dt>Evidence</dt>
            <dd>
              {req.evidence ? <span className="evidence">{req.evidence}</span> : <span className="evidence-empty">No direct quote in the brief.</span>}
            </dd>
          </div>
          <div className="drawer-row">
            <dt>Needs</dt>
            <dd>
              {req.depends_on && req.depends_on.length ? (
                <ul className="list-plain">
                  {req.depends_on.map((id) => (
                    <li key={id}>
                      <span className="list-id">{id}</span>
                      <span>{titles[id] || id}</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <span className="evidence-empty">Nothing. This requirement stands alone.</span>
              )}
            </dd>
          </div>
          <div className="drawer-row">
            <dt>Assumptions</dt>
            <dd>
              {req.assumptions && req.assumptions.length ? (
                <ul className="list-plain">
                  {req.assumptions.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
              ) : (
                <span className="evidence-empty">None recorded.</span>
              )}
            </dd>
          </div>
        </dl>

        <p className="helper" style={{ marginTop: 14 }}>
          BriefReady grades each requirement from the words in the brief. The evidence quote and the assumptions above
          are what this grade rests on. Nothing here changes the baseline.
        </p>
      </div>
    </div>
  )
}
