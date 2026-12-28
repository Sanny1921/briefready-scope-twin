// One way to make a request, and one way to run it from a screen.
//
// Every call in this app goes through here so that the same three promises hold
// everywhere: a call has a deadline, a long call says it is still working, and a
// failed call says so in plain words with a retry that actually runs again. A
// request that never settles used to leave a loading line on screen for good,
// which is indistinguishable from a control that does nothing.

import { useCallback, useEffect, useRef, useState } from 'react'

export class RequestError extends Error {
  constructor(message, { kind = 'server', status = 0, cause = null } = {}) {
    super(message)
    this.name = 'RequestError'
    this.kind = kind
    this.status = status
    this.cause = cause
  }

  get timedOut() {
    return this.kind === 'timeout'
  }

  get offline() {
    return this.kind === 'network'
  }
}

// The sentence a person reads. One place, so two screens never describe the same
// failure two different ways.
export function friendly(problem, fallback = 'That did not work. Try again.') {
  if (!problem) return fallback
  if (problem.kind === 'timeout') return 'The server did not answer in time. Try again.'
  if (problem.kind === 'network') return 'The connection dropped before the server answered. Check the connection, then try again.'
  if (problem.kind === 'shape') return 'The server answered with something this screen cannot use. Try again.'
  if (problem.status === 429) return 'Too many requests just now. Wait a moment, then try again.'
  if (problem.status >= 500) return 'The server ran into a problem with this request. Try again in a moment.'
  return problem.message || fallback
}

// Repeating a read is always safe. Repeating a write is only safe when the first
// attempt cannot have landed, so writes pass their own rule or none at all.
export const retryReads = (problem) =>
  !problem || problem.kind === 'network' || problem.kind === 'timeout' || problem.status === 429 || problem.status >= 500

export async function requestJson(path, { method = 'POST', body, deadlineMs = 12000, headers = {}, signal } = {}) {
  const control = typeof AbortController !== 'undefined' ? new AbortController() : null
  const timer = control ? setTimeout(() => control.abort(), deadlineMs) : null
  const onAbort = () => control && control.abort()
  if (signal && typeof signal.addEventListener === 'function') signal.addEventListener('abort', onAbort)
  let response
  try {
    response = await fetch(path, {
      method,
      headers: { 'Content-Type': 'application/json', ...headers },
      // A body that is already a string (api.js serialises its own) goes as it is;
      // serialising it twice sent the server a JSON string instead of an object.
      body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
      signal: control ? control.signal : signal,
    })
  } catch (error) {
    if (signal && signal.aborted) throw new RequestError('The request was cancelled', { kind: 'cancelled', cause: error })
    if (error && (error.name === 'AbortError' || error.code === 20)) {
      throw new RequestError('The request took too long', { kind: 'timeout', cause: error })
    }
    throw new RequestError('The request could not be sent', { kind: 'network', cause: error })
  } finally {
    if (timer) clearTimeout(timer)
    if (signal && typeof signal.removeEventListener === 'function') signal.removeEventListener('abort', onAbort)
  }

  let payload = null
  try {
    payload = await response.json()
  } catch (parseError) {
    payload = null
  }
  if (!response.ok) {
    throw new RequestError((payload && payload.error) || `The server answered with ${response.status}`, {
      kind: 'server',
      status: response.status,
    })
  }
  return payload
}

export async function withRetry(run, { attempts = 2, gapMs = 600, retryIf = retryReads } = {}) {
  let last = null
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    try {
      return await run(attempt)
    } catch (problem) {
      last = problem
      if (attempt === attempts - 1 || !retryIf(problem)) throw problem
      await new Promise((resolve) => setTimeout(resolve, gapMs))
    }
  }
  throw last
}

/*
  The screen half of the same promise: loading, slow, error, data.

  `run` takes a function that returns a promise. It refuses a second call while
  one is in flight, flips `slow` on if the answer is taking longer than a moment,
  retries reads once by default, and always lands on either data or an error. The
  error it stores is the problem itself, so a screen can word it with `friendly`
  or hand it to the shared Failure panel.
*/
export function useAsyncAction({ deadlineMs = 12000, attempts = 2, gapMs = 600, slowAfterMs = 2500, retryIf = retryReads } = {}) {
  const [loading, setLoading] = useState(false)
  const [slow, setSlow] = useState(false)
  const [error, setError] = useState(null)
  const [data, setData] = useState(null)
  const inFlight = useRef(false)
  const mounted = useRef(true)
  const timers = useRef([])

  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
      timers.current.forEach((id) => clearTimeout(id))
      timers.current = []
    }
  }, [])

  const clearError = useCallback(() => setError(null), [])

  const run = useCallback(
    async (work, options = {}) => {
      if (inFlight.current) return undefined
      inFlight.current = true
      setLoading(true)
      setError(null)
      setSlow(false)
      const slowTimer = setTimeout(() => {
        if (mounted.current) setSlow(true)
      }, options.slowAfterMs || slowAfterMs)
      timers.current.push(slowTimer)
      try {
        const result = await withRetry(
          () => work({ deadlineMs: options.deadlineMs || deadlineMs }),
          { attempts: options.attempts === undefined ? attempts : options.attempts, gapMs, retryIf: options.retryIf || retryIf },
        )
        if (mounted.current && result !== undefined) setData(result)
        return result
      } catch (problem) {
        if (mounted.current) setError(problem)
        return undefined
      } finally {
        clearTimeout(slowTimer)
        if (mounted.current) {
          inFlight.current = false
          setLoading(false)
          setSlow(false)
        }
      }
    },
    [attempts, deadlineMs, gapMs, retryIf, slowAfterMs],
  )

  const reset = useCallback(() => {
    inFlight.current = false
    setLoading(false)
    setSlow(false)
    setError(null)
    setData(null)
  }, [])

  return { run, loading, slow, error, data, setData, setError, clearError, reset }
}
