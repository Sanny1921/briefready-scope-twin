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
    // Beside the control, not on top of it: a dot centred on a button hides the
    // very word it is asking the person to read.
    const next = { x: Math.max(16, rect.left - 12), y: rect.top + rect.height / 2 }
    const from = previous.current || { x: next.x, y: next.y - 26 }
    previous.current = next
    // Two frames: the first paints it where it was, the second lets the CSS
    // transition carry it to the new element.
    setPosition(from)
    const id = requestAnimationFrame(() => setPosition(next))
    return () => cancelAnimationFrame(id)
  }, [rect])

  if (!rect || !position) return null

  return (
    <div
      className="guide-pointer"
      data-tone={tone}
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
