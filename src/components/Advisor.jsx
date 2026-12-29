import { useEffect, useRef, useState } from 'react'
import Failure from './Failure.jsx'
import PanelBoundary from './PanelBoundary.jsx'
import { friendly, useAsyncAction } from '../lib/request.js'
import { api } from '../api'

/*
  Is this requirement actually needed, what happens without it, and what else
  would do the same job.

  Two answers, from two places, and the screen keeps them apart.

  "Other ways to get the same outcome" is a model reading this project: the
  brief, this line's own evidence, the work items the plan gives it, what it
  depends on and what depends on it. It arrives from /api/alternatives, which
  refuses to answer rather than inventing options, so an error here is a real
  error and the Try again button really runs it again.

  Everything below it - is it needed, how critical, what removing it saves - is
  arithmetic on the project the app already holds, from /api/advisor.

  Nothing on this panel changes the project. "Apply this approach" is the only
  control that does, it says what it will change before it is pressed, and the
  approach that was there before is kept on the requirement.
*/

const LEVEL_COPY = {
  essential: 'The plan does not work without it',
  useful: 'Worth keeping, but the plan survives without it',
  optional: 'Nothing depends on it yet',
  undecided: 'The brief leaves this open',
}

const LEVEL_COLOR = {
  essential: 'var(--confirmed)',
  useful: 'var(--unclear)',
  optional: 'var(--missing)',
  undecided: 'var(--proposed)',
}

// What the API needs to answer, and nothing more: the whole analysis object
// carries the graph, the risks and the questions, which the advisor never reads.
function contextOf(analysis) {
  return {
    project: analysis.project,
    effort: analysis.effort,
    metrics: analysis.metrics,
    fingerprint: analysis.fingerprint,
    engine: analysis.engine,
  }
}

function hours(value) {
  if (!value) return '—'
  return value.low === value.high ? `${value.low} h` : `${value.low}–${value.high} h`
}

function signed(value) {
  if (!value) return '0'
  return value > 0 ? `+${value}` : `${value}`
}

function changeLabel(delta) {
  if (!delta || (delta.low === 0 && delta.high === 0)) return 'same'
  const low = signed(delta.low)
  const high = signed(delta.high)
  return low === high ? `${low} h` : `${low} to ${high} h`
}

function Axis({ name, axis }) {
  return (
    <div className="ways-axis">
      <div className="ways-axis-top">
        <span className="ways-axis-name">{name}</span>
        <span className="ways-axis-label" data-level={axis.label}>
          {axis.label}
        </span>
      </div>
      <div className="ways-axis-reason">{axis.reason}</div>
    </div>
  )
}

function Impact({ impact }) {
  const source = impact || {}
  const rows = [
    ['Dependencies', source.dependencies],
    ['Scope', source.scope],
    ['Cost', source.cost],
    ['Timeline', source.timeline],
  ]
  return (
    <dl className="ways-impact">
      {rows.map(([label, text]) => (
        <div className="ways-impact-row" key={label}>
          <dt>{label}</dt>
          <dd>{text}</dd>
        </div>
      ))}
    </dl>
  )
}

// The rail scrolls on its own. Finding it is the fiddly part: it is whichever
// ancestor actually scrolls, and on a phone it can be the body instead.
function railScroller(node) {
  let scroller = node.parentElement
  while (scroller && scroller !== document.body) {
    const style = getComputedStyle(scroller)
    if (/(auto|scroll)/.test(style.overflowY) && scroller.scrollHeight > scroller.clientHeight + 4) return scroller
    scroller = scroller.parentElement
  }
  return null
}

export default function Advisor({ analysis, requirement, onApplyAlternative, onUndoAlternative }) {
  const [open, setOpen] = useState(false)
  const [expanded, setExpanded] = useState('')
  const [applying, setApplying] = useState('')
  const [applyError, setApplyError] = useState(null)
  const [change, setChange] = useState(null)
  const [undoing, setUndoing] = useState(false)
  const box = useRef(null)

  // The model's half. One attempt, because a retry inside the call would
  // double a wait the person is already watching; Try again is theirs to press.
  const options = useAsyncAction({ deadlineMs: 40000, attempts: 1, slowAfterMs: 5000 })
  // The arithmetic half: fast, and safe to repeat.
  const facts = useAsyncAction({ deadlineMs: 6000, attempts: 2, gapMs: 600, slowAfterMs: 2500 })

  const optionError = options.error ? friendly(options.error) : null
  const factsError = facts.error ? friendly(facts.error) : null

  const requirementId = requirement ? requirement.id : ''

  useEffect(() => {
    options.reset()
    facts.reset()
    setOpen(false)
    setExpanded('')
    setChange(null)
    setApplyError(null)
  }, [requirementId])

  // The panel opens inside the inspector rail, which scrolls on its own. Without
  // this the answer renders below the fold and the press looks like it did nothing.
  // It scrolls the rail, not the page, and lands the toggle just under the rail's
  // top edge: a plain scrollIntoView left the confidence bar sliced in half above it.
  useEffect(() => {
    if (!open || !(options.data || facts.data)) return
    const node = box.current
    if (!node || typeof node.getBoundingClientRect !== 'function') return
    const scroller = railScroller(node)
    if (!scroller) {
      if (typeof node.scrollIntoView === 'function') node.scrollIntoView({ block: 'start' })
      return
    }
    const toggle = node.querySelector('.ways-toggle')
    if (toggle) {
      const sr = scroller.getBoundingClientRect()
      const tr = toggle.getBoundingClientRect()
      if (tr.top >= sr.top && tr.bottom <= sr.bottom) return
    }
    const delta =
      node.getBoundingClientRect().top -
      (scroller.getBoundingClientRect().top + scroller.clientTop + (parseFloat(getComputedStyle(scroller).paddingTop) || 0)) -
      3
    if (Math.abs(delta) < 2) return
    if (typeof scroller.scrollTo === 'function') scroller.scrollTo({ top: scroller.scrollTop + delta, behavior: 'smooth' })
  }, [open, options.data, facts.data])

  // Both calls go through api.js, which holds the answer to its own shape: a
  // reply that arrives but carries no approaches is a failure this panel can
  // word, not an object it renders from and crashes on.
  const loadOptions = async () => {
    if (!analysis || !requirement) return
    await options.run(() => api.alternatives(contextOf(analysis), requirement.id))
  }

  const loadFacts = async () => {
    if (!analysis || !requirement) return
    await facts.run(() => api.advisor(contextOf(analysis), requirement.id))
  }

  // Opening an option that sits below the fold looks like a press that did
  // nothing. The card is brought to the top of the rail instead, so its "How it
  // would work" is the next thing under the header the person just pressed.
  useEffect(() => {
    if (!expanded) return
    const node = box.current
    if (!node || typeof node.getBoundingClientRect !== 'function') return
    const card = node.querySelector('.ways-alt[data-open="true"]')
    if (!card) return
    const scroller = railScroller(node)
    if (!scroller) {
      if (typeof card.scrollIntoView === 'function') card.scrollIntoView({ block: 'start', behavior: 'smooth' })
      return
    }
    const delta =
      card.getBoundingClientRect().top -
      (scroller.getBoundingClientRect().top + scroller.clientTop + (parseFloat(getComputedStyle(scroller).paddingTop) || 0)) -
      6
    if (Math.abs(delta) < 4) return
    if (typeof scroller.scrollTo === 'function') scroller.scrollTo({ top: scroller.scrollTop + delta, behavior: 'smooth' })
  }, [expanded])

  const toggle = () => {
    const next = !open
    setOpen(next)
    if (!next) return
    if (!options.data && !options.loading) loadOptions()
    if (!facts.data && !facts.loading) loadFacts()
  }

  const apply = async (alternative) => {
    if (!onApplyAlternative || applying) return
    setApplying(alternative.id)
    setApplyError(null)
    try {
      const result = await onApplyAlternative(requirement.id, alternative)
      if (result && result.change) setChange(result.change)
    } catch (error) {
      setApplyError(friendly(error))
    } finally {
      setApplying('')
    }
  }

  const undo = async () => {
    if (!onUndoAlternative || undoing) return
    setUndoing(true)
    setApplyError(null)
    try {
      const result = await onUndoAlternative(requirement.id)
      if (result && result.change) setChange(result.change)
    } catch (error) {
      setApplyError(friendly(error))
    } finally {
      setUndoing(false)
    }
  }

  const data = options.data
  // Only a reply that really carries an approach and its alternatives is
  // rendered as one. Anything else falls through to the panel below, which says
  // so and offers Try again, because an open panel showing nothing is not an
  // answer in any state.
  const usable = Boolean(data && data.current && Array.isArray(data.alternatives) && data.alternatives.length)
  const applied = requirement && requirement.approach ? requirement.approach : null
  // After an apply, the approach in the plan is the one now on the requirement.
  // The proposal was written against the earlier one, so it cannot answer this.
  const current = applied
    ? { name: applied.name, implementation: applied.implementation, effort: requirement.effort }
    : usable
      ? data.current
      : null
  const history = (requirement && requirement.approach_history) || []
  const alternatives = usable ? data.alternatives : []

  return (
    <div className="s-sec ways" ref={box} data-tour="advisor-panel">
      <button type="button" className="s-btn s-btn-ghost ways-toggle" data-tour="advisor" onClick={toggle} aria-expanded={open}>
        {open ? (alternatives.length ? 'Hide the alternatives' : 'Hide') : 'Could this be done another way?'}
      </button>

      {/* Everything the panel answers with lives behind this boundary: a reply
          in a shape no screen expected is the panel's own red sentence, never a
          blank box and never a dead page. */}
      <PanelBoundary
        key={`${requirementId}:${open ? 'open' : 'shut'}`}
        fallback={(reset) => (
          <div style={{ marginTop: 8 }}>
            <Failure
              compact
              title="The alternative approaches could not be built"
              sentence="The answer arrived in a shape this screen cannot read. Try again."
              onRetry={() => {
                options.reset()
                facts.reset()
                reset()
                loadOptions()
              }}
              retryLabel="Try again"
            />
          </div>
        )}
      >
      {open ? (
        <div className="ways-block">
          <div className="s-sec-label">Other ways to get the same outcome</div>

          {options.loading ? (
            <div className="ways-loading" role="status" data-tour="advisor-loading">
              <span className="ways-spin" aria-hidden="true" />
              <span>
                Analyzing alternative approaches…
                {options.slow ? ' Still comparing them against the plan.' : ''}
              </span>
            </div>
          ) : null}

          {!options.loading && optionError ? (
            <div style={{ marginTop: 8 }}>
              <Failure
                compact
                title="The alternative approaches could not be built"
                sentence={optionError}
                onRetry={loadOptions}
                retryLabel="Try again"
              />
            </div>
          ) : null}

          {!options.loading && !optionError && usable ? (
            <>
              <div className="ways-current" data-applied={applied ? 'true' : 'false'}>
                <div className="ways-current-top">
                  <span className="ways-current-label">{applied ? 'Approach in the plan now' : 'Current approach'}</span>
                  <span className="ways-current-hours">{hours(current.effort)}</span>
                </div>
                <div className="ways-current-name">{current.name}</div>
                <div className="ways-current-how">{current.implementation}</div>
                {applied ? (
                  <div className="ways-note">
                    Applied {String(applied.applied_at || '').slice(0, 10) || 'earlier'}
                    {history.length && history[history.length - 1].name
                      ? `, replacing "${history[history.length - 1].name}". The original is kept on this requirement.`
                      : '.'}
                  </div>
                ) : null}
                {facts.data && facts.data.shared_note ? <div className="ways-note">{facts.data.shared_note}</div> : null}
              </div>

              <div className="ways-note">
                {alternatives.length} approaches generated from this brief, this requirement and the{' '}
                {data.project && data.project.requirements ? data.project.requirements : 'other'}{' '}
                requirements around it. Compare them, then apply one if it is better.
              </div>

              <div className="ways-cmp-wrap">
                <table className="ways-cmp" aria-label="Comparison of the approaches">
                  <thead>
                    <tr>
                      <th scope="col">Approach</th>
                      <th scope="col">Effort</th>
                      <th scope="col">vs now</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr className="ways-cmp-current">
                      <td data-label="Approach">Current approach</td>
                      <td data-label="Effort">{hours(current.effort)}</td>
                      <td data-label="vs now">—</td>
                    </tr>
                    {alternatives.map((alternative) => (
                      <tr
                        key={alternative.id}
                        data-tone={alternative.delta && alternative.delta.low > 0 ? 'cost' : alternative.delta && alternative.delta.low < 0 ? 'save' : 'same'}
                        data-active={expanded === alternative.id ? 'true' : 'false'}
                      >
                        <td data-label="Approach">
                          <button
                            type="button"
                            className="ways-cmp-name"
                            onClick={() => setExpanded(expanded === alternative.id ? '' : alternative.id)}
                            aria-expanded={expanded === alternative.id}
                          >
                            <span className="ways-cmp-id">{alternative.id}</span>
                            {alternative.name}
                          </button>
                        </td>
                        <td data-label="Effort">{hours(alternative.effort)}</td>
                        <td data-label="vs now">{changeLabel(alternative.delta)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {alternatives.map((alternative) => {
                const isOpen = expanded === alternative.id
                const isApplied = Boolean(applied && applied.name === alternative.name)
                return (
                  <div className="ways-alt" key={alternative.id} data-open={isOpen ? 'true' : 'false'} data-applied={isApplied ? 'true' : 'false'}>
                    <button
                      type="button"
                      className="ways-alt-head"
                      onClick={() => setExpanded(isOpen ? '' : alternative.id)}
                      aria-expanded={isOpen}
                    >
                      <span className="ways-alt-name">
                        <span className="ways-cmp-id">{alternative.id}</span>
                        {alternative.name}
                        {isApplied ? <span className="ways-badge">Applied</span> : null}
                      </span>
                      <svg width="10" height="10" viewBox="0 0 10 10" fill="none" aria-hidden="true" className="ways-chev">
                        <path d="M2.5 3.7 5 6.2l2.5-2.5" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
                      </svg>
                    </button>

                    {isOpen ? (
                      <div className="ways-alt-body">
                        <div className="ways-alt-sec">
                          <div className="s-sec-label">How it would work</div>
                          <p className="ways-alt-how">{alternative.implementation}</p>
                        </div>

                        <div className="ways-alt-cols">
                          <div>
                            <div className="s-sec-label">Advantages</div>
                            <ul className="ways-pros">
                              {(alternative.advantages || []).map((line) => (
                                <li key={line}>{line}</li>
                              ))}
                            </ul>
                          </div>
                          <div>
                            <div className="s-sec-label">Trade-offs</div>
                            <ul className="ways-cons">
                              {(alternative.tradeoffs || []).map((line) => (
                                <li key={line}>{line}</li>
                              ))}
                            </ul>
                          </div>
                        </div>

                        <div className="ways-alt-sec">
                          <div className="s-sec-label">Privacy</div>
                          <ul className="ways-privacy">
                            {(alternative.privacy && alternative.privacy.length
                              ? alternative.privacy
                              : ['This approach has not said what it does with personal data.']).map((line) => (
                              <li key={line}>{line}</li>
                            ))}
                          </ul>
                        </div>

                        <div className="ways-alt-sec">
                          <div className="s-sec-label">What it changes</div>
                          <Impact impact={alternative.impact} />
                        </div>

                        <div className="ways-alt-foot">
                          <button
                            type="button"
                            className="s-btn s-btn-primary s-btn-sm"
                            onClick={() => apply(alternative)}
                            disabled={Boolean(applying) || isApplied}
                          >
                            {isApplied ? 'Applied' : applying === alternative.id ? 'Applying…' : 'Apply this approach'}
                          </button>
                          <span className="ways-foot-note">
                            {isApplied
                              ? 'This is the approach in the plan.'
                              : 'Nothing changes until you press this.'}
                          </span>
                        </div>
                      </div>
                    ) : null}
                  </div>
                )
              })}

              {applyError ? (
                <div style={{ marginTop: 8 }}>
                  <Failure compact title="The approach was not applied" sentence={applyError} onRetry={() => setApplyError(null)} retryLabel="Dismiss" />
                </div>
              ) : null}

              {change ? (
                <div className="ways-change" role="status" data-tour="advisor-change">
                  <div className="ways-change-top">
                    <span className="s-sec-label">What changed</span>
                    <span className="ways-badge">{change.action === 'undone' ? 'Undone' : 'Applied'}</span>
                  </div>
                  <ul className="ways-change-lines">
                    {change.lines.map((line) => (
                      <li key={line}>{line}</li>
                    ))}
                  </ul>
                  <div className="ways-change-deps">
                    {change.dependencies.added.length || change.dependencies.removed.length
                      ? [
                          ...change.dependencies.added.map((edge) => `+ ${edge.from} now depends on ${edge.to}`),
                          ...change.dependencies.removed.map((edge) => `− ${edge.from} no longer depends on ${edge.to}`),
                        ].join(' · ')
                      : 'No link changed.'}
                  </div>
                  {change.action === 'applied' || history.length ? (
                    <button type="button" className="s-btn s-btn-ghost s-btn-sm ways-undo" onClick={undo} disabled={undoing}>
                      {undoing ? 'Putting it back…' : 'Undo this change'}
                    </button>
                  ) : null}
                </div>
              ) : null}
            </>
          ) : null}

          {!options.loading && !optionError && !usable ? (
            <div style={{ marginTop: 8 }}>
              <Failure
                compact
                title="No approaches came back"
                sentence="The answer arrived without any usable approaches for this requirement. Try again; if it stays empty, the analysis service is not answering for this line."
                onRetry={loadOptions}
                retryLabel="Try again"
              />
            </div>
          ) : null}
        </div>
      ) : null}

      {open && facts.loading ? (
        <div className="s-empty" style={{ marginTop: 8 }}>
          {facts.slow ? 'Still checking the plan…' : 'Checking the plan for this requirement…'}
        </div>
      ) : null}
      {open && !facts.loading && factsError ? (
        <div style={{ marginTop: 8 }}>
          <Failure compact title="The plan check could not finish" sentence={factsError} onRetry={loadFacts} retryLabel="Try again" />
        </div>
      ) : null}

      {open && facts.data ? (
        <>
          <div className="ways-block">
            <div className="s-sec-label">Is it needed?</div>
            <div className="ways-level" style={{ color: LEVEL_COLOR[facts.data.necessity.level] }}>
              {facts.data.necessity.level}
              <span className="ways-level-copy">{LEVEL_COPY[facts.data.necessity.level]}</span>
            </div>
            <ul className="ways-reasons">
              {facts.data.necessity.reasons.map((reason) => (
                <li key={reason}>{reason}</li>
              ))}
            </ul>
          </div>

          <div className="ways-block">
            <div className="s-sec-label">How critical</div>
            <Axis name="Business" axis={facts.data.criticality.business} />
            <Axis name="Technical" axis={facts.data.criticality.technical} />
          </div>

          <div className="ways-block">
            <div className="s-sec-label">If you remove it</div>
            <div className="ways-remove">
              <span className="ways-remove-hours">
                saves {facts.data.consequences.remove.effort_saved.low}–{facts.data.consequences.remove.effort_saved.high} h
              </span>
              <span className="ways-remove-meta">{facts.data.consequences.remove.links_lost} links lost</span>
            </div>
            {facts.data.consequences.remove.breaks.length ? (
              <div className="ways-breaks">
                Breaks {facts.data.consequences.remove.breaks.map((item) => item.title).join(', ')}.
              </div>
            ) : (
              <div className="ways-breaks">Nothing else in the plan breaks.</div>
            )}
            {facts.data.consequences.remove.risks_introduced.length ? (
              <ul className="ways-reasons">
                {facts.data.consequences.remove.risks_introduced.map((risk) => (
                  <li key={risk.title}>
                    {risk.title}: {risk.reason}
                  </li>
                ))}
              </ul>
            ) : (
              <div className="ways-breaks">It adds no new risk of its own.</div>
            )}
            <div className="ways-note">{facts.data.consequences.modify.note}</div>
          </div>
        </>
      ) : null}
      </PanelBoundary>
    </div>
  )
}
