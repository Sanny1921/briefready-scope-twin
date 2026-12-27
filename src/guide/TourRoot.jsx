import { useEffect, useRef } from 'react'
import { useTour, useTargetRects } from './TourContext.jsx'
import Spotlight from './Spotlight.jsx'
import Tooltip from './Tooltip.jsx'
import WelcomeModal from './WelcomeModal.jsx'
import CompletionModal from './CompletionModal.jsx'
import GuidePanel from './GuidePanel.jsx'

// Where a waiting step points: at the control that produces the missing state.
const WAIT_TARGETS = {
  analysis: ['[data-tour="brief-input"]', '[data-tour="analyse"]'],
  advised: ['[data-tour="advisor"]'],
  sim: ['[data-tour="change-input"]', '[data-tour="simulate-button"]'],
  applied: ['[data-tour="apply"]'],
}

function isTyping(target) {
  if (!target || !target.tagName) return false
  const tag = target.tagName.toLowerCase()
  return tag === 'input' || tag === 'textarea' || tag === 'select' || target.isContentEditable
}

export default function TourRoot() {
  const tour = useTour()
  const { status, step, steps, index, waiting, nav, state, panelOpen } = tour
  const running = status === 'tour' && Boolean(step)
  const targets = running ? (waiting ? step.waitTargets || WAIT_TARGETS[step.waitOn] : step.targets) : []
  const rects = useTargetRects(targets, running)
  const previous = useRef(null)
  const skipped = useRef(-1)
  // The app's callbacks and state are read through refs so a re-render never
  // re-runs a step's navigation, and never fights the user for a panel.
  const navRef = useRef(nav)
  const stateRef = useRef(state)
  navRef.current = nav
  stateRef.current = state
  const nextRef = useRef(tour.next)
  nextRef.current = tour.next
  const stepId = step ? step.id : ''

  // Each step can move the app to where it is talking about, and can tidy up
  // after itself when the tour moves on.
  const enteredFor = useRef('')
  useEffect(() => {
    const actions = navRef.current
    if (!running) {
      const last = previous.current
      previous.current = null
      enteredFor.current = ''
      if (last && last.exit && actions[last.exit]) actions[last.exit](stateRef.current)
      return
    }
    const last = previous.current
    if (last && last.id !== stepId && last.exit && actions[last.exit]) actions[last.exit](stateRef.current)
    previous.current = step
    // A waiting step still gets its navigation: that is what puts the control
    // it is asking about on screen and fills the field it wants pressed.
    const key = `${stepId}:${waiting ? 'wait' : 'ready'}`
    if (enteredFor.current === key) return
    enteredFor.current = key
    if (step && step.enter && actions[step.enter]) actions[step.enter](stateRef.current)
  }, [running, waiting, stepId, index])

  // A step's target can sit below the fold on a phone, which leaves the ring
  // off-screen and the card pointing at nothing. Bring the first target into
  // view when the step changes; 'nearest' leaves an already-visible target
  // exactly where it is, so this only ever moves the page when it has to.
  useEffect(() => {
    if (!running) return undefined
    const list = waiting ? step.waitTargets || WAIT_TARGETS[step.waitOn] : step.targets
    if (!list || !list.length) return undefined
    const id = setTimeout(() => {
      const node = document.querySelector(list[0])
      if (node && typeof node.scrollIntoView === 'function') {
        node.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
      }
    }, 120)
    return () => clearTimeout(id)
  }, [running, waiting, stepId])

  // A step that asks the user to do one thing moves on by itself the moment
  // that thing is done: the tap is the Next button, so there is nothing to
  // press twice.
  const wasWaiting = useRef(false)
  useEffect(() => {
    if (!running) {
      wasWaiting.current = false
      return
    }
    if (step && step.autoNext && wasWaiting.current && !waiting) nextRef.current()
    wasWaiting.current = waiting
  }, [running, waiting, step, stepId])

  // A step whose component never appears is skipped rather than pointed at
  // nothing. One attempt per step, so the run always moves forward.
  useEffect(() => {
    if (!running || waiting) return undefined
    if (rects.length > 0) return undefined
    if (skipped.current === index) return undefined
    const timer = setTimeout(() => {
      if (skipped.current === index) return
      skipped.current = index
      nextRef.current()
    }, 700)
    return () => clearTimeout(timer)
  }, [running, waiting, rects.length, index])

  // Keyboard: Escape leaves, Enter and the arrow keys move. Typing in the app
  // is never hijacked, which matters while a step waits for the user to type.
  useEffect(() => {
    if (!running || panelOpen) return undefined
    const onKey = (event) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        tour.exit()
        return
      }
      if (isTyping(event.target)) return
      if (event.key === 'Enter' || event.key === 'ArrowRight') {
        if (waiting) return
        event.preventDefault()
        tour.next()
      } else if (event.key === 'ArrowLeft') {
        event.preventDefault()
        tour.prev()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [running, waiting, panelOpen, tour])

  return (
    <>
      {status === 'welcome' ? (
        <WelcomeModal
          onStart={() => tour.start()}
          onExplore={tour.dismissWelcome}
          onClose={tour.dismissWelcome}
        />
      ) : null}

      {running ? (
        <>
          <Spotlight rects={rects} cue={waiting} />
          <Tooltip
            step={step}
            rects={rects}
            index={index}
            total={steps.length}
            waiting={waiting}
            isLast={index === steps.length - 1}
            onNext={tour.next}
            onPrev={tour.prev}
            onSkip={tour.skip}
            onExit={tour.exit}
          />
          <div className="sr-only" role="status" aria-live="polite">
            {`Step ${index + 1} of ${steps.length}. ${waiting ? step.waitTitle : step.title}`}
          </div>
        </>
      ) : null}

      {status === 'complete' ? (
        <CompletionModal
          onDashboard={tour.dismissWelcome}
          onRestart={() => tour.start()}
          onClose={tour.dismissWelcome}
        />
      ) : null}

      {panelOpen ? (
        <GuidePanel
          onClose={tour.closePanel}
          onStart={(id) => tour.start(id)}
          onResume={tour.resume}
          onRestart={() => tour.start()}
          status={status}
          resumeStep={tour.resumeStep}
          totalSteps={steps.length}
        />
      ) : null}
    </>
  )
}
