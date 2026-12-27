import { useEffect, useMemo, useState } from 'react'
import Failure from './Failure.jsx'

/*
  Five reviewers read the same plan (block 59-64).

  Each one answers from its own interest - the client paying for it, the
  developer who has to build it, the person using it, whoever guards the data,
  and the investor watching what it costs to keep. Nothing here is a mood: every
  finding names the requirement it is about, how much it matters, what that
  reviewer wants, and, where two reviewers disagree, the other one answers.
*/

const PERSONA_COPY = {
  client: 'Pays for it and owns the outcome',
  developer: 'Has to build and keep it working',
  user: 'Uses the finished thing',
  security: 'Guards the data and the accounts',
  investor: 'Watches cost and what it returns',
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
                <div className="per-card" key={finding.id}>
                  <div className="per-card-top">
                    <span className="per-req">
                      {finding.requirement_id} {finding.requirement_title}
                    </span>
                    <Chip severity={finding.severity} />
                  </div>
                  <div className="per-claim">{finding.claim}</div>
                  <div className="per-wants">Wants: {finding.wants}</div>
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
