import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { STORAGE_KEY, TOUR_STEPS } from './tourConfig.js'

const TourContext = createContext(null)

const WAIT_STATE = { analysis: 'hasAnalysis', sim: 'hasSim', applied: 'hasApplied' }

function readStore() {
  const empty = { completed: false, visited: false, step: 0, stepId: '' }
  if (typeof window === 'undefined') return empty
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY)
    if (!raw) return empty
    const parsed = JSON.parse(raw)
    return {
      completed: Boolean(parsed.completed),
      visited: Boolean(parsed.visited),
      step: Number.isFinite(parsed.step) && parsed.step >= 0 ? Math.floor(parsed.step) : 0,
      stepId: typeof parsed.stepId === 'string' ? parsed.stepId : '',
    }
  } catch (error) {
    // A browser that refuses storage still gets the tour, it just forgets.
    return empty
  }
}

function writeStore(patch) {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...readStore(), ...patch }))
  } catch (error) {
    /* nothing to do: the tour works without remembering */
  }
}

export function TourProvider({ state, nav, children }) {
  const stored = useRef(readStore())
  const [status, setStatus] = useState('idle') // idle | welcome | tour | complete
  // The step the tour is on is held by id, never by position: a step that
  // leaves the run (its screen is gone) must not shift everything under the
  // user by one.
  const [stepId, setStepId] = useState(stored.current.stepId || '')
  const [visited, setVisited] = useState(stored.current.visited)
  const [completed, setCompleted] = useState(stored.current.completed)
  const [resumeStep, setResumeStep] = useState(stored.current.step)
  const [panelOpen, setPanelOpen] = useState(false)

  // A step whose component is not on screen is not part of the run. A gated
  // step stays in the run while it waits, so the tour can stop and ask for the
  // interaction that produces the missing screen.
  // A step's `when` is the whole answer: a step that does not belong to the
  // screen in front of the person is out of the run, gated or not. A gated step
  // with no `when` stays in, so it can stop and ask for its own action.
  const steps = useMemo(
    () => TOUR_STEPS.filter((step) => (step.when ? step.when(state) : true)),
    [state],
  )

  const index = useMemo(() => {
    const found = steps.findIndex((item) => item.id === stepId)
    if (found >= 0) return found
    // The step we were on is no longer part of the run: continue from the next
    // step of the full list that still is.
    const full = TOUR_STEPS.findIndex((item) => item.id === stepId)
    if (full < 0) return 0
    for (let k = full + 1; k < TOUR_STEPS.length; k += 1) {
      const next = steps.findIndex((item) => item.id === TOUR_STEPS[k].id)
      if (next >= 0) return next
    }
    return Math.max(0, steps.length - 1)
  }, [steps, stepId])

  const step = status === 'tour' ? steps[index] || null : null

  // The step cards carry their own number ("Step 9 · The impact"), taken from
  // the full list. The counter uses the same numbers, so the two never
  // contradict each other when a step is out of the run.
  const fullIndex = step ? TOUR_STEPS.findIndex((item) => item.id === step.id) : -1
  const fullTotal = TOUR_STEPS.length

  // A selector gate is how an action without a state flag is observed: the
  // requirement that was opened, the alternatives that answered, the scenario
  // that was kept. While a step waits on one, it is looked for on a slow tick.
  const [hits, setHits] = useState({})
  const selector = step && step.waitFor ? step.waitFor : ''
  const stepKey = step ? step.id : ''
  useEffect(() => {
    if (status !== 'tour' || !selector || hits[stepKey]) return undefined
    const look = () => {
      let found = false
      try {
        found = Boolean(document.querySelector(selector))
      } catch (error) {
        found = false
      }
      if (found) setHits((current) => (current[stepKey] ? current : { ...current, [stepKey]: true }))
    }
    look()
    const id = setInterval(look, 300)
    return () => clearInterval(id)
  }, [status, selector, stepKey, hits])

  const waiting = Boolean(
    step && ((step.waitOn && !state[WAIT_STATE[step.waitOn]]) || (step.waitFor && !hits[step.id])),
  )

  // First visit: the welcome arrives on its own, once. The visit is claimed
  // the moment the welcome is shown, not when it is dismissed, so a second tab
  // opened a minute later starts quiet even if this one was never touched.
  useEffect(() => {
    if (visited) return undefined
    const id = setTimeout(() => {
      setVisited(true)
      writeStore({ visited: true })
      setStatus('welcome')
    }, 900)
    return () => clearTimeout(id)
  }, [visited])

  // Another tab that finishes, skips or dismisses the tour writes the same key.
  // This tab follows it instead of showing the welcome all over again.
  useEffect(() => {
    const onStorage = (event) => {
      if (event.key && event.key !== STORAGE_KEY) return
      const next = readStore()
      setVisited(next.visited)
      setCompleted(next.completed)
      setStatus((current) => (current === 'welcome' && next.visited ? 'idle' : current))
    }
    window.addEventListener('storage', onStorage)
    return () => window.removeEventListener('storage', onStorage)
  }, [])

  const remember = useCallback((patch) => writeStore(patch), [])

  const start = useCallback(
    (fromId) => {
      setHits({})
      wasWaiting.current = ''
      const list = TOUR_STEPS.filter((item) => (item.when ? item.when(state) : true))
      const target = (fromId && list.find((item) => item.id === fromId)) || list[0]
      const next = target ? target.id : ''
      setVisited(true)
      setPanelOpen(false)
      setStepId(next)
      setStatus('tour')
      remember({ visited: true, step: list.findIndex((item) => item.id === next), stepId: next })
    },
    [state, remember],
  )

  const resume = useCallback(() => {
    const list = TOUR_STEPS.filter((item) => (item.when ? item.when(state) : true))
    const saved = readStore().stepId
    const target = (saved && list.find((item) => item.id === saved)) || list[Math.min(resumeStep, Math.max(list.length - 1, 0))]
    setVisited(true)
    setPanelOpen(false)
    setStepId(target ? target.id : '')
    setStatus('tour')
  }, [state, resumeStep])

  const finish = useCallback(() => {
    setCompleted(true)
    setStatus('complete')
    setResumeStep(0)
    remember({ completed: true, visited: true, step: 0 })
  }, [remember])

  const next = useCallback(() => {
    const current = steps.findIndex((item) => item.id === stepId)
    const at = current < 0 ? 0 : current
    if (at + 1 >= steps.length) {
      setCompleted(true)
      setStatus('complete')
      setResumeStep(0)
      setStepId('')
      remember({ completed: true, visited: true, step: 0, stepId: '' })
      return
    }
    const target = steps[at + 1]
    setStepId(target.id)
    setResumeStep(at + 1)
    remember({ step: at + 1, stepId: target.id })
  }, [steps, stepId, remember])

  const prev = useCallback(() => {
    const current = steps.findIndex((item) => item.id === stepId)
    const at = current < 0 ? 0 : current
    const target = steps[Math.max(0, at - 1)]
    if (!target) return
    setStepId(target.id)
    setResumeStep(Math.max(0, at - 1))
    remember({ step: Math.max(0, at - 1), stepId: target.id })
  }, [steps, stepId, remember])

  // Leaving mid-run is a pause, not a loss: the step is kept for Resume.
  const exit = useCallback(() => {
    setStatus('idle')
    setResumeStep(index)
    setVisited(true)
    remember({ visited: true, step: index, stepId })
  }, [index, stepId, remember])

  const skip = useCallback(() => {
    next()
  }, [next])

  const dismissWelcome = useCallback(() => {
    setVisited(true)
    setStatus('idle')
    remember({ visited: true })
  }, [remember])

  // The action the person just took is the button for the next step: when a
  // gated step stops waiting, the tour moves on by itself after a beat, so they
  // see what their action produced before the next instruction arrives.
  const nextRef = useRef(next)
  nextRef.current = next
  const wasWaiting = useRef('')
  useEffect(() => {
    if (status !== 'tour' || !step) return undefined
    if (waiting) {
      wasWaiting.current = step.id
      return undefined
    }
    if (wasWaiting.current !== step.id) return undefined
    wasWaiting.current = ''
    const id = setTimeout(() => nextRef.current(), 1100)
    return () => clearTimeout(id)
  }, [status, step, waiting])

  const value = useMemo(
    () => ({
      status,
      index,
      fullIndex,
      fullTotal,
      step,
      steps,
      waiting,
      visited,
      completed,
      resumeStep,
      panelOpen,
      state,
      nav,
      start,
      resume,
      next,
      prev,
      finish,
      exit,
      skip,
      dismissWelcome,
      openPanel: () => setPanelOpen(true),
      closePanel: () => setPanelOpen(false),
    }),
    [
      status,
      index,
      fullIndex,
      fullTotal,
      step,
      steps,
      waiting,
      visited,
      completed,
      resumeStep,
      panelOpen,
      state,
      nav,
      start,
      resume,
      next,
      prev,
      finish,
      exit,
      skip,
      dismissWelcome,
    ],
  )

  return <TourContext.Provider value={value}>{children}</TourContext.Provider>
}

export function useTour() {
  const value = useContext(TourContext)
  if (!value) throw new Error('useTour must be used inside TourProvider')
  return value
}

// ---------------------------------------------------------------------------
// Where the spotlight goes
// ---------------------------------------------------------------------------

function isVisible(node) {
  if (!node) return false
  const style = window.getComputedStyle(node)
  if (style.display === 'none' || style.visibility === 'hidden' || Number(style.opacity) === 0) return false
  const rect = node.getBoundingClientRect()
  return rect.width > 4 && rect.height > 4
}

function measure(node) {
  const rect = node.getBoundingClientRect()
  return {
    top: rect.top,
    left: rect.left,
    width: rect.width,
    height: rect.height,
    bottom: rect.bottom,
    right: rect.right,
  }
}

/*
  Resolves the first selector in each slot that is actually on screen. Returns
  the rects the spotlight should cut out, and whether anything was found. The
  tour re-measures on scroll, resize and layout change, so a panel that opens
  late still gets its hole.
*/
export function useTargetRects(targets, enabled) {
  const [rects, setRects] = useState([])
  const key = targets ? targets.join('|') : ''

  useEffect(() => {
    if (!enabled || !key) {
      setRects([])
      return undefined
    }
    let frame = 0
    let last = ''
    let alive = true

    const find = () => {
      const found = []
      targets.forEach((selector) => {
        let node = null
        try {
          node = document.querySelector(selector)
        } catch (error) {
          node = null
        }
        if (isVisible(node)) found.push(measure(node))
      })
      return found
    }

    // Bring the first target into view once, so a step never points off screen.
    const first = (() => {
      for (const selector of targets) {
        let node = null
        try {
          node = document.querySelector(selector)
        } catch (error) {
          node = null
        }
        if (isVisible(node)) return node
      }
      return null
    })()
    if (first && typeof first.scrollIntoView === 'function') {
      const rect = first.getBoundingClientRect()
      // A region taller than the screen can never be fully in view, so asking it
      // to centre itself scrolled the page on every frame and no press could
      // land. Such a region only needs to be on screen at all.
      const tallerThanScreen = rect.height > window.innerHeight - 96
      if (tallerThanScreen) {
        // A tall region is read from its top: put that top just under the bar,
        // where the card cannot reach, instead of centring something that has no
        // centre on screen.
        if (rect.top < 56 || rect.top > window.innerHeight * 0.45) {
          window.scrollBy({ top: rect.top - 72, behavior: 'auto' })
        }
      } else if (rect.top < 64 || rect.bottom > window.innerHeight - 24) {
        first.scrollIntoView({ block: 'center', behavior: 'smooth' })
      }
    }

    const tick = () => {
      if (!alive) return
      const found = find()
      const signature = found.map((r) => `${Math.round(r.top)}:${Math.round(r.left)}:${Math.round(r.width)}:${Math.round(r.height)}`).join(',')
      if (signature !== last) {
        last = signature
        setRects(found)
      }
      frame = window.requestAnimationFrame(tick)
    }
    frame = window.requestAnimationFrame(tick)
    return () => {
      alive = false
      window.cancelAnimationFrame(frame)
    }
  }, [key, enabled, targets])

  return rects
}
