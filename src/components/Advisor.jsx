import { useEffect, useRef, useState } from 'react'
import Failure from './Failure.jsx'

/*
  Is this requirement actually needed, what happens without it, and what else
  would do the same job (block 52-58).

  Everything on this panel is computed: necessity and criticality from the
  project's own links and the brief's own words, the cost of removing it by
  re-running the engine on the project without it, and each alternative's cost
  from that alternative's own work items. A category with no curated options
  says so instead of inventing one.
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

function Axis({ name, axis }) {
  return (
    <div className="adv-axis">
      <div className="adv-axis-top">
        <span className="adv-axis-name">{name}</span>
        <span className="adv-axis-label" data-level={axis.label}>
          {axis.label}
        </span>
      </div>
      <div className="adv-axis-reason">{axis.reason}</div>
    </div>
  )
}

function Delta({ value }) {
  const low = value.effort.low
  const high = value.effort.high
  const sign = low > 0 ? '+' : ''
  const tone = low > 0 ? 'cost' : low < 0 ? 'save' : 'same'
  return (
    <div className="adv-delta" data-tone={tone}>
      <span className="adv-delta-hours">
        {low === 0 && high === 0 ? 'same effort' : `${sign}${low} to ${sign}${high} h`}
      </span>
      <span className="adv-delta-meta">
        {value.dependencies} link{value.dependencies === 1 ? '' : 's'}
      </span>
    </div>
  )
}

export default function Advisor({ analysis, requirement, project, onOpenChange }) {
  const [open, setOpen] = useState(false)
  const [data, setData] = useState(null)
  const [error, setError] = useState(null)
  const [loading, setLoading] = useState(false)
  const box = useRef(null)

  // The tour needs to know when this panel is actually open, not when its
  // button was pressed: an empty panel is not a screen worth pointing at.
  useEffect(() => {
    if (onOpenChange) onOpenChange(open)
  }, [open, onOpenChange])

  useEffect(() => {
    setData(null)
    setError(null)
    setOpen(false)
  }, [requirement ? requirement.id : ''])

  // The panel opens inside the inspector rail, which scrolls on its own. Without
  // this the answer renders below the fold and the press looks like it did nothing.
  // It scrolls the rail, not the page, and lands the toggle just under the rail's
  // top edge: a plain scrollIntoView left the confidence bar sliced in half above it.
  useEffect(() => {
    if (!open || !data) return
    const node = box.current
    if (!node || typeof node.getBoundingClientRect !== 'function') return
    let scroller = node.parentElement
    while (scroller && scroller !== document.body) {
      const style = getComputedStyle(scroller)
      if (/(auto|scroll)/.test(style.overflowY) && scroller.scrollHeight > scroller.clientHeight + 4) break
      scroller = scroller.parentElement
    }
    if (!scroller || scroller === document.body) {
      if (typeof node.scrollIntoView === 'function') node.scrollIntoView({ block: 'start' })
      return
    }
    // If the button that opened this panel is already on screen, leave the rail
    // where it is: the requirement, its confidence line and the panel then read in
    // order, and nothing arrives as a bare rule with its label scrolled away.
    const toggle = node.querySelector('.adv-toggle')
    if (toggle) {
      const sr = scroller.getBoundingClientRect()
      const tr = toggle.getBoundingClientRect()
      if (tr.top >= sr.top && tr.bottom <= sr.bottom) return
    }
    // Three pixels past the panel's own top edge, so its hairline border does not
    // arrive as a bare rule with nothing above it.
    const delta =
      node.getBoundingClientRect().top -
      (scroller.getBoundingClientRect().top + scroller.clientTop + (parseFloat(getComputedStyle(scroller).paddingTop) || 0)) -
      3
    if (Math.abs(delta) < 2) return
    if (typeof scroller.scrollTo === 'function') scroller.scrollTo({ top: scroller.scrollTop + delta, behavior: 'smooth' })
  }, [open, data])

  // One call, one deadline. A request that never settles used to leave the
  // loading line on screen for good, which reads as a control that does nothing:
  // the answer arrives or the panel says it did not, within a few seconds.
  const inFlight = useRef(false)
  const [slow, setSlow] = useState(false)

  const request = async (deadlineMs) => {
    const control = typeof AbortController === 'function' ? new AbortController() : null
    const timer = control ? setTimeout(() => control.abort(), deadlineMs) : null
    try {
      const response = await fetch('/api/advisor', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ analysis, project: project || null, requirement_id: requirement.id }),
        signal: control ? control.signal : undefined,
      })
      const payload = await response.json().catch(() => ({}))
      if (!response.ok) throw new Error(payload.error || 'The advisor could not answer.')
      return payload
    } finally {
      if (timer) clearTimeout(timer)
    }
  }

  const load = async () => {
    if (inFlight.current) return
    inFlight.current = true
    setLoading(true)
    setError(null)
    setSlow(false)
    // A wait the user can read: the line changes if the answer is taking longer
    // than a moment, so a slow call never looks like a dead control.
    const slowTimer = setTimeout(() => setSlow(true), 2500)
    try {
      let payload = null
      try {
        payload = await request(5000)
      } catch (first) {
        // One retry: a dropped connection or a cold function is worth a second
        // try before the panel tells the user anything went wrong.
        await new Promise((resolve) => setTimeout(resolve, 600))
        payload = await request(4000)
      }
      setData(payload)
    } catch (problem) {
      const timedOut = problem && problem.name === 'AbortError'
      const network = problem && /failed to fetch|load failed|network/i.test(problem.message || '')
      setError(
        timedOut
          ? 'The options did not arrive in time. Nothing else on this page is affected; try again.'
          : network
            ? 'The options could not be fetched. Check the connection, then try again.'
            : (problem && problem.message) || 'The options could not be fetched. Try again.',
      )
    } finally {
      clearTimeout(slowTimer)
      inFlight.current = false
      setLoading(false)
      setSlow(false)
    }
  }

  const toggle = () => {
    const next = !open
    setOpen(next)
    if (next && !data && !loading) load()
  }

  return (
    <div className="s-sec adv" ref={box} data-tour="advisor-panel">
      <button type="button" className="s-btn s-btn-ghost adv-toggle" data-tour="advisor" onClick={toggle} aria-expanded={open}>
        {open
          ? (data && data.alternatives && data.alternatives.length ? 'Hide the alternatives' : 'Hide')
          : 'Could this be done another way?'}
      </button>

      {open && loading ? (
        <div className="s-empty" style={{ marginTop: 8 }}>
          {slow ? 'Still fetching the options…' : 'Working through the options…'}
        </div>
      ) : null}
      {open && !loading && !error && !data ? (
        <div className="s-empty" style={{ marginTop: 8 }}>
          The advisor has not answered for {requirement.title} yet. Press again; if it stays quiet, the advice service is
          not responding for this requirement.
        </div>
      ) : null}
      {open && error ? (
        <div style={{ marginTop: 8 }}>
          <Failure compact title="The options could not be fetched" sentence={error} onRetry={load} retryLabel="Try again" />
        </div>
      ) : null}

      {open && data ? (
        <>
          <div className="adv-block">
            <div className="s-sec-label">Other ways to get the same outcome</div>
            {data.alternatives.length && !data.curated ? (
              <div className="adv-note">
                No curated options for {requirement.category} in this build, so these come from this
                line's own work items: the hours move with what each option keeps.
              </div>
            ) : null}
            {data.block_note ? <div className="adv-note">{data.block_note}</div> : null}
            {data.shared_note ? <div className="adv-note">{data.shared_note}</div> : null}
            {data.alternatives.length ? (
              data.alternatives.map((option) => (
                <div className="adv-option" key={option.name}>
                  <div className="adv-option-head">
                    <span className="adv-option-name">{option.name}</span>
                    <Delta value={option.delta} />
                  </div>
                  <div className="adv-option-how">{option.how}</div>
                  <ul className="adv-pros">
                    {option.advantages.map((line) => (
                      <li key={line}>{line}</li>
                    ))}
                  </ul>
                  <ul className="adv-cons">
                    {option.disadvantages.map((line) => (
                      <li key={line}>{line}</li>
                    ))}
                  </ul>
                  {option.privacy.length ? (
                    <div className="adv-privacy">Privacy: {option.privacy.join(' ')}</div>
                  ) : null}
                  {option.tradeoffs.length ? (
                    <div className="adv-note">Trade-off: {option.tradeoffs.join(' ')}</div>
                  ) : null}
                  {option.delta.risks.length ? (
                    <div className="adv-note">Adds risk: {option.delta.risks.join(', ')}.</div>
                  ) : null}
                </div>
              ))
            ) : (
              <div className="s-empty" style={{ marginTop: 7 }}>
                No curated alternatives for {requirement.category} yet. Curated in this build:{' '}
                {data.categories.join(', ')}.
              </div>
            )}
          </div>
          <div className="adv-block">
            <div className="s-sec-label">Is it needed?</div>
            <div className="adv-level" style={{ color: LEVEL_COLOR[data.necessity.level] }}>
              {data.necessity.level}
              <span className="adv-level-copy">{LEVEL_COPY[data.necessity.level]}</span>
            </div>
            <ul className="adv-reasons">
              {data.necessity.reasons.map((reason) => (
                <li key={reason}>{reason}</li>
              ))}
            </ul>
          </div>

          <div className="adv-block">
            <div className="s-sec-label">How critical</div>
            <Axis name="Business" axis={data.criticality.business} />
            <Axis name="Technical" axis={data.criticality.technical} />
          </div>

          <div className="adv-block">
            <div className="s-sec-label">If you remove it</div>
            <div className="adv-remove">
              <span className="adv-remove-hours">
                saves {data.consequences.remove.effort_saved.low}–{data.consequences.remove.effort_saved.high} h
              </span>
              <span className="adv-remove-meta">{data.consequences.remove.links_lost} links lost</span>
            </div>
            {data.consequences.remove.breaks.length ? (
              <div className="adv-breaks">
                Breaks {data.consequences.remove.breaks.map((item) => item.title).join(', ')}.
              </div>
            ) : (
              <div className="adv-breaks">Nothing else in the plan breaks.</div>
            )}
            {data.consequences.remove.risks_introduced.length ? (
              <ul className="adv-reasons">
                {data.consequences.remove.risks_introduced.map((risk) => (
                  <li key={risk.title}>
                    {risk.title}: {risk.reason}
                  </li>
                ))}
              </ul>
            ) : null}
            <div className="adv-note">{data.consequences.modify.note}</div>
          </div>

        </>
      ) : null}
    </div>
  )
}
