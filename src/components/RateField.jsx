import { useEffect, useId, useState } from 'react'

// The hourly rate feeds every cost on screen, so a value that is not a positive
// whole number never reaches it. The field keeps its own text while it is being
// typed in, so a rejected entry cannot leave "1200100" or a minus sign sitting
// in the box, and the reason sits next to the field in plain words.
export default function RateField({ rate, onRate, className = 's-rate', hintClass = 's-rate-note' }) {
  const id = useId()
  const [draft, setDraft] = useState(String(rate))
  const [message, setMessage] = useState('')

  useEffect(() => {
    setDraft(String(rate))
  }, [rate])

  const handle = (raw) => {
    if (raw === '') {
      setDraft('')
      setMessage('Enter a rate of 1 or more an hour.')
      return
    }
    const value = Number(raw)
    if (!Number.isFinite(value) || value < 1) {
      // type=number reports "" for a value like "-100" or "12-3"; keep the box
      // empty and say what is wrong instead of showing the broken text.
      setDraft('')
      setMessage('The rate has to be 1 or more. A minus sign is not a rate.')
      return
    }
    setDraft(raw)
    setMessage('')
    if (onRate && value !== rate) onRate(value)
  }

  return (
    <>
      <label className={className}>
        <span>at ₹</span>
        <input
          type="number"
          min="1"
          step="50"
          inputMode="numeric"
          value={draft}
          onChange={(event) => handle(event.target.value)}
          onBlur={() => {
            if (!draft.trim()) {
              setDraft(String(rate))
              setMessage('')
            }
          }}
          aria-label="Hourly rate used for the cost estimate"
          aria-invalid={message ? 'true' : undefined}
          aria-describedby={message ? `${id}-note` : undefined}
        />
        <span>per hour</span>
      </label>
      {message ? (
        <div className={hintClass} id={`${id}-note`} role="alert">
          {message}
        </div>
      ) : null}
    </>
  )
}
