import { useMemo, useState } from 'react'
import StatusPill from './StatusPill.jsx'

function Group({ title, hint, requirements }) {
  return (
    <div>
      <div className="mini-head">
        <span className="mini-label">{title}</span>
        <span className="mono" style={{ fontSize: 12, color: 'var(--text-2)' }}>
          {requirements.length}
        </span>
      </div>
      {hint ? <div className="mini-sub">{hint}</div> : null}
      <ul className="list-plain" style={{ marginTop: 10 }}>
        {requirements.map((req) => (
          <li key={req.id} style={{ alignItems: 'flex-start' }}>
            <span className="list-id">{req.id}</span>
            <span style={{ flex: 1 }}>{req.title}</span>
            <StatusPill status={req.status} proposed={req.proposed} />
          </li>
        ))}
        {!requirements.length ? <li className="evidence-empty">None.</li> : null}
      </ul>
    </div>
  )
}

function buildText(brief) {
  const byId = {}
  brief.requirements.forEach((req) => {
    byId[req.id] = req
  })
  const lines = []
  lines.push('BRIEFREADY — UPDATED BRIEF')
  lines.push(`Project: ${brief.title}`)
  lines.push('')
  const group = (label, ids) => {
    lines.push(label)
    ids.forEach((id) => {
      const req = byId[id]
      if (!req) return
      lines.push(`  ${req.id}  ${req.title} [${req.status}] (${req.category})`)
      if (req.evidence) lines.push(`        evidence: ${req.evidence}`)
      if (req.depends_on.length) lines.push(`        needs: ${req.depends_on.join(', ')}`)
      req.assumptions.forEach((assumption) => lines.push(`        assumption: ${assumption}`))
    })
    lines.push('')
  }
  group('CONFIRMED', brief.groups.confirmed)
  group('UNCLEAR', brief.groups.unclear)
  group('MISSING', brief.groups.missing)
  group('PROPOSED (not confirmed)', brief.groups.proposed)
  lines.push(`EFFORT (illustrative): ${brief.effort.low}-${brief.effort.high} h`)
  lines.push('')
  lines.push('CLARIFICATION QUESTIONS')
  brief.questions.forEach((question) => lines.push(`  - ${question.question}`))
  return lines.join('\n')
}

export default function UpdatedBrief({ applied }) {
  const brief = applied.brief
  const [copied, setCopied] = useState(false)
  const [copyFailed, setCopyFailed] = useState(false)

  const byId = useMemo(() => {
    const map = {}
    brief.requirements.forEach((req) => {
      map[req.id] = req
    })
    return map
  }, [brief])

  const pick = (ids) => ids.map((id) => byId[id]).filter(Boolean)

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(buildText(brief))
      setCopied(true)
      setCopyFailed(false)
      setTimeout(() => setCopied(false), 2400)
    } catch (error) {
      setCopied(false)
      setCopyFailed(true)
    }
  }

  return (
    <section className="section fade-in" aria-labelledby="updated-heading">
      <div className="document-head" data-tour="brief-head">
        <div>
          <div className="eyebrow">Step 5 · Updated brief</div>
          <h2 className="document-title" id="updated-heading">
            Ready for the client conversation
          </h2>
          <p className="section-desc">
            Effort, illustrative:{' '}
            <span className="mono" style={{ color: 'var(--text)' }}>
              {brief.effort.low}–{brief.effort.high} h
            </span>{' '}
            · fingerprint <span className="mono">{brief.fingerprint}</span>
          </p>
        </div>
        <div style={{ textAlign: 'right' }}>
          <button type="button" className="btn btn-primary" onClick={copy}>
            {copied ? 'Copied' : 'Copy brief'}
          </button>
          {copied ? <div className="copy-ok">Copied. The whole brief is on your clipboard.</div> : null}
          {copyFailed ? <div className="copy-fail">Copy failed. Select the text and copy it manually.</div> : null}
        </div>
      </div>

      <div className="document-body" data-tour="brief-groups">
        <div className="mini-grid-3">
          <div className="mini-card">
            <Group title="Confirmed" hint="Stated in the brief, safe to build" requirements={pick(brief.groups.confirmed)} />
          </div>
          <div className="mini-card">
            <Group
              title="Unclear & missing"
              hint="Needs a client answer before it can be built"
              requirements={[...pick(brief.groups.unclear), ...pick(brief.groups.missing)].filter((req) => !req.proposed)}
            />
          </div>
          <div className="mini-card">
            <Group
              title="Proposed"
              hint="Suggested by BriefReady, still unconfirmed"
              requirements={pick(brief.groups.proposed)}
            />
          </div>
        </div>

        <div className="mini-card" style={{ marginTop: 12 }}>
          <div className="mini-label">Clarification questions</div>
          {brief.questions.length ? (
            <ul className="list-plain" style={{ marginTop: 10, display: 'grid', gap: 6 }}>
              {brief.questions.map((question) => (
                <li key={`${question.requirement}-${question.question}`}>
                  <span className="list-id">{question.requirement}</span>
                  <span>{question.question}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="evidence-empty">No open question. Every requirement is either confirmed or proposed.</p>
          )}
        </div>

        <p className="helper" style={{ marginTop: 12 }}>
          AI proposals stay proposed until the user or the client confirms them. Effort figures are illustrative, not a
          quote.
        </p>
      </div>
    </section>
  )
}
