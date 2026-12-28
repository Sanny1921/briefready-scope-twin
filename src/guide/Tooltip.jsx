import { useEffect, useLayoutEffect, useRef, useState } from 'react'

const GAP = 16
const EDGE = 12

function measureCard(node) {
  if (!node) return { width: 340, height: 220 }
  return { width: node.offsetWidth, height: node.offsetHeight }
}

// A card that sits on the thing it points at is worse than no card: the person
// cannot see what they are being asked to press. Every candidate position is
// checked against the target before it is accepted.
function intersects(pos, size, rect, pad = 10) {
  return !(
    pos.top + size.height <= rect.top - pad ||
    pos.top >= rect.bottom + pad ||
    pos.left + size.width <= rect.left - pad ||
    pos.left >= rect.right + pad
  )
}

function place(rect, size, viewport, preferred) {
  const vw = viewport.width
  const vh = viewport.height
  const space = {
    right: vw - rect.right - GAP,
    left: rect.left - GAP,
    bottom: vh - rect.bottom - GAP,
    top: rect.top - GAP,
  }
  const fits = {
    right: space.right >= size.width,
    left: space.left >= size.width,
    bottom: space.bottom >= size.height,
    top: space.top >= size.height,
  }
  const order = [preferred, 'right', 'left', 'bottom', 'top'].filter((side) => side && side !== 'center')
  const fitting = order.filter((candidate) => fits[candidate])
  let side = fitting[0] || null

  // A target that fills the screen has no honest side to sit on: the card goes
  // to the bottom edge, where it covers the least of what it is describing.
  if (!side) {
    return {
      side: 'center',
      top: Math.max(EDGE, vh - size.height - 20),
      left: Math.max(EDGE, Math.min(vw - size.width - EDGE, (vw - size.width) / 2)),
    }
  }

  let top = 0
  let left = 0
  if (side === 'right') {
    left = rect.right + GAP
    top = rect.top + rect.height / 2 - size.height / 2
  } else if (side === 'left') {
    left = rect.left - GAP - size.width
    top = rect.top + rect.height / 2 - size.height / 2
  } else if (side === 'bottom') {
    top = rect.bottom + GAP
    left = rect.left + rect.width / 2 - size.width / 2
  } else {
    top = rect.top - GAP - size.height
    left = rect.left + rect.width / 2 - size.width / 2
  }

  const clamp = (candidate) => ({
    side,
    top: Math.max(EDGE, Math.min(vh - size.height - EDGE, candidate.top)),
    left: Math.max(EDGE, Math.min(vw - size.width - EDGE, candidate.left)),
  })

  // Walk the sides that fit, then the rest: the first one that does not sit on
  // the target wins. The last resort keeps the old behaviour.
  const positions = (fitting.length ? fitting : order).map((candidate) => {
    let t = 0
    let l = 0
    if (candidate === 'right') { l = rect.right + GAP; t = rect.top + rect.height / 2 - size.height / 2 }
    else if (candidate === 'left') { l = rect.left - GAP - size.width; t = rect.top + rect.height / 2 - size.height / 2 }
    else if (candidate === 'bottom') { t = rect.bottom + GAP; l = rect.left + rect.width / 2 - size.width / 2 }
    else { t = rect.top - GAP - size.height; l = rect.left + rect.width / 2 - size.width / 2 }
    side = candidate
    return clamp({ top: t, left: l })
  })
  const clear = positions.find((candidate) => !intersects(candidate, size, rect))
  if (clear) return clear
  return positions[0] || clamp({ top, left })
}

export default function Tooltip({
  step,
  rects,
  index,
  total,
  waiting,
  isLast,
  onNext,
  onPrev,
  onSkip,
  onExit,
}) {
  const cardRef = useRef(null)
  const [pos, setPos] = useState({ side: 'bottom', top: 0, left: 0 })
  const [ready, setReady] = useState(false)

  // The first target is the one the card talks about; extra holes are context.
  const anchor = rects[0] || null
  const placement = step.placement || 'right'

  const lastScroll = useRef(0)

  useLayoutEffect(() => {
    const card = cardRef.current
    if (!card) return
    const size = measureCard(card)
    const viewport = { width: window.innerWidth, height: window.innerHeight }

    // On a phone the card takes the full width, so it sits at the top or the
    // bottom edge and the page scrolls the target into the space that is left.
    // Nothing is ever pointed at from on top of itself.
    if (viewport.width <= 820 && rects.length) {
      const union = {
        top: Math.min(...rects.map((rect) => rect.top)),
        bottom: Math.max(...rects.map((rect) => rect.bottom)),
      }
      const dockTop = { side: 'center', top: 12, left: Math.max(EDGE, (viewport.width - size.width) / 2) }
      const dockBottom = { side: 'center', top: viewport.height - size.height - 12, left: Math.max(EDGE, (viewport.width - size.width) / 2) }
      const topFree = !rects.some((rect) => intersects(dockTop, size, rect))
      const bottomFree = !rects.some((rect) => intersects(dockBottom, size, rect))
      // A target pinned to the bottom of the screen cannot be scrolled clear, so
      // the card goes to the top instead of sitting on it.
      const fitsTop = topFree || (!bottomFree && union.bottom - union.top + size.height + 56 <= viewport.height)
      // Converge instead of guessing once: the page is measured every frame,
      // so a correction is applied whenever the target is still out of place,
      // at most three times a second.
      const target = fitsTop ? union.bottom - (viewport.height - 16) : union.top - 72
      if (Math.abs(target) > 12 && Date.now() - lastScroll.current > 340) {
        lastScroll.current = Date.now()
        const before = window.scrollY
        window.scrollBy({ top: target, behavior: 'auto' })
        // At the end of the page there is nothing left to scroll, so stop
        // asking: the dim still shows the part that fits.
        if (Math.abs(window.scrollY - before) < 2) lastScroll.current = Number.MAX_SAFE_INTEGER
      }
      setPos(fitsTop ? dockTop : dockBottom)
      setReady(true)
      return
    }

    if (!anchor) {
      setPos({
        side: 'center',
        top: Math.max(EDGE, viewport.height - size.height - 20),
        left: Math.max(EDGE, Math.min(viewport.width - size.width - EDGE, (viewport.width - size.width) / 2)),
      })
      setReady(true)
      return
    }
    setPos(place(anchor, size, viewport, placement))
    setReady(true)
  }, [anchor, placement, waiting, index, rects])

  // A new step is a new subject: focus moves to the card so the arrow keys and
  // Enter work, unless the user is being asked to type into the app itself.
  useEffect(() => {
    if (!cardRef.current || waiting) return
    const timer = setTimeout(() => cardRef.current && cardRef.current.focus({ preventScroll: true }), 30)
    return () => clearTimeout(timer)
  }, [index, waiting])

  const arrow = pos.side === 'right' || pos.side === 'left' || pos.side === 'top' || pos.side === 'bottom'

  return (
    <div
      ref={cardRef}
      className="guide-card"
      data-side={pos.side}
      data-ready={ready ? 'true' : 'false'}
      style={{ top: pos.top, left: pos.left }}
      role="dialog"
      aria-labelledby="guide-step-title"
      aria-describedby="guide-step-body"
      tabIndex={-1}
    >
      {arrow && anchor ? <span className={`guide-arrow guide-arrow-${pos.side}`} aria-hidden="true" /> : null}

      <div className="guide-card-top">
        <span className="guide-eyebrow">{waiting ? 'Waiting for you' : step.eyebrow}</span>
        <button type="button" className="guide-x" onClick={onExit} aria-label="Exit the tour">
          <svg width="12" height="12" viewBox="0 0 12 12" fill="none" aria-hidden="true">
            <path d="M2 2l8 8M10 2l-8 8" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
          </svg>
        </button>
      </div>

      <h2 id="guide-step-title" className="guide-title">
        {waiting ? step.waitTitle : step.title}
      </h2>

      <div id="guide-step-body" className="guide-body">
        {waiting ? (
          <>
            <p className="guide-wait-text">{step.waitBody}</p>
            <div className="guide-wait-row">
              <span className="guide-wait-dot" aria-hidden="true" />
              <span>The tour continues on its own once that is done.</span>
            </div>
          </>
        ) : (
          <ul className="guide-points">
            {step.points.map((point) => (
              <li key={point}>{point}</li>
            ))}
          </ul>
        )}
      </div>

      <div className="guide-foot">
        <div className="guide-progress" aria-hidden="true">
          {Array.from({ length: total }).map((_, dot) => (
            <span key={dot} className="guide-dot" data-state={dot === index ? 'on' : dot < index ? 'past' : 'next'} />
          ))}
        </div>
        <span className="guide-count">
          {index + 1} of {total}
        </span>
      </div>

      <div className="guide-actions">
        <button type="button" className="guide-btn guide-btn-ghost" onClick={onPrev} disabled={index === 0}>
          Back
        </button>
        <span className="s-spacer" />
        {waiting ? (
          <button type="button" className="guide-btn guide-btn-ghost" onClick={onSkip}>
            Skip this step
          </button>
        ) : (
          <button type="button" className="guide-btn guide-btn-primary" onClick={onNext}>
            {isLast ? 'Finish tour' : 'Next'}
            <svg width="12" height="12" viewBox="0 0 12 12" fill="none" aria-hidden="true">
              <path d="M2 6h7M6 3l3 3-3 3" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>
        )}
      </div>
    </div>
  )
}
