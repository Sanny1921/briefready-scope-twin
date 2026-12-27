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
export default function Spotlight({ rects = [], padding = 8, radius = 12, cue = false }) {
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
      const height = Math.max(0, Math.min(viewport.height - top, rect.height + padTop + padBottom))
      // A hole over a panel the size of the screen would leave the card nowhere
      // to sit. The spotlight shows the top of it and leaves the rest of the
      // screen for the card, so the card never has to squeeze or overlap.
      const maxW = Math.round(viewport.width * 0.94)
      const maxH = Math.round(viewport.height * 0.45)
      return {
        left,
        top,
        width: Math.min(width, maxW),
        height: Math.min(height, maxH),
      }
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
      {/*
        One breathing halo on the control the step is asking about, so the eye
        goes there before it reads the card. It never takes a click either.
      */}
      {holes.length ? (
        <>
          {[0, 0.85].map((delay) => (
            <span
              key={delay}
              className="guide-spot-pulse"
              style={{
                top: holes[0].top,
                left: holes[0].left,
                width: holes[0].width,
                height: holes[0].height,
                borderRadius: radius,
                animationDelay: `${delay}s`,
              }}
            />
          ))}
          {cue ? (
            <span
              className="guide-spot-cue"
              style={{ top: Math.max(6, holes[0].top - 30), left: holes[0].left + holes[0].width / 2 - 7 }}
            />
          ) : null}
        </>
      ) : null}
    </div>
  )
}
