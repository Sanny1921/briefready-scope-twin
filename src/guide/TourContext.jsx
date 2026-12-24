import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { STORAGE_KEY, TOUR_STEPS } from './tourConfig.js'

const TourContext = createContext(null)

const WAIT_STATE = { analysis: 'hasAnalysis', sim: 'hasSim', applied: 'hasApplied' }

function readStore() {
  const empty = { completed: false, visited: false, step: 0 }
  if (typeof window === 'undefined') return empty
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY)
    if (!raw) return empty
    const parsed = JSON.parse(raw)
    return {
      completed: Boolean(parsed.completed),
      visited: Boolean(parsed.visited),
      step: Number.isFinite(parsed.step) && parsed.step >= 0 ? Math.floor(parsed.step) : 0,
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
  const [index, setIndex] = useState(0)
  const [visited, setVisited] = useState(stored.current.visited)
  const [completed, setCompleted] = useState(stored.current.completed)
  const [resumeStep, setResumeStep] = useState(stored.current.step)
  const [panelOpen, setPanelOpen] = useState(false)

  // A step whose component is not on screen is not part of the run. A gated
  // step stays in the run while it waits, so the tour can stop and ask for the
  // interaction that produces the missing screen.
  const steps = useMemo(
    () => TOUR_STEPS.filter((step) => (step.when ? step.when(state) : true) || step.waitOn),
    [state],
  )

  const step = status === 'tour' ? steps[index] || null : null
  const waiting = Boolean(step && step.waitOn && !state[WAIT_STATE[step.waitOn]])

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
      const list = TOUR_STEPS.filter((item) => (item.when ? item.when(state) : true) || item.waitOn)
      let next = 0
      if (fromId) {
        const found = list.findIndex((item) => item.id === fromId)
        if (found >= 0) next = found
      }
      setVisited(true)
      setPanelOpen(false)
      setIndex(next)
      setStatus('tour')
      remember({ visited: true, step: next })
    },
    [state, remember],
  )

  const resume = useCallback(() => {
    const list = TOUR_STEPS.filter((item) => (item.when ? item.when(state) : true) || item.waitOn)
    const next = Math.min(Math.max(resumeStep, 0), Math.max(list.length - 1, 0))
    setVisited(true)
    setPanelOpen(false)
    setIndex(next)
    setStatus('tour')
  }, [state, resumeStep])

  const finish = useCallback(() => {
    setCompleted(true)
    setStatus('complete')
    setResumeStep(0)
    remember({ completed: true, visited: true, step: 0 })
  }, [remember])

  const next = useCallback(() => {
    setIndex((current) => {
      if (current + 1 >= steps.length) {
        setCompleted(true)
        setStatus('complete')
        setResumeStep(0)
        remember({ completed: true, visited: true, step: 0 })
        return current
      }
      const target = current + 1
      remember({ step: target })
      setResumeStep(target)
      return target
    })
  }, [steps.length, remember])

  const prev = useCallback(() => {
    setIndex((current) => {
      const target = Math.max(0, current - 1)
      setResumeStep(target)
      remember({ step: target })
      return target
    })
  }, [remember])

  // Leaving mid-run is a pause, not a loss: the step is kept for Resume.
  const exit = useCallback(() => {
    setStatus('idle')
    setResumeStep(index)
    setVisited(true)
    remember({ visited: true, step: index })
  }, [index, remember])

  const skip = useCallback(() => {
    next()
  }, [next])

  const dismissWelcome = useCallback(() => {
    setVisited(true)
    setStatus('idle')
    remember({ visited: true })
  }, [remember])

  const value = useMemo(
    () => ({
      status,
      index,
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
      const offScreen = rect.top < 64 || rect.bottom > window.innerHeight - 24
      if (offScreen) first.scrollIntoView({ block: 'center', behavior: 'smooth' })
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
