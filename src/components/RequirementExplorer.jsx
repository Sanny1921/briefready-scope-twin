import { useMemo, useState } from 'react'
import StatusPill from './StatusPill.jsx'

const FILTERS = [
  { key: 'all', label: 'All' },
  { key: 'confirmed', label: 'Confirmed' },
  { key: 'unclear', label: 'Unclear' },
  { key: 'missing', label: 'Missing' },
]

export default function RequirementExplorer({ requirements, affectedIds = [], newIds = [], onSelect }) {
  const [filter, setFilter] = useState('all')
  const affected = useMemo(() => new Set(affectedIds), [affectedIds])
  const added = useMemo(() => new Set(newIds), [newIds])

  const rows = requirements.filter((req) => (filter === 'all' ? true : req.status === filter))

  const counts = {
    all: requirements.length,
    confirmed: requirements.filter((r) => r.status === 'confirmed').length,
    unclear: requirements.filter((r) => r.status === 'unclear').length,
    missing: requirements.filter((r) => r.status === 'missing').length,
  }

  const open = (id) => {
    if (onSelect) onSelect(id)
  }

  return (
    <section className="section section-table" aria-labelledby="requirements-heading">
      <div className="section-head">
        <div>
          <div className="eyebrow">Step 2 · Check the requirements</div>
          <h2 className="h-section" id="requirements-heading">
            Every requirement, with its evidence
          </h2>
          <p className="section-desc">
            Read-only. Each row quotes the words in the brief that produced it, so you can check the grade yourself.
          </p>
        </div>
        <div className="row" role="group" aria-label="Filter requirements by status">
          {FILTERS.map((item) => (
            <button
              key={item.key}
              type="button"
              className="chip"
              data-active={filter === item.key}
              aria-pressed={filter === item.key}
              onClick={() => setFilter(item.key)}
            >
              {item.label} <span className="mono">{counts[item.key]}</span>
            </button>
          ))}
        </div>
      </div>

      {!requirements.length ? (
        <div className="section-body">
          <div className="empty">No requirements were extracted from this brief. Try a longer brief.</div>
        </div>
      ) : (
        <>
          <div className="table-scroll">
            <table className="grid">
              <thead>
                <tr>
                  <th scope="col">ID</th>
                  <th scope="col">Requirement</th>
                  <th scope="col">Category</th>
                  <th scope="col">Status</th>
                  <th scope="col">
                    <span className="th-help" title="How strongly the brief supports this requirement.">
                      Confidence
                    </span>
                  </th>
                  <th scope="col">
                    <span className="th-help" title="The exact words from the brief that this requirement comes from.">
                      Evidence
                    </span>
                  </th>
                  <th scope="col">
                    <span className="th-help" title="Requirements that must exist before this one can be built.">
                      Needs
                    </span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {rows.map((req) => {
                  const isNew = added.has(req.id)
                  const isAffected = affected.has(req.id) && !isNew
                  return (
                    <tr key={req.id} data-new={isNew}>
                      <td className="mono" style={{ fontSize: 11.5, color: 'var(--text-2)', whiteSpace: 'nowrap' }}>
                        {req.id}
                        {isNew ? <span className="tag tag-new">new</span> : null}
                      </td>
                      <td style={{ minWidth: 210 }}>
                        <button type="button" className="link-title" onClick={() => open(req.id)}>
                          {req.title}
                        </button>
                        {isAffected ? <span className="tag tag-affected">affected</span> : null}
                        {req.assumptions && req.assumptions.length ? (
                          <ul className="req-assumptions">
                            {req.assumptions.slice(0, 2).map((item) => (
                              <li key={item}>· {item}</li>
                            ))}
                          </ul>
                        ) : null}
                      </td>
                      <td style={{ fontSize: 12.5, color: 'var(--text-2)', whiteSpace: 'nowrap' }}>{req.category}</td>
                      <td>
                        <StatusPill status={req.status} proposed={req.proposed} />
                      </td>
                      <td>
                        <div className="row" style={{ gap: 8, flexWrap: 'nowrap' }}>
                          <div className="conf-bar" style={{ width: 56 }} aria-hidden="true">
                            <span style={{ width: `${Math.round(req.confidence * 100)}%` }} />
                          </div>
                          <span className="mono" style={{ fontSize: 11.5, color: 'var(--text-2)' }}>
                            {Math.round(req.confidence * 100)}%
                          </span>
                        </div>
                      </td>
                      <td style={{ maxWidth: 320 }}>
                        {req.evidence ? (
                          <span className="evidence">{req.evidence}</span>
                        ) : (
                          <span className="evidence-empty">No direct quote in the brief.</span>
                        )}
                      </td>
                      <td className="mono" style={{ fontSize: 11.5, color: 'var(--text-2)', whiteSpace: 'nowrap' }}>
                        {req.depends_on && req.depends_on.length ? req.depends_on.join(', ') : '—'}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>

          <div className="req-cards">
            {rows.map((req) => {
              const isNew = added.has(req.id)
              const isAffected = affected.has(req.id) && !isNew
              return (
                <div className="req-card" key={req.id} data-new={isNew}>
                  <div className="req-card-top">
                    <span className="req-card-id">
                      {req.id}
                      {isNew ? <span className="tag tag-new">new</span> : null}
                      {isAffected ? <span className="tag tag-affected">affected</span> : null}
                    </span>
                    <StatusPill status={req.status} proposed={req.proposed} />
                  </div>
                  <button type="button" className="link-title" style={{ marginTop: 8 }} onClick={() => open(req.id)}>
                    {req.title}
                  </button>
                  <dl>
                    <dt>Category</dt>
                    <dd>{req.category}</dd>
                    <dt>Confidence</dt>
                    <dd className="mono">{Math.round(req.confidence * 100)}%</dd>
                    <dt>Needs</dt>
                    <dd className="mono">{req.depends_on && req.depends_on.length ? req.depends_on.join(', ') : '—'}</dd>
                  </dl>
                  <details className="req-evidence">
                    <summary>Evidence</summary>
                    {req.evidence ? (
                      <p className="evidence" style={{ marginTop: 8 }}>
                        {req.evidence}
                      </p>
                    ) : (
                      <p className="evidence-empty" style={{ marginTop: 8 }}>
                        No direct quote in the brief.
                      </p>
                    )}
                  </details>
                </div>
              )
            })}
          </div>

          {!rows.length ? (
            <div className="section-body" style={{ paddingTop: 0 }}>
              <div className="empty">Nothing in this status.</div>
            </div>
          ) : null}
        </>
      )}
    </section>
  )
}
