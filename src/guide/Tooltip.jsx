import { useEffect, useLayoutEffect, useRef, useState } from 'react'

const GAP = 12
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

// The rect the tour measured a moment ago can be a scroll behind, and a card
// placed against a stale rect lands on the control it was meant to keep clear
// of. This measures the control again at the moment of placing.
function liveRect(selector, fallback) {
  if (!selector) return fallback
  let node = null
  try {
    node = document.querySelector(selector)
  } catch (error) {
    node = null
  }
  if (!node) return fallback
  const box = node.getBoundingClientRect()
  if (box.width < 2 || box.height < 2) return fallback
  return { top: box.top, bottom: box.bottom, left: box.left, right: box.right, width: box.width, height: box.height }
}

// The card may never sit on the control it names, on any step. When none of the
// sides has room, the card docks at the end of the window furthest from that
// control instead of being dropped on top of it.
function hitsAny(candidate, size, rects, pad = 8) {
  return rects.some((rect) => rect && intersects(candidate, size, rect, pad))
}

function keepClear(candidate, size, anchor, viewport, avoid = []) {
  if (!hitsAny(candidate, size, avoid.length ? avoid : [anchor])) return candidate
  const upper = anchor.top + anchor.height / 2 < viewport.height / 2
  const side = upper ? 'bottom' : 'top'
  const top = side === 'top' ? EDGE : Math.max(EDGE, viewport.height - size.height - EDGE)
  const left = Math.max(
    EDGE,
    Math.min(viewport.width - size.width - EDGE, anchor.left + anchor.width / 2 - size.width / 2)
  )
  return { side, top, left, docked: true }
}

// A card taller than the room left for it cannot dodge a control by moving
// alone, so the page moves instead: the control is scrolled out from under the
// card, which is the only way a small screen can show both.
function settle(pos, size, guard, selector) {
  if (!guard) return pos
  const box = { top: pos.top, bottom: pos.top + size.height, left: pos.left, right: pos.left + size.width }
  if (!intersects(box, size, guard, 8)) return pos
  const delta = pos.top < guard.top ? -(box.bottom + 12 - guard.top) : guard.bottom + 12 - box.top
  if (!delta) return pos
  // The app scrolls inside its own panes, not the window, so the pane the
  // control lives in is the thing to move.
  let node = null
  try {
    node = selector ? document.querySelector(selector) : null
  } catch (error) {
    node = null
  }
  let scroller = null
  let el = node ? node.parentElement : null
  while (el && el !== document.body) {
    const style = window.getComputedStyle(el)
    if (/(auto|scroll)/.test(style.overflowY) && el.scrollHeight > el.clientHeight + 4) {
      scroller = el
      break
    }
    el = el.parentElement
  }
  if (scroller) scroller.scrollTop += delta
  else window.scrollBy({ top: delta, behavior: 'auto' })
  return pos
}

function place(rect, size, viewport, preferred, avoid = []) {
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
  // On a phone there is no room beside anything, so above and below come first.
  const order = (vw <= 820 ? ['top', 'bottom', preferred, 'right', 'left'] : [preferred, 'right', 'left', 'bottom', 'top'])
    .filter((side) => side && side !== 'center')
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
  const clear = positions.find((candidate) => !hitsAny(candidate, size, avoid.length ? avoid : [rect]))
  if (clear) return clear
  return positions[0] || clamp({ top, left })
}

export default function Tooltip({
  step,
  rects,
  clearRect,
  clearSelector,
  index,
  total,
  waiting,
  isLast,
  onNext,
  onPrev,
  onSkip,
  onExit,
  onCardRect,
}) {
  const cardRef = useRef(null)
  // Anything the person opens from inside a step (Try one's suggestions, a menu,
  // a dropdown) must never end up behind the card. When one is open the card
  // steps out of the way and comes back when it closes.
  const [yielded, setYielded] = useState(false)
  const [pos, setPos] = useState({ side: 'bottom', top: 0, left: 0 })
  const [ready, setReady] = useState(false)

  // The first target is the one the card talks about; extra holes are context.
  const anchor = rects[0] || null
  // What the card must not cover: the control the step names when the tour
  // knows one, otherwise the lit region itself.
  const guard = clearRect || anchor
  const placement = step.placement || 'right'

  const lastScroll = useRef(0)
  // The card's height changes after the first paint (a longer sentence wraps, a
  // font arrives), and a placement measured before that can end up on top of the
  // target. Every size change re-places it.
  const [sizeTick, setSizeTick] = useState(0)
  useEffect(() => {
    const card = cardRef.current
    if (!card || typeof ResizeObserver === 'undefined') return undefined
    const observer = new ResizeObserver(() => setSizeTick((value) => value + 1))
    observer.observe(card)
    return () => observer.disconnect()
  }, [])

  // The control a step names can arrive after the card was placed (a panel that
  // opens in response to an earlier step, a card that renders a moment later).
  // Watch the control itself and re-place the card when it moves, so the card
  // cannot be left sitting on something that appeared under it.
  useEffect(() => {
    if (!clearSelector) return undefined
    let last = ''
    const id = setInterval(() => {
      const box = liveRect(clearSelector, null)
      if (!box) return
      const key = [box.top, box.bottom, box.left, box.right].map((n) => Math.round(n)).join(',')
      const card = cardRef.current ? cardRef.current.getBoundingClientRect() : null
      const sittingOnIt =
        card && !(card.bottom <= box.top + 4 || card.top >= box.bottom - 4 || card.right <= box.left + 4 || card.left >= box.right - 4)
      if ((last && key !== last) || sittingOnIt) setSizeTick((value) => value + 1)
      last = key
    }, 400)
    return () => clearInterval(id)
  }, [clearSelector])

  useEffect(() => {
    const POPOVERS = '[role="menu"], [role="listbox"], .s-tryone-pop, .s-menu'
    const check = () => {
      const open = [...document.querySelectorAll(POPOVERS)].some((node) => {
        // offsetParent is null for anything fixed-positioned, which is how most
        // popovers are drawn, so it cannot be used to test visibility here.
        const style = window.getComputedStyle(node)
        if (style.display === 'none' || style.visibility === 'hidden' || Number(style.opacity) === 0) return false
        const box = node.getBoundingClientRect()
        return box.width > 8 && box.height > 8
      })
      setYielded((value) => (value === open ? value : open))
    }
    const id = setInterval(check, 250)
    return () => clearInterval(id)
  }, [])

  // A step can scroll the page after the card was placed (bringing its control
  // into view), and a card measured before that scroll can end up on top of the
  // control. Any scroll re-places it.
  useEffect(() => {
    let frame = 0
    const onScroll = () => {
      if (frame) return
      frame = requestAnimationFrame(() => {
        frame = 0
        setSizeTick((value) => value + 1)
      })
    }
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => {
      if (frame) cancelAnimationFrame(frame)
      window.removeEventListener('scroll', onScroll)
    }
  }, [])

  useLayoutEffect(() => {
    const card = cardRef.current
    if (!card) return
    const guard = liveRect(clearSelector, clearRect || anchor)
    // Everything the step names has to stay readable: the card keeps clear of
    // every region the step lights, not just the first one.
    const avoid = [...rects, clearRect].filter(Boolean)
    const size = measureCard(card)
    const viewport = { width: window.innerWidth, height: window.innerHeight }

    // On a phone the card is placed against the target like anywhere else: the
    // page is nudged first so the target is on screen, then the card sits in the
    // nearest space beside it. It is never parked at an edge away from what it
    // is describing, and never on top of it.
    if (viewport.width <= 820 && anchor) {
      const band = { top: 64, bottom: viewport.height - 16 }
      const outOfView = anchor.top < band.top || anchor.bottom > band.bottom
      if (outOfView && Date.now() - lastScroll.current > 340) {
        lastScroll.current = Date.now()
        const before = window.scrollY
        window.scrollBy({ top: anchor.top - band.top - 12, behavior: 'auto' })
        // At the end of the page there is nothing left to scroll, so stop asking.
        if (Math.abs(window.scrollY - before) < 2) lastScroll.current = Number.MAX_SAFE_INTEGER
      }
      // A region taller than the room left beside it cannot be pointed at from
      // the side: the card goes to the bottom edge as a sheet and the region is
      // lit only down to the card's top, so its content stays readable.
      const tall = anchor.height > viewport.height - size.height - 96
      if (tall) {
        setPos(
          keepClear(
            { side: 'center', top: viewport.height - size.height - 12, left: Math.max(EDGE, (viewport.width - size.width) / 2) },
            size,
            guard,
            viewport,
            avoid
          )
        )
        setReady(true)
        return
      }
      setPos(settle(keepClear(place(guard, size, viewport, placement, avoid), size, guard, viewport, avoid), size, guard, clearSelector))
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
    // Narrow screens only: a region taller than the room left beside it gets the
    // card at the bottom edge, and the lit region stops at the card's top. The
    // wide layout is untouched.
    const narrow = viewport.width <= 820
    const tallRegion = narrow && anchor.height > viewport.height - size.height - 96
    if (tallRegion) {
      setPos({ side: 'center', top: viewport.height - size.height - 12, left: Math.max(EDGE, (viewport.width - size.width) / 2) })
      setReady(true)
      return
    }
    setPos(settle(keepClear(place(guard, size, viewport, placement, avoid), size, guard, viewport, avoid), size, guard, clearSelector))
    setReady(true)
  }, [anchor, clearRect, clearSelector, placement, waiting, index, rects, sizeTick])

  // Tell the tour where the card sits, so the lit region stops at its edge.
  useEffect(() => {
    if (!onCardRect) return
    const card = cardRef.current
    if (!card) return
    const rect = card.getBoundingClientRect()
    onCardRect({ top: Math.round(rect.top), bottom: Math.round(rect.bottom), left: Math.round(rect.left) })
  }, [pos, onCardRect, sizeTick])

  // A new step is a new subject: focus moves to the card so the arrow keys and
  // Enter work, unless the user is being asked to type into the app itself.
  useEffect(() => {
    if (!cardRef.current || waiting) return
    const timer = setTimeout(() => cardRef.current && cardRef.current.focus({ preventScroll: true }), 30)
    return () => clearTimeout(timer)
  }, [index, waiting])

  const arrow = !pos.docked && (pos.side === 'right' || pos.side === 'left' || pos.side === 'top' || pos.side === 'bottom')

  return (
    <div
      ref={cardRef}
      className="guide-card"
      data-side={pos.side}
      data-ready={ready ? 'true' : 'false'}
      data-yield={yielded ? 'true' : 'false'}
      style={yielded ? { top: 6, left: 12 } : { top: pos.top, left: pos.left }}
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
