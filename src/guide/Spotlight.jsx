import { useEffect, useState } from 'react'

function useViewport() {
  const [size, setSize] = useState(() => ({
    width: typeof window === 'undefined' ? 0 : window.innerWidth,
    height: typeof window === 'undefined' ? 0 : window.innerHeight,
  }))
  useEffect(() => {
    const onResize = () => setSize({ width: window.innerWidth, height: window.innerHeight })
    window.addEventListener('resize', onResize)
    window.addEventListener('orientationchange', onResize)
    return () => {
      window.removeEventListener('resize', onResize)
      window.removeEventListener('orientationchange', onResize)
    }
  }, [])
  return size
}

/*
  The dim that leaves one hole (sometimes two) over the real interface. It is a
  mask rather than a stack of shadows, so two holes never double-darken the
  space between them, and the cut-out keeps its rounded corners at any size.

  The dim never takes a click. The point of a spotlight over a working app is
  that the control under it still works, and the steps that wait for the user
  to type or press something depend on exactly that.
*/
export default function Spotlight({ rects = [], padding = 11, radius = 12, clipBottom = null }) {
  const viewport = useViewport()
  const holes = rects
    .map((rect) => {
      // The breathing room is taken per side, so a control flush with the edge
      // of the window gets a ring that still hugs it evenly instead of one
      // pulled sideways by the clamp.
      const padLeft = Math.min(padding, Math.max(0, rect.left))
      const padTop = Math.min(padding, Math.max(0, rect.top))
      const padRight = Math.min(padding, Math.max(0, viewport.width - rect.right))
      const padBottom = Math.min(padding, Math.max(0, viewport.height - rect.bottom))
      const left = Math.max(0, rect.left - padLeft)
      const top = Math.max(0, rect.top - padTop)
      const width = Math.max(0, Math.min(viewport.width - left, rect.width + padLeft + padRight))
      // The card is never allowed to sit on the lit region: the highlight stops
      // where the card begins, so what is lit is what can actually be read.
      // The card only shortens a hole when the card really is below it. A card
      // that sits above the control used to clip the hole to nothing, which is
      // how a step ended up with no ring at all.
      const bottomLimit =
        clipBottom && clipBottom > top + 8 ? Math.min(viewport.height, clipBottom) : viewport.height
      const height = Math.max(0, Math.min(bottomLimit - top, rect.height + padTop + padBottom))
      return { left, top, width, height }
    })
    // A target that is entirely off screen gets no hole: a zero-height cut-out
    // is not a spotlight, it is a flicker.
    .filter((hole) => hole.width > 0 && hole.height > 0)

  return (
    <div className="guide-spot" aria-hidden="true">
      <svg className="guide-spot-svg" width={viewport.width} height={viewport.height}>
        <defs>
          <mask id="guide-spot-mask" maskUnits="userSpaceOnUse" x="0" y="0" width={viewport.width} height={viewport.height}>
            <rect x="0" y="0" width={viewport.width} height={viewport.height} fill="#fff" />
            {holes.map((hole, index) => (
              <rect
                key={index}
                x={hole.left}
                y={hole.top}
                width={hole.width}
                height={hole.height}
                rx={radius}
                ry={radius}
                fill="#000"
                className="guide-spot-hole"
              />
            ))}
          </mask>
        </defs>
        <rect
          x="0"
          y="0"
          width={viewport.width}
          height={viewport.height}
          fill="rgba(10, 20, 36, 0.56)"
          mask="url(#guide-spot-mask)"
        />
      </svg>
      {holes.map((hole, index) => (
        <span
          key={index}
          className="guide-spot-ring"
          style={{ top: hole.top, left: hole.left, width: hole.width, height: hole.height, borderRadius: radius }}
        />
      ))}
    </div>
  )
}
