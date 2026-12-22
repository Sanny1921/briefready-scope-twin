import { useEffect, useState } from 'react'

const STEPS = [
  ['Paste the brief', 'Paste the client brief, or tap Use example brief to fill the box. Nothing is read until you tap Analyse brief.'],
  ['Read the requirements', 'Every requirement is marked Confirmed, Unclear or Missing, with the words in the brief it came from and any assumption behind it.'],
  ['See what needs what', 'Arrows point from a prerequisite to the requirement that needs it. Tap a card to highlight its links; the status chips show one status at a time.'],
  ['Add one requirement', 'Type one new requirement in the bar below the graph, or use Try one. Simulate impact runs the simulation; the baseline is not touched.'],
  ['Read the impact', 'Affected requirements, new links, new requirements, effort before and after, new risks and open decisions.'],
  ['Apply or discard', 'Apply merges the change into the working project and gives it a new fingerprint. Discard leaves the project exactly as it was.'],
]

export default function Guide() {
  const [open, setOpen] = useState(false)

  useEffect(() => {
    const onKey = (event) => {
      if (event.key === 'Escape') {
        setOpen(false)
        return
      }
      if (event.key !== '/') return
      const target = event.target
      const tag = target && target.tagName ? target.tagName.toLowerCase() : ''
      if (tag === 'input' || tag === 'textarea' || (target && target.isContentEditable)) return
      event.preventDefault()
      setOpen((value) => !value)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  return (
    <>
      <button
        type="button"
        className="s-help"
        onClick={() => setOpen((value) => !value)}
        aria-label="What you can do on this screen"
        aria-expanded={open}
      >
        ?
      </button>
      {open ? (
        <div className="s-guide" role="dialog" aria-label="What you can do on this screen">
          <div className="s-guide-head">
            <span>What you can do here</span>
            <button type="button" className="s-guide-close" onClick={() => setOpen(false)} aria-label="Close the guide">
              ×
            </button>
          </div>
          <ol className="s-guide-list">
            {STEPS.map(([title, body]) => (
              <li key={title}>
                <div className="s-guide-step">
                  <b>{title}</b>
                  <span>{body}</span>
                </div>
              </li>
            ))}
          </ol>
          <div className="s-guide-foot">
            Nothing runs on its own: every read and every simulation starts from a tap. Press <kbd>/</kbd> to open this,
            <kbd>Esc</kbd> to close.
          </div>
        </div>
      ) : null}
    </>
  )
}
