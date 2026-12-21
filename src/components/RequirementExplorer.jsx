import { useMemo, useState } from 'react'
import StatusPill from './StatusPill.jsx'

const FILTERS = [
  { key: 'all', label: 'All' },
  { key: 'confirmed', label: 'Confirmed' },
  { key: 'unclear', label: 'Unclear' },
  { key: 'missing', label: 'Missing' },
]

export default function RequirementExplorer({ requirements, affectedIds = [], newIds = [] }) {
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

  return (
    <div className="panel overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--line)] px-5 py-4">
        <div>
          <div className="eyebrow">Step 2 · Requirement intelligence</div>
          <h2 className="h-section mt-1">Every requirement, with its evidence</h2>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {FILTERS.map((item) => (
            <button
              key={item.key}
              type="button"
              className="chip"
              data-active={filter === item.key}
              onClick={() => setFilter(item.key)}
            >
              {item.label} <span className="mono text-[10.5px] opacity-70">{counts[item.key]}</span>
            </button>
          ))}
        </div>
      </div>

      <div className="overflow-x-auto">
        <table className="grid">
          <thead>
            <tr>
              <th>ID</th>
              <th>Requirement</th>
              <th>Category</th>
              <th>Status</th>
              <th>Confidence</th>
              <th>Evidence</th>
              <th>Needs</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((req) => {
              const isNew = added.has(req.id)
              const isAffected = affected.has(req.id) && !isNew
              return (
                <tr key={req.id} style={isNew ? { background: 'rgba(249,115,22,0.07)' } : undefined}>
                  <td className="mono whitespace-nowrap text-[11.5px] text-[var(--muted)]">
                    {req.id}
                    {isNew ? <span className="ml-1 text-orange-300">new</span> : null}
                  </td>
                  <td className="min-w-[190px]">
                    <div className="font-semibold text-slate-100">
                      {req.title}
                      {isAffected ? (
                        <span className="ml-2 rounded bg-orange-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-orange-300">
                          affected
                        </span>
                      ) : null}
                    </div>
                    {req.assumptions.length ? (
                      <ul className="mt-1 space-y-0.5 text-[11.5px] leading-snug text-[var(--muted)]">
                        {req.assumptions.slice(0, 2).map((item) => (
                          <li key={item}>· {item}</li>
                        ))}
                      </ul>
                    ) : null}
                  </td>
                  <td className="whitespace-nowrap text-[12px] text-slate-300">{req.category}</td>
                  <td>
                    <StatusPill status={req.status} proposed={req.proposed} />
                  </td>
                  <td>
                    <div className="flex items-center gap-2">
                      <div className="conf-bar w-14">
                        <span style={{ width: `${Math.round(req.confidence * 100)}%` }} />
                      </div>
                      <span className="mono text-[11px] text-[var(--muted)]">{Math.round(req.confidence * 100)}%</span>
                    </div>
                  </td>
                  <td className="max-w-[240px]">
                    <div className="evidence">{req.evidence || '—'}</div>
                  </td>
                  <td className="mono whitespace-nowrap text-[11.5px] text-[var(--muted)]">
                    {req.depends_on.length ? req.depends_on.join(', ') : '—'}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
      {!rows.length ? <div className="px-5 py-6 text-[13px] text-[var(--muted)]">Nothing in this status.</div> : null}
    </div>
  )
}
