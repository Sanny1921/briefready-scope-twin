import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import Header from './components/Header.jsx'
import Hero from './components/Hero.jsx'
import StepRail from './components/StepRail.jsx'
import BriefCard from './components/BriefCard.jsx'
import RequirementDrawer from './components/RequirementDrawer.jsx'
import MetricStrip from './components/MetricStrip.jsx'
import RequirementExplorer from './components/RequirementExplorer.jsx'
import DependencyGraph from './components/DependencyGraph.jsx'
import ScopeTwin from './components/ScopeTwin.jsx'
import ImpactReport from './components/ImpactReport.jsx'
import UpdatedBrief from './components/UpdatedBrief.jsx'
import Footer from './components/Footer.jsx'
import { api, EXAMPLE_BRIEF } from './api'

function graphFrom(project, dependencies) {
  return {
    nodes: project.requirements.map((req) => ({
      id: req.id,
      title: req.title,
      category: req.category,
      status: req.status,
      confidence: req.confidence,
      proposed: req.proposed,
    })),
    edges: dependencies,
  }
}

function metricsFrom(project, dependencies) {
  const requirements = project.requirements
  const dependents = {}
  requirements.forEach((req) => {
    req.depends_on.forEach((dep) => {
      dependents[dep] = (dependents[dep] || 0) + 1
    })
  })
  return {
    total: requirements.length,
    confirmed: requirements.filter((req) => req.status === 'confirmed').length,
    unclear: requirements.filter((req) => req.status === 'unclear').length,
    missing: requirements.filter((req) => req.status === 'missing').length,
    dependencies: dependencies.length,
    blockers: requirements
      .filter((req) => req.status !== 'confirmed' && dependents[req.id])
      .map((req) => req.id),
    cycles: [],
    order: requirements.map((req) => req.id),
  }
}

const STORAGE_KEY = 'briefready:last-run:v1'
const DONE_LABEL =
  'Your analysis has been completed. Scroll down to see the requirements and the dependency graph.'

export default function App() {
  // Nothing runs on load. The box starts empty and a run only happens on a tap.
  const [brief, setBrief] = useState('')
  const [analysis, setAnalysis] = useState(null)
  const [analysing, setAnalysing] = useState(false)
  const [analyseError, setAnalyseError] = useState(null)

  const [change, setChange] = useState('')
  const [sim, setSim] = useState(null)
  const [simulating, setSimulating] = useState(false)
  const [simError, setSimError] = useState(null)

  const [applied, setApplied] = useState(null)
  const [applying, setApplying] = useState(false)
  const [notice, setNotice] = useState(null)
  const [stage, setStage] = useState(null)
  const [selectedId, setSelectedId] = useState(null)

  const analyseToken = useRef(0)
  const runningRef = useRef(false)
  const briefRef = useRef('')

  useEffect(() => {
    briefRef.current = brief
  }, [brief])

  // Restore the last finished run from saved state. No request, no model call.
  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY)
      if (!raw) return
      const saved = JSON.parse(raw)
      if (!saved || !saved.analysis) return
      setAnalysis(saved.analysis)
      setApplied(saved.applied || null)
      setBrief(saved.brief || '')
      briefRef.current = saved.brief || ''
      setStage({ key: 'done', label: DONE_LABEL, done: true, tone: 'done' })
    } catch (error) {
      // A corrupt or unavailable store just means a clean start.
    }
  }, [])

  // Keep the last finished run so a refresh shows it without asking the model again.
  useEffect(() => {
    if (!analysis) return
    try {
      window.localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({ brief: briefRef.current, analysis, applied }),
      )
    } catch (error) {
      // Storage full or blocked: the app still works, it just will not restore.
    }
  }, [analysis, applied])

  const runAnalyse = useCallback(async (text) => {
    // One run per tap: ignore a second tap while one is in flight.
    if (runningRef.current) return
    if (!text || !text.trim()) return
    runningRef.current = true
    const token = analyseToken.current + 1
    analyseToken.current = token
    const alive = () => analyseToken.current === token
    const startedAt = Date.now()

    setAnalysing(true)
    setSelectedId(null)
    setAnalyseError(null)
    setSim(null)
    setApplied(null)
    setNotice(null)
    setStage({ key: 'rules', label: 'Reading the brief', startedAt })

    try {
      // Step 1 (real request): the deterministic extractor, fast enough to render at once.
      const rules = await api.stage(text, 'rules')
      if (!alive()) return
      setAnalysis(rules)

      // Step 2 (real request): the provider chain. Step 3 (real request): the
      // engine over whatever the AI returned. The status line reports each one
      // as it happens. Model names stay in the logs and /api/health, never in
      // the interface.
      // The lines the user sees while the model works. They rotate on a timer
      // tied to the real request: the moment the call returns, the rotation
      // stops and the next real phase takes over.
      const ASKING_LINES = [
        'Asking the model',
        'Model is processing',
        "Model is checking your client's requirements",
        "Analyzing your client's brief",
        'Understanding the brief',
      ]

      const ask = async (attempt) => {
        if (!alive()) return
        const asking = Date.now()
        let index = 0
        setStage({ key: 'model', label: ASKING_LINES[0], startedAt: asking })
        const rotation = setInterval(() => {
          if (!alive()) return
          index = Math.min(index + 1, ASKING_LINES.length - 1)
          setStage({ key: 'model', label: ASKING_LINES[index], startedAt: asking })
        }, 1100)

        let ai = null
        try {
          ai = await api.stage(text, 'ai')
        } catch (error) {
          ai = null
        } finally {
          clearInterval(rotation)
        }
        if (!alive()) return

        if (!ai || !ai.engine || !ai.engine.ai) {
          if (attempt < 2) {
            setStage({ key: 'retry', label: 'Asking the model', detail: 'one more try', startedAt: Date.now() })
            setTimeout(() => ask(attempt + 1), 4000)
            return
          }
          runningRef.current = false
          setAnalysing(false)
          setStage({
            key: 'done',
            label: 'Your analysis is ready from the rules pass. Scroll down to see the requirements.',
            startedAt,
            endedAt: Date.now(),
            done: true,
            tone: 'warn',
          })
          return
        }

        setStage({ key: 'engine', label: 'Creating your draft', startedAt: Date.now() })

        const full = await api.stage(text, 'engine', { requirements: ai.requirements, engine: ai.engine })
        if (!alive()) return
        runningRef.current = false
        setAnalysing(false)
        setAnalysis(full)
        setStage({
          key: 'done',
          label: DONE_LABEL,
          startedAt,
          endedAt: Date.now(),
          done: true,
          tone: 'done',
        })
        setNotice(`Requirements were re-read with ${full.engine.label}.`)
      }
      ask(1)
    } catch (error) {
      if (!alive()) return
      runningRef.current = false
      setAnalyseError(error.message)
      setAnalysing(false)
      setStage({
        key: 'error',
        label: 'Could not read the brief',
        detail: error.message,
        startedAt,
        endedAt: Date.now(),
        done: true,
        tone: 'warn',
      })
    }
  }, [])

  const simulate = useCallback(async () => {
    if (!analysis) return
    setSimulating(true)
    setSimError(null)
    setApplied(null)
    setNotice(null)
    try {
      const result = await api.simulate(analysis.project, change)
      setSim(result)
    } catch (error) {
      setSimError(error.message)
    } finally {
      setSimulating(false)
    }
  }, [analysis, change])

  const apply = useCallback(async () => {
    if (!sim) return
    setApplying(true)
    try {
      const result = await api.apply(sim.twin)
      setApplied(result)
      setAnalysis((prev) =>
        prev
          ? {
              ...prev,
              project: result.project,
              fingerprint: result.fingerprint,
              graph: graphFrom(result.project, result.brief.dependencies),
              metrics: metricsFrom(result.project, result.brief.dependencies),
              effort: result.brief.effort,
            }
          : prev,
      )
      setNotice('Change applied. The working project and the updated brief both include it now.')
    } catch (error) {
      setSimError(error.message)
    } finally {
      setApplying(false)
    }
  }, [sim])

  const discard = useCallback(() => {
    if (!sim) return
    setNotice(`Simulation discarded. The baseline is unchanged (fingerprint ${sim.baseline_fingerprint}).`)
    setSim(null)
    setApplied(null)
  }, [sim])

  const affectedIds = useMemo(
    () => (sim ? sim.impact.existing_affected.map((req) => req.id) : []),
    [sim],
  )
  const newIds = useMemo(
    () => (sim ? sim.twin.requirements.filter((req) => req.id.startsWith('N')).map((req) => req.id) : []),
    [sim],
  )

  return (
    <div className="min-h-screen">
      <Header />
      <Hero />
      <StepRail active={applied ? 4 : sim ? 3 : analysis ? 1 : 0} />

      <main className="wrap space-y-6 pb-8">
        <BriefCard
          brief={brief}
          onChange={setBrief}
          onAnalyse={() => runAnalyse(brief)}
          onExample={() => setBrief(EXAMPLE_BRIEF)}
          loading={analysing}
          engine={analysis ? analysis.engine : null}
          stage={stage}
          error={analyseError}
        />

        {analysing && !analysis ? (
          <div className="section">
            <div className="section-body row" style={{ gap: 12 }}>
              <span className="spin" aria-hidden="true" />
              <span className="helper">Reading the brief, extracting requirements and building the dependency graph…</span>
            </div>
          </div>
        ) : null}

        {analysis ? (
          <>
            <MetricStrip analysis={analysis} />
            <RequirementExplorer
              requirements={analysis.project.requirements}
              affectedIds={affectedIds}
              newIds={newIds}
              onSelect={setSelectedId}
            />
            <DependencyGraph
              graph={analysis.graph}
              affectedIds={affectedIds}
              newIds={newIds}
              onSelect={setSelectedId}
            />
            <ScopeTwin
              change={change}
              onChange={setChange}
              onSimulate={simulate}
              loading={simulating}
              baselineFingerprint={analysis.fingerprint}
              error={simError}
            />
          </>
        ) : null}

        {notice ? (
          <div className="notice" role="status">
            <span aria-hidden="true">✓</span>
            <span>{notice}</span>
          </div>
        ) : null}

        {sim ? <ImpactReport
          sim={sim}
          applied={Boolean(applied)}
          applying={applying}
          onApply={apply}
          onDiscard={discard}
          baselineDeps={analysis ? analysis.metrics.dependencies : 0}
        /> : null}

        {applied ? <UpdatedBrief applied={applied} /> : null}
      </main>

      <Footer />

      {selectedId && analysis ? (
        <RequirementDrawer
          requirement={analysis.project.requirements.find((req) => req.id === selectedId) || null}
          titles={Object.fromEntries(analysis.project.requirements.map((req) => [req.id, req.title]))}
          onClose={() => setSelectedId(null)}
        />
      ) : null}
    </div>
  )
}
