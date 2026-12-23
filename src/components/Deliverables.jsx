import { useMemo, useState } from 'react'

const ORDER = { confirmed: 0, unclear: 1, missing: 2, proposed: 3 }

const LABEL = {
  confirmed: 'Confirmed',
  unclear: 'Unclear',
  missing: 'Missing',
  proposed: 'Proposed',
}

export default function Deliverables({ analysis }) {
  const [ticked, setTicked] = useState({})

  const requirements = useMemo(() => {
    const list = (analysis.project.requirements || []).slice()
    return list.sort((a, b) => {
      const left = ORDER[a.proposed ? 'proposed' : a.status] ?? 9
      const right = ORDER[b.proposed ? 'proposed' : b.status] ?? 9
      return left - right
    })
  }, [analysis])

  // A work item can be shared by two requirements. It is counted once in the
  // effort and ticked once here, so a repeat shows the same box and says so.
  const seen = new Set()
  const rows = []
  for (const req of requirements) {
    const items = (req.work_items || []).map((item) => {
      const shared = seen.has(item.key)
      if (!shared) seen.add(item.key)
      return { ...item, shared }
    })
    rows.push({ req, items })
  }

  const totalItems = seen.size
  const openQuestions = requirements.filter(
    (req) => !req.proposed && (req.status === 'unclear' || req.status === 'missing')
  )

  const tick = (id) => setTicked((state) => ({ ...state, [id]: !state[id] }))
  const tickedCount = Object.values(ticked).filter(Boolean).length

  return (
    <div className="deliv">
      <p className="deliv-lead">
        Every piece of work this scope implies, one line each, grouped by the requirement that asks for it. Tick what
        you and the client have agreed. Nothing here is saved, sent or counted against the effort.
      </p>

      <div className="deliv-strip">
        <div>
          <div className="s-label">Deliverables</div>
          <b>{totalItems}</b>
        </div>
        <div>
          <div className="s-label">Requirements</div>
          <b>{requirements.length}</b>
        </div>
        <div>
          <div className="s-label">Ticked</div>
          <b>
            {tickedCount}/{totalItems}
          </b>
        </div>
        <div>
          <div className="s-label">Effort, illustrative</div>
          <b>
            {analysis.effort.low}–{analysis.effort.high} h
          </b>
        </div>
      </div>

      {rows.map(({ req, items }) => (
        <section className="deliv-group" key={req.id}>
          <div className="deliv-head">
            <span className="deliv-id">{req.id}</span>
            <span className="deliv-title">{req.title}</span>
            <span className="deliv-status" data-status={req.proposed ? 'proposed' : req.status}>
              {LABEL[req.proposed ? 'proposed' : req.status] || req.status}
            </span>
            <span className="deliv-cat">{req.category}</span>
          </div>

          {items.length === 0 ? (
            <p className="deliv-none">No work item recorded for this requirement yet.</p>
          ) : (
            <ul className="deliv-items">
              {items.map((item) => (
                <li key={item.key}>
                  <label>
                    <input type="checkbox" checked={Boolean(ticked[item.key])} onChange={() => tick(item.key)} />
                    <span className="deliv-item-label">{item.label}</span>
                    {item.shared ? (
                      <span className="deliv-shared">counted once</span>
                    ) : (
                      <span className="deliv-hours">{item.hours} h</span>
                    )}
                  </label>
                </li>
              ))}
            </ul>
          )}

          {req.proposed ? (
            <p className="deliv-note">Proposed by Scope Twin. Only in the project once you apply the change.</p>
          ) : null}
        </section>
      ))}

      {openQuestions.length > 0 ? (
        <section className="deliv-group">
          <div className="deliv-head">
            <span className="deliv-title">Settle these before you commit</span>
          </div>
          <ul className="deliv-items deliv-questions">
            {openQuestions.map((req) => (
              <li key={req.id}>
                <span className="deliv-id">{req.id}</span>
                <span className="deliv-item-label">
                  {req.title}
                  {req.question ? <span className="deliv-question"> {req.question}</span> : null}
                </span>
                <span className="deliv-status" data-status={req.status}>
                  {LABEL[req.status] || req.status}
                </span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <p className="deliv-foot">
        Hours are an illustrative engineering estimate, not a quote, and shared work is counted once across the whole
        checklist.
      </p>
    </div>
  )
}
