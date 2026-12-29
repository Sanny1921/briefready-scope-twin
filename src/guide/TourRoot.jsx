import { useEffect, useRef, useState } from 'react'
import { useTour, useTargetRects } from './TourContext.jsx'
import Spotlight from './Spotlight.jsx'
import Pointer from './Pointer.jsx'
import Tooltip from './Tooltip.jsx'
import WelcomeModal from './WelcomeModal.jsx'
import CompletionModal from './CompletionModal.jsx'
import GuidePanel from './GuidePanel.jsx'

// Where a waiting step points: at the control that produces the missing state.
const WAIT_TARGETS = {
  analysis: ['[data-tour="example-brief"]', '[data-tour="analyse"]'],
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
  // A waiting step that is gated by a selector has no WAIT_TARGETS entry, so it
  // keeps its own targets: otherwise the spotlight had nothing to cut out and
  // the step pointed at a fully dimmed screen.
  const waitTargets = waiting && step.waitOn ? WAIT_TARGETS[step.waitOn] : null
  const targets = running ? (waitTargets || step.targets) : []
  const rects = useTargetRects(targets, running)
  // The pointer lands on one element, the one the step asks the person to act
  // on. When a step is waiting it points at the control that ends the wait.
  const pointerSelector = running ? (waiting ? (step.pointer || targets[targets.length - 1]) : step.pointer || '') : ''
  const pointerRects = useTargetRects(pointerSelector ? [pointerSelector] : [], running && Boolean(pointerSelector))
  // Where the card ended up. The spotlight uses it to stop the lit region at the
  // card's edge, so a tall panel is never lit behind the card that describes it.
  const [cardRect, setCardRect] = useState(null)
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
  // after itself when the tour moves on. A waiting step runs its entry action
  // too: that is how the example brief is filled before the person is asked to
  // press Analyse. It runs once per step, so a re-render cannot repeat it.
  const entered = useRef(new Set())
  useEffect(() => {
    const actions = navRef.current
    if (!running) {
      const last = previous.current
      previous.current = null
      if (last && last.exit && actions[last.exit]) actions[last.exit](stateRef.current)
      return
    }
    const last = previous.current
    if (last && last.id !== stepId && last.exit && actions[last.exit]) actions[last.exit](stateRef.current)
    previous.current = step
    if (step.enter && actions[step.enter] && !entered.current.has(stepId)) {
      entered.current.add(stepId)
      actions[step.enter](stateRef.current)
    }
  }, [running, waiting, stepId, index, step])

  // The control a step names can sit below the fold while the region it lives
  // in is already on screen: the spotlight was showing the graph while the card
  // asked for a requirement card that had not been scrolled to. Bring the named
  // control itself into view, once per step, and never for a region too tall to
  // fit on screen (that only makes the page jump).
  const scrolled = useRef('')
  useEffect(() => {
    if (!running || !pointerSelector) return
    if (scrolled.current === stepId) return
    let node = null
    try {
      node = document.querySelector(pointerSelector)
    } catch (error) {
      node = null
    }
    if (!node || typeof node.scrollIntoView !== 'function') return
    scrolled.current = stepId
    const rect = node.getBoundingClientRect()
    const tooTall = rect.height > window.innerHeight - 140
    if (tooTall) return
    if (rect.top < 72 || rect.bottom > window.innerHeight - 24) {
      node.scrollIntoView({ block: 'center', behavior: 'smooth' })
    }
  }, [running, pointerSelector, stepId])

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
          totalSteps={steps.length}
        />
      ) : null}

      {running ? (
        <>
          {/* The ring always goes round the control the step names: when a step's
              region did not measure, the pointer's own target is lit instead of
              leaving the screen dimmed with nothing to look at. */}
          <Spotlight rects={rects.length ? rects : pointerRects} clipBottom={cardRect ? cardRect.top - 10 : null} />
          <Pointer
            rect={pointerRects[0] || null}
            label={waiting ? step.waitTitle || 'Do this' : step.pointerLabel || 'Click here'}
            tone={waiting ? 'wait' : 'go'}
          />
          <Tooltip
            step={step}
            rects={rects}
            clearRect={pointerRects[0] || null}
            clearSelector={pointerSelector || ''}
            index={tour.fullIndex >= 0 ? tour.fullIndex : index}
            total={tour.fullTotal || steps.length}
            waiting={waiting}
            isLast={index === steps.length - 1}
            onNext={tour.next}
            onPrev={tour.prev}
            onSkip={tour.skip}
            onExit={tour.exit}
            onCardRect={setCardRect}
          />
          <div className="sr-only" role="status" aria-live="polite">
            {`Step ${(tour.fullIndex >= 0 ? tour.fullIndex : index) + 1} of ${tour.fullTotal || steps.length}. ${waiting ? step.waitTitle : step.title}`}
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
