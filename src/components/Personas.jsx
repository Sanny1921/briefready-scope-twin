import { useEffect, useMemo, useState } from 'react'
import Failure from './Failure.jsx'

/*
  Four reviewers read the same plan (block 59-64).

  Each one answers from its own interest - the client paying for it, the
  developer who has to build it, the person using it, and whoever guards the
  data. Nothing here is a mood: every finding names the requirement it is
  about, how much it matters, what that reviewer wants, and, where two
  reviewers disagree, the other one answers.
*/

const PERSONA_COPY = {
  client: 'Pays for it and owns the outcome',
  developer: 'Has to build and keep it working',
  user: 'Uses the finished thing',
  security: 'Guards the data and the accounts',
}

const SEVERITY_COLOR = {
  high: 'var(--missing)',
  medium: 'var(--unclear)',
  low: 'var(--proposed)',
}

function Chip({ severity }) {
  return (
    <span className="per-sev" style={{ color: SEVERITY_COLOR[severity] || 'var(--text-dim)' }}>
      {severity}
    </span>
  )
}

export default function Personas({ analysis }) {
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const [who, setWho] = useState(null)
  const [resolved, setResolved] = useState({})

  // Resolved is a working state, not a fact about the brief: it is kept on this
  // device per project, so closing the sheet does not lose the work of reading
  // through the findings.
  const storeKey = 'briefready:persona-resolved:' + ((analysis && analysis.fingerprint) || 'project')
  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(storeKey)
      if (raw) setResolved(JSON.parse(raw) || {})
    } catch (problem) {
      setResolved({})
    }
  }, [storeKey])

  const markResolved = (id, next) => {
    setResolved((current) => {
      const updated = { ...current }
      if (next) updated[id] = true
      else delete updated[id]
      try {
        window.localStorage.setItem(storeKey, JSON.stringify(updated))
      } catch (problem) {
        // A full or blocked store must not stop the sheet working.
      }
      return updated
    })
  }

  const load = async () => {
    setLoading(true)
    setError(null)
    try {
      const response = await fetch('/api/personas', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ analysis }),
      })
      const payload = await response.json().catch(() => ({}))
      if (!response.ok) throw new Error(payload.error || 'The reviewers could not read this plan.')
      setData(payload)
      setWho(payload.personas?.[0]?.id || null)
    } catch (problem) {
      setError(problem.message || 'The reviewers could not read this plan.')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    load()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const openCount = useMemo(() => {
    const all = data?.findings || []
    return all.filter((finding) => !resolved[finding.id]).length
  }, [data, resolved])

  const answers = useMemo(() => {
    const map = {}
    for (const turn of data?.debate || []) map[turn.answers_finding_id] = turn
    return map
  }, [data])

  if (loading) return <div className="s-empty">The five reviewers are reading the plan…</div>
  if (error) return <Failure compact title="That did not work" message={error} onRetry={load} />
  if (!data) return null

  const persona = (data.personas || []).find((entry) => entry.id === who) || data.personas?.[0]
  const counts = data.consolidated?.counts || {}

  return (
    <div className="per">
      <div className="per-headline">{data.consolidated?.headline}</div>
      <div className="per-verdict">{data.consolidated?.verdict}</div>

      <div className="per-open">
        <strong>{openCount}</strong> of {data.findings.length} findings still open
        {openCount < data.findings.length ? ' · ' + (data.findings.length - openCount) + ' resolved' : ''}
      </div>

      <div className="per-summary">
        <div className="s-sec-label">What to take back to the client</div>
        {(data.consolidated?.summary || []).map((block) => (
          <div className="per-sum-card" key={block.persona}>
            <div className="per-sum-head">
              <span className="per-sum-name">{block.label}</span>
              <span className="per-sum-reason">{block.reason}</span>
            </div>
            {block.lines.map((line) => (
              <div className="per-sum-line" key={line.kind}>
                <span className="per-sum-kind">{line.kind}</span>
                {line.items.length ? (
                  <ul className="per-sum-items">
                    {line.items.map((item) => (
                      <li key={item}>{item}</li>
                    ))}
                  </ul>
                ) : (
                  <span className="per-sum-empty">Nothing here.</span>
                )}
              </div>
            ))}
            <div className="per-sum-opinion">{block.opinion}</div>
          </div>
        ))}
      </div>

      <div className="s-sec-label" style={{ marginTop: 16 }}>The findings in full</div>

      <div className="per-tabs">
        {(data.personas || []).map((entry) => (
          <button
            type="button"
            key={entry.id}
            className="per-tab"
            data-active={entry.id === persona?.id ? 'true' : 'false'}
            onClick={() => setWho(entry.id)}
          >
            <span className="per-tab-name">{entry.label}</span>
            <span className="per-tab-count">{counts[entry.id] ?? entry.findings.length}</span>
          </button>
        ))}
      </div>

      {persona ? (
        <>
          <div className="adv-note">{PERSONA_COPY[persona.id] || ''}</div>
          {(persona.findings || []).length === 0 ? (
            <div className="s-empty">This reviewer raised nothing on this plan.</div>
          ) : (
            persona.findings.map((finding) => {
              const answer = answers[finding.id]
              return (
                <div className="per-card" key={finding.id} data-resolved={resolved[finding.id] ? 'true' : 'false'}>
                  <div className="per-card-top">
                    <span className="per-req">
                      {finding.requirement_id} {finding.requirement_title}
                    </span>
                    <Chip severity={finding.severity} />
                  </div>
                  <div className="per-claim">{finding.claim}</div>
                  <div className="per-wants">Wants: {finding.wants}</div>
                  <button
                    type="button"
                    className="per-resolve"
                    data-resolved={resolved[finding.id] ? 'true' : 'false'}
                    onClick={() => markResolved(finding.id, !resolved[finding.id])}
                  >
                    {resolved[finding.id] ? 'Resolved - reopen' : 'Mark resolved'}
                  </button>
                  {answer ? (
                    <div className="per-answer">
                      {answer.responder_label} answers: {answer.response}
                      {answer.outcome === 'unresolved' ? ' Not settled here: the client decides.' : null}
                    </div>
                  ) : null}
                </div>
              )
            })
          )}
        </>
      ) : null}

      <div className="adv-block" style={{ marginTop: 14 }}>
        <div className="s-sec-label">Where they disagree</div>
        {(data.conflicts || []).length === 0 ? (
          <div className="s-empty">No two reviewers want different things here.</div>
        ) : (
          data.conflicts.map((conflict) => (
            <div className="per-card" key={conflict.id}>
              <div className="per-card-top">
                <span className="per-req">{conflict.subject}</span>
              </div>
              {conflict.sides.map((side) => (
                <div className="per-side" key={side.finding_id}>
                  <span className="per-side-who">{side.persona_label}</span>
                  <span className="per-side-claim">{side.claim}</span>
                </div>
              ))}
            </div>
          ))
        )}
      </div>

      <div className="adv-block">
        <div className="s-sec-label">The brief never mentions these</div>
        {(data.missing || []).length === 0 ? (
          <div className="s-empty">Nothing was added that the brief does not mention.</div>
        ) : (
          data.missing.map((entry) => (
            <div className="per-missing" key={entry.id}>
              <span className="per-req">
                {entry.requirement_id} {entry.title}
              </span>
              <span className="per-why">
                {entry.why} Raised by {(entry.raised_by || []).join(', ')}.
              </span>
            </div>
          ))
        )}
      </div>

      <div className="adv-block">
        <div className="s-sec-label">Questions to take to the client</div>
        {(data.questions || []).length === 0 ? (
          <div className="s-empty">No open questions.</div>
        ) : (
          <ul className="adv-reasons">
            {data.questions.map((entry) => (
              <li key={entry.question}>
                {entry.question}
                <span className="per-why"> ({(entry.raised_by || []).join(', ')})</span>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="adv-block">
        <div className="s-sec-label">Settle before building</div>
        {(data.consolidated?.must_fix_before_build || []).length === 0 ? (
          <div className="s-empty">Nothing has to be settled first.</div>
        ) : (
          (data.consolidated.must_fix_before_build || []).map((entry) => (
            <div className="per-missing" key={entry.requirement_id + entry.persona}>
              <span className="per-req">
                {entry.requirement_id} {entry.title}
              </span>
              <span className="per-why">
                {entry.persona_label || entry.persona}: {entry.wants}
              </span>
            </div>
          ))
        )}
      </div>
    </div>
  )
}
