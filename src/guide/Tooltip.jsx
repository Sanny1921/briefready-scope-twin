import { useEffect, useLayoutEffect, useRef, useState } from 'react'

const GAP = 16
const EDGE = 12
const CLEAR = 10

function measureCard(node) {
  if (!node) return { width: 340, height: 220 }
  return { width: node.offsetWidth, height: node.offsetHeight }
}

// The same cap the spotlight puts on a hole: the card and the ring must agree
// on how much of a big panel is highlighted, or the card plans around a hole
// that is not the one on screen.
function cappedRects(rects, viewport) {
  const maxW = Math.round(viewport.width * 0.94)
  const maxH = Math.round(viewport.height * 0.45)
  return rects.map((rect) => ({
    ...rect,
    right: rect.left + Math.min(rect.width, maxW),
    bottom: rect.top + Math.min(rect.height, maxH),
  }))
}

function unionOf(rects) {
  if (!rects.length) return null
  return {
    top: Math.min(...rects.map((r) => r.top)),
    left: Math.min(...rects.map((r) => r.left)),
    right: Math.max(...rects.map((r) => r.right)),
    bottom: Math.max(...rects.map((r) => r.bottom)),
  }
}

// The card must never sit on the thing it is pointing at: the highlighted
// control stays readable and tappable while the card talks about it.
function covers(candidate, rects) {
  return rects.some((rect) => !(
    candidate.top + candidate.height + CLEAR <= rect.top
    || candidate.top >= rect.bottom + CLEAR
    || candidate.left + candidate.width + CLEAR <= rect.left
    || candidate.left >= rect.right + CLEAR
  ))
}

function clamp(value, lo, hi) {
  return Math.max(lo, Math.min(hi, value))
}

function candidates(anchor, size, viewport, preferred) {
  const list = []
  const centred = (rect, side) => {
    if (side === 'right') {
      return {
        side,
        left: rect.right + GAP,
        top: clamp(rect.top + rect.height / 2 - size.height / 2, EDGE, viewport.height - size.height - EDGE),
      }
    }
    if (side === 'left') {
      return {
        side,
        left: rect.left - GAP - size.width,
        top: clamp(rect.top + rect.height / 2 - size.height / 2, EDGE, viewport.height - size.height - EDGE),
      }
    }
    if (side === 'bottom') {
      return {
        side,
        top: rect.bottom + GAP,
        left: clamp(rect.left + rect.width / 2 - size.width / 2, EDGE, viewport.width - size.width - EDGE),
      }
    }
    return {
      side,
      top: rect.top - GAP - size.height,
      left: clamp(rect.left + rect.width / 2 - size.width / 2, EDGE, viewport.width - size.width - EDGE),
    }
  }
  const order = [preferred, 'right', 'left', 'bottom', 'top'].filter((side, i, all) => side && side !== 'center' && all.indexOf(side) === i)
  order.forEach((side) => list.push(centred(anchor, side)))
  // Docked to an edge, which is what a narrow screen needs.
  list.push({ side: 'top', top: EDGE, left: clamp((viewport.width - size.width) / 2, EDGE, viewport.width - size.width - EDGE) })
  list.push({
    side: 'bottom',
    top: viewport.height - size.height - EDGE,
    left: clamp((viewport.width - size.width) / 2, EDGE, viewport.width - size.width - EDGE),
  })
  return list
    .map((candidate) => ({
      ...candidate,
      top: clamp(candidate.top, EDGE, Math.max(EDGE, viewport.height - size.height - EDGE)),
      left: clamp(candidate.left, EDGE, Math.max(EDGE, viewport.width - size.width - EDGE)),
    }))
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
  const [pos, setPos] = useState({ side: 'bottom', top: 0, left: 0, maxHeight: 0 })
  const [ready, setReady] = useState(false)

  const placement = step.placement || 'right'
  const lastScroll = useRef(0)

  useLayoutEffect(() => {
    const card = cardRef.current
    if (!card) return
    const viewport = { width: window.innerWidth, height: window.innerHeight }
    const holes = cappedRects(rects, viewport)
    const union = unionOf(holes)
    const narrow = viewport.width <= 820
    // Measure the card with no cap on it, so the height used for placement is
    // the height the content actually wants.
    card.style.maxHeight = 'none'
    const natural = Math.max(card.offsetHeight, card.scrollHeight)

    // On a phone the card takes the width, so it docks to the band with more
    // room and the page scrolls the target into the other one. Its height is
    // capped to the band, so it cannot reach over the spotlight however long
    // the step's text is.
    if (narrow && union) {
      const above = union.top - EDGE
      const below = viewport.height - union.bottom - EDGE
      const dockTop = above >= below
      const band = Math.max(160, (dockTop ? above : below) - 12)
      const size = { width: card.offsetWidth, height: natural }
      const height = Math.min(size.height, band)
      const target = dockTop ? union.bottom - (viewport.height - 16) : union.top - 72
      if (Math.abs(target) > 12 && Date.now() - lastScroll.current > 340) {
        lastScroll.current = Date.now()
        const before = window.scrollY
        window.scrollBy({ top: target, behavior: 'auto' })
        if (Math.abs(window.scrollY - before) < 2) lastScroll.current = Number.MAX_SAFE_INTEGER
      }
      setPos({
        side: dockTop ? 'top' : 'bottom',
        top: dockTop ? EDGE : viewport.height - height - EDGE,
        left: Math.max(EDGE, (viewport.width - size.width) / 2),
        maxHeight: height,
      })
      setReady(true)
      return
    }

    const size = { width: card.offsetWidth, height: natural }
    if (!union) {
      setPos({
        side: 'center',
        top: Math.max(EDGE, viewport.height - size.height - 20),
        left: Math.max(EDGE, Math.min(viewport.width - size.width - EDGE, (viewport.width - size.width) / 2)),
        maxHeight: 0,
      })
      setReady(true)
      return
    }

    const options = candidates(holes[0], size, viewport, placement)
    const clean = options.find((candidate) => !covers(candidate, holes))
    if (clean) {
      // Even a clean spot gets a cap, so a tall card can never run off the
      // bottom of the screen.
      const room = viewport.height - EDGE - clean.top
      const cap = Math.min(natural, room)
      setPos({ ...clean, top: Math.max(EDGE, Math.min(clean.top, viewport.height - cap - EDGE)), maxHeight: cap < natural ? cap : 0 })
      setReady(true)
      return
    }
    // Nothing fits beside it: dock in the roomier band and let the card scroll
    // inside that band rather than sit on the control.
    const above = union.top - EDGE
    const below = viewport.height - union.bottom - EDGE
    const dockTop = above >= below
    const band = Math.max(160, (dockTop ? above : below) - 12)
    setPos({
      side: dockTop ? 'top' : 'bottom',
      top: dockTop ? EDGE : viewport.height - Math.min(size.height, band) - EDGE,
      left: Math.max(EDGE, Math.min(viewport.width - size.width - EDGE, (viewport.width - size.width) / 2)),
      maxHeight: Math.min(size.height, band),
    })
    setReady(true)
  }, [rects, placement, waiting, index])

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
      style={{ top: pos.top, left: pos.left, maxHeight: pos.maxHeight ? `${pos.maxHeight}px` : undefined }}
      role="dialog"
      aria-labelledby="guide-step-title"
      aria-describedby="guide-step-body"
      tabIndex={-1}
    >
      {arrow && rects.length ? <span className={`guide-arrow guide-arrow-${pos.side}`} aria-hidden="true" /> : null}

      <div className="guide-card-top">
        <span className="guide-eyebrow">
          {`Step ${index + 1} · ${waiting ? 'Waiting for you' : step.label || step.title}`}
        </span>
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
        <button type="button" className="guide-btn guide-btn-ghost guide-skip" onClick={onExit}>
          Skip tour
        </button>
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
