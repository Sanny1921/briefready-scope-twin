import { useEffect, useMemo, useRef, useState } from 'react'
import { friendly, requestJson, useAsyncAction } from '../lib/request.js'
import Failure from './Failure.jsx'

/*
  Five reviewers read the same plan (block 59-64).

  Each one answers from its own interest - the client paying for it, the
  developer who has to build it, the person using it, and whoever guards the
  data. Nothing here is a mood: every finding names the requirement it is
  about, how much it matters, what that reviewer wants, and, where two
  reviewers disagree, the other one answers.

  The panel is read, not skimmed: the verdict and the counts come first, the
  five reviewers sit in a rail that also filters the findings, and every group
  of findings is its own collapsed-or-open section with a heading and a count,
  so nothing is a wall of text and no label sits against its own content.
*/

const PERSONA_COPY = {
  client: 'Pays for it and owns the outcome',
  developer: 'Has to build and keep it working',
  user: 'Uses the finished thing',
  security: 'Guards the data and the accounts',
  investor: 'Puts money in and asks what comes back',
}

const PERSONA_ICON = {
  client: 'card',
  developer: 'wrench',
  user: 'user',
  security: 'shield',
  investor: 'flag',
}

const SEVERITY_RANK = { high: 0, medium: 1, low: 2 }

const ICONS = {
  users: (
    <>
      <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
      <circle cx="9" cy="7" r="4" />
      <path d="M22 21v-2a4 4 0 0 0-3-3.87" />
      <path d="M16 3.13a4 4 0 0 1 0 7.75" />
    </>
  ),
  card: (
    <>
      <rect x="2" y="5" width="20" height="14" rx="2" />
      <path d="M2 10h20" />
    </>
  ),
  wrench: (
    <path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z" />
  ),
  user: (
    <>
      <path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2" />
      <circle cx="12" cy="7" r="4" />
    </>
  ),
  shield: (
    <path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z" />
  ),
  alert: (
    <>
      <circle cx="12" cy="12" r="10" />
      <path d="M12 8v4" />
      <path d="M12 16h.01" />
    </>
  ),
  triangle: (
    <>
      <path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z" />
      <path d="M12 9v4" />
      <path d="M12 17h.01" />
    </>
  ),
  compare: (
    <>
      <circle cx="18" cy="18" r="3" />
      <circle cx="6" cy="6" r="3" />
      <path d="M13 6h3a2 2 0 0 1 2 2v7" />
      <path d="M11 18H8a2 2 0 0 1-2-2V9" />
    </>
  ),
  flag: (
    <>
      <path d="M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z" />
      <path d="M4 22v-7" />
    </>
  ),
  help: (
    <>
      <circle cx="12" cy="12" r="10" />
      <path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3" />
      <path d="M12 17h.01" />
    </>
  ),
  checks: (
    <>
      <path d="m3 17 2 2 4-4" />
      <path d="m3 7 2 2 4-4" />
      <path d="M13 6h8" />
      <path d="M13 12h8" />
      <path d="M13 18h8" />
    </>
  ),
  message: (
    <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
  ),
  list: (
    <>
      <path d="M8 6h13" />
      <path d="M8 12h13" />
      <path d="M8 18h13" />
      <path d="M3 6h.01" />
      <path d="M3 12h.01" />
      <path d="M3 18h.01" />
    </>
  ),
  chevron: <path d="m6 9 6 6 6-6" />,
  check: <path d="M20 6 9 17l-5-5" />,
}

function Icon({ name, size = 16, width = 1.7 }) {
  const body = ICONS[name]
  if (!body) return null
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={width}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      {body}
    </svg>
  )
}

function Stat({ icon, value, label, tone }) {
  return (
    <div className="rv-stat" data-tone={tone || 'plain'}>
      <span className="rv-stat-icon">
        <Icon name={icon} size={13} />
      </span>
      <span className="rv-stat-text">
        <span className="rv-stat-value">{value}</span>
        <span className="rv-stat-label">{label}</span>
      </span>
    </div>
  )
}

function Group({ id, icon, title, count, hint, open, onToggle, children }) {
  return (
    <section className="rv-group" data-open={open ? 'true' : 'false'}>
      <button
        type="button"
        className="rv-group-head"
        aria-expanded={open ? 'true' : 'false'}
        aria-controls={'rv-body-' + id}
        onClick={() => onToggle(id)}
      >
        <span className="rv-group-icon">
          <Icon name={icon} size={15} />
        </span>
        <span className="rv-group-title">{title}</span>
        <span className="rv-group-count">{count}</span>
        <span className="rv-group-chev">
          <Icon name="chevron" size={16} />
        </span>
      </button>
      {open ? (
        <div className="rv-group-body" id={'rv-body-' + id}>
          {children}
        </div>
      ) : hint ? (
        <p className="rv-group-hint">{hint}</p>
      ) : null}
    </section>
  )
}

export default function Personas({ analysis }) {
  // The shared treatment: deadline per attempt, one retry (a read), a slow line,
  // and an error with a retry that runs again.
  const action = useAsyncAction({ deadlineMs: 20000, attempts: 2, gapMs: 800, slowAfterMs: 3000 })
  const data = action.data
  const loading = action.loading
  const slow = action.slow
  const error = action.error ? friendly(action.error, 'The reviewers could not read this plan. Try again.') : null
  const [who, setWho] = useState(null)
  const [resolved, setResolved] = useState({})
  const [open, setOpen] = useState({
    summary: true,
    findings: true,
    conflicts: false,
    missing: false,
    questions: false,
    settle: false,
  })
  const findingsRef = useRef(null)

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
    // Only what the lenses read: the requirements, the effort, the build order
    // and the risks. Sending the whole analysis - graph, questions, a twin, the
    // approach history - made the request large for no gain, and a large body is
    // the one thing that can make this call slow enough to be cut off.
    const slim = analysis
      ? {
          project: { title: analysis.project?.title, requirements: analysis.project?.requirements || [] },
          effort: analysis.effort || null,
          metrics: {
            order: analysis.metrics?.order || [],
            cycles: analysis.metrics?.cycles || [],
          },
          risks: analysis.risks || [],
          fingerprint: analysis.fingerprint || '',
        }
      : null
    const payload = await action.run(({ deadlineMs }) =>
      requestJson('/api/personas', { body: { analysis: slim }, deadlineMs }),
    )
    if (payload) setWho(payload.personas?.[0]?.id || null)
  }

  useEffect(() => {
    load()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const toggle = (id) => setOpen((current) => ({ ...current, [id]: !current[id] }))

  const findings = data?.findings || []

  const openCount = useMemo(
    () => findings.filter((finding) => !resolved[finding.id]).length,
    [data, resolved],
  )

  const highCount = useMemo(
    () => findings.filter((finding) => finding.severity === 'high').length,
    [data],
  )

  const answers = useMemo(() => {
    const map = {}
    for (const turn of data?.debate || []) map[turn.answers_finding_id] = turn
    return map
  }, [data])

  if (loading) {
    return (
      <div className="s-empty">
        {slow ? 'Still reading the plan. The reviewers take a few seconds…' : 'The five reviewers are reading the plan…'}
      </div>
    )
  }
  if (error) return <Failure compact title="The review did not finish" sentence={error} onRetry={load} />
  if (!data) return null

  const persona = (data.personas || []).find((entry) => entry.id === who) || data.personas?.[0]
  const counts = data.consolidated?.counts || {}
  const conflicts = data.conflicts || []
  const missing = data.missing || []
  const questions = data.questions || []
  const settle = data.consolidated?.must_fix_before_build || []
  const summary = data.consolidated?.summary || []
  const resolvedCount = findings.length - openCount

  // High first, then the order the reviewers raised them: a reader scanning a
  // group should meet the findings that decide the quote before the small ones.
  const personaFindings = (persona?.findings || [])
    .map((finding, index) => ({ finding, index }))
    .sort((a, b) => {
      const rank = (SEVERITY_RANK[a.finding.severity] ?? 3) - (SEVERITY_RANK[b.finding.severity] ?? 3)
      return rank !== 0 ? rank : a.index - b.index
    })
    .map((entry) => entry.finding)

  const pickReviewer = (id) => {
    setWho(id)
    setOpen((current) => ({ ...current, findings: true }))
    window.setTimeout(() => {
      if (findingsRef.current) findingsRef.current.scrollIntoView({ behavior: 'smooth', block: 'start' })
    }, 30)
  }

  // One card per reviewer, with its own numbers: how many it raised, how they
  // split by severity, how many are still open, and the finding it leads with.
  // The card is the filter, so there is no separate rail to keep in sync.
  const cards = (data.personas || []).map((entry) => {
    const own = entry.findings || []
    const tally = { high: 0, medium: 0, low: 0 }
    for (const finding of own) {
      if (tally[finding.severity] !== undefined) tally[finding.severity] += 1
    }
    const openHere = own.filter((finding) => !resolved[finding.id]).length
    const top = own
      .slice()
      .sort((a, b) => (SEVERITY_RANK[a.severity] ?? 3) - (SEVERITY_RANK[b.severity] ?? 3))[0]
    return { entry, own, tally, openHere, top }
  })

  const resolvedShare = findings.length ? Math.round((resolvedCount / findings.length) * 100) : 0
  const ring = 2 * Math.PI * 26

  return (
    <div className="rv">
      <header className="rv-hero">
        <div className="rv-hero-main">
          <div className="rv-hero-top">
            <span className="rv-eyebrow">
              <Icon name="users" size={14} />
              AI review
            </span>
            <span className="rv-verdict" data-level={highCount > 0 ? 'hold' : 'go'}>
              <Icon name={highCount > 0 ? 'alert' : 'check'} size={14} />
              {data.consolidated?.verdict}
            </span>
          </div>
          <p className="rv-headline">{data.consolidated?.headline}</p>

          <div className="rv-stats">
            <Stat icon="list" value={findings.length} label="Findings" />
            <Stat icon="alert" value={highCount} label="High" tone="high" />
            <Stat icon="compare" value={conflicts.length} label="Conflicts" tone="conflict" />
            <Stat icon="flag" value={missing.length} label="Missing" tone="missing" />
            <Stat icon="help" value={questions.length} label="Questions" tone="question" />
          </div>
        </div>

        <div className="rv-score">
          <svg viewBox="0 0 60 60" className="rv-score-ring" aria-hidden="true">
            <circle cx="30" cy="30" r="26" className="rv-score-track" />
            <circle
              cx="30"
              cy="30"
              r="26"
              className="rv-score-fill"
              strokeDasharray={`${(resolvedShare / 100) * ring} ${ring}`}
              transform="rotate(-90 30 30)"
            />
          </svg>
          <span className="rv-score-value">{resolvedShare}%</span>
          <span className="rv-score-label">settled</span>
        </div>
      </header>

      <div className="rv-progress">
        <div className="rv-progress-track">
          <div
            className="rv-progress-fill"
            style={{ width: (findings.length ? (resolvedCount / findings.length) * 100 : 0) + '%' }}
          />
        </div>
        <p className="rv-progress-line">
          <strong>{openCount}</strong> of {findings.length} findings still open
          {resolvedCount > 0 ? ' · ' + resolvedCount + ' resolved' : ''}
        </p>
      </div>

      <section className="rv-reviewers" aria-label="The five reviewers">
        <div className="rv-sec-head">
          <div className="s-sec-label">The five reviewers</div>
          <p className="rv-sec-note">
            Each one reads the same plan from its own interest. Pick a reviewer to read the findings it raised.
          </p>
        </div>

        <div className="rv-cards">
          {cards.map(({ entry, own, tally, openHere, top }) => {
            const active = entry.id === persona?.id
            const total = own.length || 1
            return (
              <button
                type="button"
                key={entry.id}
                className="rv-card"
                data-active={active ? 'true' : 'false'}
                data-who={entry.id}
                aria-pressed={active ? 'true' : 'false'}
                onClick={() => pickReviewer(entry.id)}
              >
                <span className="rv-card-top">
                  <span className="rv-card-icon">
                    <Icon name={PERSONA_ICON[entry.id] || 'user'} size={17} />
                  </span>
                  <span className="rv-card-id">
                    <span className="rv-card-name">{entry.label}</span>
                    <span className="rv-card-role">{PERSONA_COPY[entry.id] || ''}</span>
                  </span>
                  <span className="rv-card-state" data-open={openHere > 0 ? 'true' : 'false'}>
                    {openHere > 0 ? openHere + ' open' : 'clear'}
                  </span>
                </span>

                <span className="rv-card-bar" aria-hidden="true">
                  {tally.high ? <i data-sev="high" style={{ flexGrow: tally.high / total }} /> : null}
                  {tally.medium ? <i data-sev="medium" style={{ flexGrow: tally.medium / total }} /> : null}
                  {tally.low ? <i data-sev="low" style={{ flexGrow: tally.low / total }} /> : null}
                  {own.length === 0 ? <i data-sev="none" style={{ flexGrow: 1 }} /> : null}
                </span>

                <span className="rv-card-legend">
                  <span data-sev="high">{tally.high} high</span>
                  <span data-sev="medium">{tally.medium} medium</span>
                  <span data-sev="low">{tally.low} low</span>
                </span>

                <span className="rv-card-lead">
                  {top ? (
                    <>
                      <span className="rv-card-lead-id">{top.requirement_id}</span>
                      {top.claim}
                    </>
                  ) : (
                    'Raised nothing on this plan.'
                  )}
                </span>

                <span className="rv-card-foot">
                  <span className="rv-card-total">
                    {own.length} {own.length === 1 ? 'finding' : 'findings'}
                  </span>
                  <span className="rv-card-go">
                    Read findings
                    <Icon name="chevron" size={14} />
                  </span>
                </span>
              </button>
            )
          })}
        </div>
      </section>

      <div className="rv-main">
        <Group
          id="summary"
          icon="message"
          title="What to take back to the client"
          count={summary.length}
          hint="One card per reviewer: what they want confirmed, what is still open, and their line on it."
          open={open.summary}
          onToggle={toggle}
        >
          <div className="rv-summary">
            {summary.map((block) => (
              <article className="rv-sum-card" key={block.persona}>
                <div className="rv-sum-head">
                  <span className="rv-sum-icon">
                    <Icon name={PERSONA_ICON[block.persona] || 'user'} size={15} />
                  </span>
                  <span className="rv-sum-titles">
                    <span className="rv-sum-name">{block.label}</span>
                    <span className="rv-sum-reason">{block.reason}</span>
                  </span>
                </div>
                <div className="rv-sum-lines">
                  {block.lines.map((line) => (
                    <div className="rv-sum-line" key={line.kind}>
                      <div className="rv-sum-kind">
                        {line.kind}
                        <span className="rv-sum-tally">{line.items.length}</span>
                      </div>
                      {line.items.length ? (
                        <ul className="rv-sum-items">
                          {line.items.map((item) => (
                            <li key={item}>{item}</li>
                          ))}
                        </ul>
                      ) : (
                        <span className="rv-sum-empty">Nothing here.</span>
                      )}
                    </div>
                  ))}
                </div>
                <p className="rv-sum-opinion">{block.opinion}</p>
              </article>
            ))}
          </div>
        </Group>

        <div ref={findingsRef}>
          <Group
            id="findings"
            icon="list"
            title="The findings in full"
            count={findings.length}
            hint="Every finding, grouped by the reviewer who raised it."
            open={open.findings}
            onToggle={toggle}
          >
            <div className="rv-findings">
              {persona ? (
                <div className="rv-findings-head">
                  <span className="rv-findings-who">
                    <Icon name={PERSONA_ICON[persona.id] || 'user'} size={15} />
                    {persona.label}
                  </span>
                  <span className="rv-findings-note">
                    {personaFindings.length} raised · {PERSONA_COPY[persona.id] || ''}
                  </span>
                </div>
              ) : null}

              {personaFindings.length === 0 ? (
                <div className="s-empty">This reviewer raised nothing on this plan.</div>
              ) : (
                personaFindings.map((finding) => {
                  const answer = answers[finding.id]
                  const isResolved = Boolean(resolved[finding.id])
                  return (
                    <article
                      className="rv-finding"
                      key={finding.id}
                      data-resolved={isResolved ? 'true' : 'false'}
                      data-sev={finding.severity}
                    >
                      <div className="rv-finding-top">
                        <span className="rv-sev" data-sev={finding.severity}>
                          {finding.severity}
                        </span>
                        <span className="rv-req">
                          <span className="rv-req-id">{finding.requirement_id}</span>
                          <span className="rv-req-title">{finding.requirement_title}</span>
                        </span>
                        <button
                          type="button"
                          className="rv-resolve"
                          data-on={isResolved ? 'true' : 'false'}
                          aria-pressed={isResolved ? 'true' : 'false'}
                          onClick={() => markResolved(finding.id, !isResolved)}
                        >
                          <Icon name="check" size={13} />
                          {isResolved ? 'Resolved · reopen' : 'Mark resolved'}
                        </button>
                      </div>
                      <p className="rv-claim">{finding.claim}</p>
                      <p className="rv-wants">
                        <span className="rv-wants-label">Wants</span>
                        <span className="rv-wants-text">{finding.wants}</span>
                      </p>
                      {answer ? (
                        <div className="rv-answer">
                          <span className="rv-answer-who">
                            <Icon name={PERSONA_ICON[answer.responder] || 'user'} size={13} />
                            {answer.responder_label} answers
                          </span>
                          <span className="rv-answer-text">{answer.response}</span>
                          {answer.outcome === 'unresolved' ? (
                            <span className="rv-answer-open">
                              Not settled here: the client decides.
                            </span>
                          ) : null}
                        </div>
                      ) : null}
                    </article>
                  )
                })
              )}
            </div>
          </Group>
        </div>

        <Group
          id="conflicts"
          icon="compare"
          title="Where they disagree"
          count={conflicts.length}
          hint={
            conflicts.length
              ? conflicts.length + ' requirements where two reviewers want different things.'
              : 'No two reviewers want different things here.'
          }
          open={open.conflicts}
          onToggle={toggle}
        >
          {conflicts.length === 0 ? (
            <div className="s-empty">No two reviewers want different things here.</div>
          ) : (
            <div className="rv-conflicts">
              {conflicts.map((conflict) => (
                <article className="rv-conflict" key={conflict.id}>
                  <h3 className="rv-conflict-subject">{conflict.subject}</h3>
                  <div className="rv-conflict-sides">
                    {conflict.sides.map((side) => (
                      <div className="rv-side" key={side.finding_id}>
                        <span className="rv-side-who">
                          <Icon name={PERSONA_ICON[side.persona] || 'user'} size={13} />
                          {side.persona_label}
                        </span>
                        <span className="rv-side-claim">{side.claim}</span>
                      </div>
                    ))}
                  </div>
                </article>
              ))}
            </div>
          )}
        </Group>

        <Group
          id="missing"
          icon="flag"
          title="The brief never mentions these"
          count={missing.length}
          hint={
            missing.length
              ? missing.length + ' requirements the tool proposed that the brief does not ask for.'
              : 'Nothing was added that the brief does not mention.'
          }
          open={open.missing}
          onToggle={toggle}
        >
          {missing.length === 0 ? (
            <div className="s-empty">Nothing was added that the brief does not mention.</div>
          ) : (
            <div className="rv-rows">
              {missing.map((entry) => (
                <div className="rv-row" key={entry.id}>
                  <span className="rv-req">
                    <span className="rv-req-id">{entry.requirement_id}</span>
                    <span className="rv-req-title">{entry.title}</span>
                  </span>
                  <p className="rv-row-text">
                    {entry.why}
                    <span className="rv-row-by">
                      <span className="rv-row-by-label">Raised by</span>
                      <span className="rv-row-by-who">{(entry.raised_by || []).join(', ')}</span>
                    </span>
                  </p>
                </div>
              ))}
            </div>
          )}
        </Group>

        <Group
          id="questions"
          icon="help"
          title="Questions to take to the client"
          count={questions.length}
          hint={
            questions.length
              ? questions.length + ' open questions, each with the reviewer who asked it.'
              : 'No open questions.'
          }
          open={open.questions}
          onToggle={toggle}
        >
          {questions.length === 0 ? (
            <div className="s-empty">No open questions.</div>
          ) : (
            <ol className="rv-questions">
              {questions.map((entry, index) => (
                <li className="rv-question" key={entry.question}>
                  <span className="rv-question-num">{index + 1}</span>
                  <span className="rv-question-text">{entry.question}</span>
                  <span className="rv-question-by">{(entry.raised_by || []).join(', ')}</span>
                </li>
              ))}
            </ol>
          )}
        </Group>

        <Group
          id="settle"
          icon="checks"
          title="Settle before building"
          count={settle.length}
          hint={
            settle.length
              ? settle.length + ' things that have to be decided before the build starts.'
              : 'Nothing has to be settled first.'
          }
          open={open.settle}
          onToggle={toggle}
        >
          {settle.length === 0 ? (
            <div className="s-empty">Nothing has to be settled first.</div>
          ) : (
            <div className="rv-rows">
              {settle.map((entry) => (
                <div className="rv-row" key={entry.requirement_id + entry.persona}>
                  <span className="rv-req">
                    <span className="rv-req-id">{entry.requirement_id}</span>
                    <span className="rv-req-title">{entry.title}</span>
                  </span>
                  <p className="rv-row-text">
                    <span className="rv-row-by">{entry.persona_label || entry.persona}</span>
                    {entry.wants}
                  </p>
                </div>
              ))}
            </div>
          )}
        </Group>

        {data.maintenance ? (
          <section className="rv-maint" aria-label="What it costs to keep">
            <div className="s-sec-label">What it costs to keep</div>
            <p className="rv-maint-head">{data.maintenance.headline}</p>
            <div className="rv-maint-totals">
              <span>
                <b>{data.maintenance.totals.build_hours}</b> h to build
              </span>
              <span>
                <b>
                  {data.maintenance.totals.upkeep_low}-{data.maintenance.totals.upkeep_high}
                </b>{' '}
                h a year to keep
              </span>
              <span>
                <b>{data.maintenance.totals.vendor_lines}</b> lines behind a third party
              </span>
              <span>
                <b>{data.maintenance.totals.high_debt_lines}</b> likely to become debt
              </span>
            </div>
            <div className="rv-rows">
              {data.maintenance.heaviest.map((line) => (
                <div className="rv-row" key={line.requirement_id}>
                  <span className="rv-req">
                    <span className="rv-req-id">{line.requirement_id}</span>
                    <span className="rv-req-title">{line.title}</span>
                  </span>
                  <p className="rv-row-text">
                    <span className="rv-row-by">
                      {line.upkeep.low}-{line.upkeep.high} h a year, debt {line.debt.level}
                    </span>
                    {line.debt.reason}
                  </p>
                </div>
              ))}
            </div>
            {data.maintenance.vendor_dependencies.length ? (
              <p className="rv-maint-note">
                <b>Vendor dependency:</b>{' '}
                {data.maintenance.vendor_dependencies.map((item) => item.title).join(', ')}.{' '}
                {data.maintenance.vendor_dependencies[0].exit}
              </p>
            ) : null}
            <p className="rv-maint-note">
              <b>Scaling:</b> {data.maintenance.scaling.note}
            </p>
            <ul className="rv-maint-list">
              {data.maintenance.sustainable.map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
            <p className="rv-maint-rule">
              {data.maintenance.rule} This cannot know: {data.maintenance.cannot_know[0]}
            </p>
          </section>
        ) : null}
      </div>
    </div>
  )
}
