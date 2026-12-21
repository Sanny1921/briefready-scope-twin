import { useMemo, useState } from 'react'
import StatusPill from './StatusPill.jsx'

function Group({ title, hint, requirements }) {
  return (
    <div>
      <div className="flex items-baseline justify-between gap-2">
        <div className="text-[10.5px] uppercase tracking-[0.13em] text-[var(--muted)]">{title}</div>
        <span className="mono text-[11px] text-[var(--muted)]">{requirements.length}</span>
      </div>
      {hint ? <div className="mt-0.5 text-[11px] text-[var(--muted)]">{hint}</div> : null}
      <ul className="mt-2 space-y-1.5">
        {requirements.map((req) => (
          <li key={req.id} className="flex items-start gap-2 text-[12.5px] leading-snug">
            <span className="mono pt-0.5 text-[10px] text-[var(--muted)]">{req.id}</span>
            <span className="flex-1 text-slate-200">{req.title}</span>
            <StatusPill status={req.status} proposed={req.proposed} />
          </li>
        ))}
        {!requirements.length ? <li className="text-[12px] text-[var(--muted)]">None.</li> : null}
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
  lines.push(`BRIEFREADY — UPDATED BRIEF`)
  lines.push(`Project: ${brief.title}`)
  lines.push(`Fingerprint: ${brief.fingerprint}`)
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
      setTimeout(() => setCopied(false), 2200)
    } catch (error) {
      setCopied(false)
    }
  }

  return (
    <div className="panel p-5 sm:p-6 fade-in">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="eyebrow">Step 5 · Updated brief</div>
          <h2 className="h-section mt-1">Ready for the client conversation</h2>
          <div className="mt-1 text-[11.5px] text-[var(--muted)]">
            Effort, illustrative: <span className="mono text-orange-300">{brief.effort.low}–{brief.effort.high} h</span> ·
            fingerprint <span className="mono">{brief.fingerprint}</span>
          </div>
        </div>
        <button type="button" className="btn btn-sm" onClick={copy}>
          {copied ? 'Copied' : 'Copy brief'}
        </button>
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-3">
        <div className="panel-flat p-4">
          <Group title="Confirmed" hint="Stated in the brief, safe to build" requirements={pick(brief.groups.confirmed)} />
        </div>
        <div className="panel-flat p-4">
          <Group
            title="Unclear & missing"
            hint="Needs a client answer before it can be built"
            requirements={[...pick(brief.groups.unclear), ...pick(brief.groups.missing)]}
          />
        </div>
        <div className="panel-flat p-4">
          <Group
            title="Proposed"
            hint="Suggested by BriefReady, still unconfirmed"
            requirements={pick(brief.groups.proposed)}
          />
        </div>
      </div>

      <div className="mt-4 panel-flat p-4">
        <div className="text-[10.5px] uppercase tracking-[0.13em] text-[var(--muted)]">Clarification questions</div>
        <ul className="mt-2 grid gap-1.5 text-[12.5px] text-slate-200 sm:grid-cols-2">
          {brief.questions.map((question) => (
            <li key={`${question.requirement}-${question.question}`} className="flex items-start gap-2">
              <span className="mono pt-0.5 text-[10px] text-orange-300">{question.requirement}</span>
              <span>{question.question}</span>
            </li>
          ))}
        </ul>
      </div>

      <div className="mt-3 text-[11.5px] text-[var(--muted)]">
        AI proposals stay proposed until the user or the client confirms them. Effort figures are illustrative, not a
        quote.
      </div>
    </div>
  )
}
