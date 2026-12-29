import { useEffect, useRef, useState } from 'react'

/*
  The pointer that walks the tour.

  It is not a tooltip with an arrow drawn on it: it is a dot with a cursor
  beside it that moves to the element the step is about, and it travels between
  elements instead of jumping, so the eye can follow where the tour is looking.
  It never takes a click: the control underneath stays the thing the person
  presses, which is what makes an action-gated step honest.
*/
export default function Pointer({ rect, label = 'Click here', tone = 'go' }) {
  const previous = useRef(null)
  const [position, setPosition] = useState(null)

  useEffect(() => {
    if (!rect) {
      setPosition(null)
      return
    }
    // The dot sits on the element's own box, at its top-left corner, so it reads
    // as part of the control the step names instead of a speck in the margin.
    // The box itself is lit by the ring, so the corner is where the eye should
    // land, and the corner is the one place that covers no words on the control.
    const vw = typeof window === 'undefined' ? 0 : window.innerWidth
    const vh = typeof window === 'undefined' ? 0 : window.innerHeight
    const x = Math.min(Math.max(18, vw - 18), Math.max(18, rect.left + 4))
    const y = Math.min(Math.max(18, vh - 18), Math.max(18, rect.top + 4))
    const from = previous.current || { x, y: y - 26 }
    previous.current = { x, y }
    // Two frames: the first paints it where it was, the second lets the CSS
    // transition carry it to the new element.
    setPosition(from)
    const id = requestAnimationFrame(() => setPosition({ x, y }))
    return () => cancelAnimationFrame(id)
  }, [rect])

  if (!rect || !position) return null

  // A label above a control near the top of the screen would be cut off by the
  // edge, so it flips under the dot there instead of leaving the window.
  const labelBelow = position.y < 54

  return (
    <div
      className="guide-pointer"
      data-tone={tone}
      data-label={labelBelow ? 'below' : 'above'}
      style={{ transform: `translate3d(${Math.round(position.x)}px, ${Math.round(position.y)}px, 0)` }}
      aria-hidden="true"
    >
      <span className="guide-pointer-dot" />
      <span className="guide-pointer-cursor">
        <svg width="22" height="22" viewBox="0 0 22 22" fill="none">
          <path
            d="M4 3.4 17 11.1l-5.5 1.2-2.3 5.2L4 3.4Z"
            fill="#192b45"
            stroke="#ffffff"
            strokeWidth="1.6"
            strokeLinejoin="round"
          />
        </svg>
      </span>
      <span className="guide-pointer-label">{label}</span>
    </div>
  )
}
