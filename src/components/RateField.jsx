import { useEffect, useId, useState } from 'react'

// The hourly rate is the owner's number, and it feeds every cost on screen.
// Only digits get in: a minus sign, a letter or a second number pasted after
// the first cannot reach the estimate, and a rejected entry says why instead of
// silently showing a figure that is not the rate.
const MAX_RATE = 1000000

export default function RateField({ rate, onRate, className = 's-rate', hintClass = 's-rate-note' }) {
  const id = useId()
  const [draft, setDraft] = useState(String(rate))
  const [message, setMessage] = useState('')

  useEffect(() => {
    setDraft(String(rate))
  }, [rate])

  const accept = (raw) => {
    const typed = String(raw)
    const digits = typed.replace(/[^0-9]/g, '')
    const stripped = typed !== digits
    if (!digits) {
      setDraft('')
      setMessage('Enter a whole number of rupees, at least 1.')
      return
    }
    let value = Number(digits)
    if (!Number.isFinite(value) || value < 1) {
      setDraft('')
      setMessage('The rate has to be 1 or more.')
      return
    }
    if (value > MAX_RATE) {
      value = MAX_RATE
      setMessage(`The most this field takes is ₹${MAX_RATE.toLocaleString('en-IN')} an hour.`)
      setDraft(String(value))
      if (onRate) onRate(value)
      return
    }
    setMessage(stripped ? 'Only whole rupees: anything that is not a digit was ignored.' : '')
    setDraft(String(value))
    if (onRate && value !== rate) onRate(value)
  }

  return (
    <>
      <label className={className}>
        <span>at ₹</span>
        <input
          type="text"
          inputMode="numeric"
          autoComplete="off"
          value={draft}
          onChange={(event) => accept(event.target.value)}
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
