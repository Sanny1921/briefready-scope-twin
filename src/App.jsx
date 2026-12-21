import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import Header from './components/Header.jsx'
import Hero from './components/Hero.jsx'
import StepRail from './components/StepRail.jsx'
import BriefCard from './components/BriefCard.jsx'
import MetricStrip from './components/MetricStrip.jsx'
import RequirementExplorer from './components/RequirementExplorer.jsx'
import DependencyGraph from './components/DependencyGraph.jsx'
import ScopeTwin from './components/ScopeTwin.jsx'
import ImpactReport from './components/ImpactReport.jsx'
import UpdatedBrief from './components/UpdatedBrief.jsx'
import Footer from './components/Footer.jsx'
import { api, EXAMPLE_BRIEF, EXAMPLE_CHANGE } from './api'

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

export default function App() {
  const [brief, setBrief] = useState(EXAMPLE_BRIEF)
  const [analysis, setAnalysis] = useState(null)
  const [analysing, setAnalysing] = useState(false)
  const [analyseError, setAnalyseError] = useState(null)

  const [change, setChange] = useState(EXAMPLE_CHANGE)
  const [sim, setSim] = useState(null)
  const [simulating, setSimulating] = useState(false)
  const [simError, setSimError] = useState(null)

  const [applied, setApplied] = useState(null)
  const [applying, setApplying] = useState(false)
  const [notice, setNotice] = useState(null)
  const [stage, setStage] = useState(null)
  const firstModel = useRef(null)

  const analyseToken = useRef(0)

  const runAnalyse = useCallback(async (text) => {
    const token = analyseToken.current + 1
    analyseToken.current = token
    const alive = () => analyseToken.current === token
    const startedAt = Date.now()

    setAnalysing(true)
    setAnalyseError(null)
    setSim(null)
    setApplied(null)
    setNotice(null)
    setStage({ key: 'rules', label: 'Reading the brief with the deterministic extractor', startedAt })

    try {
      // Step 1 (real request): the deterministic extractor, fast enough to render at once.
      const rules = await api.stage(text, 'rules')
      if (!alive()) return
      setAnalysis(rules)
      setAnalysing(false)

      // Step 2 (real request): the provider chain. Step 3 (real request): the
      // engine over whatever the model returned. The status line reports each
      // one, with the model that actually answered.
      const ask = async (attempt) => {
        if (!alive()) return
        const asking = Date.now()
        setStage({
          key: 'model',
          label: firstModel.current ? `Asking the model (trying ${firstModel.current})` : 'Asking the model',
          detail: 'light models first across both keys',
          startedAt: asking,
        })

        let ai = null
        try {
          ai = await api.stage(text, 'ai')
        } catch (error) {
          ai = null
        }
        if (!alive()) return

        if (!ai || !ai.engine || !ai.engine.ai) {
          if (attempt < 2) {
            setStage({ key: 'retry', label: 'No model answered yet · retrying in 4 s', startedAt: Date.now(), tone: 'warn' })
            setTimeout(() => ask(attempt + 1), 4000)
            return
          }
          setStage({
            key: 'done',
            label: 'No model answered, so the rules pass stands',
            detail: 'the deterministic extractor produced these requirements',
            startedAt,
            endedAt: Date.now(),
            done: true,
            tone: 'warn',
          })
          return
        }

        const model = ai.engine.model || ai.engine.provider || 'the model'
        const shifted = Boolean(ai.engine.detail && ai.engine.detail.indexOf('Served by') >= 0)
        setStage({
          key: 'engine',
          label: `${model} answered · computing dependencies and effort`,
          detail: shifted ? `provider shifted to ${ai.engine.provider}` : null,
          startedAt: Date.now(),
        })

        const full = await api.stage(text, 'engine', { requirements: ai.requirements, engine: ai.engine })
        if (!alive()) return
        setAnalysis(full)
        const seconds = ((Date.now() - startedAt) / 1000).toFixed(1)
        setStage({
          key: 'done',
          label: `Done in ${seconds} s`,
          detail: `${model} read the brief; the Python engine computed the graph`,
          startedAt,
          endedAt: Date.now(),
          done: true,
        })
        setNotice(`Requirements were re-read with ${full.engine.label}.`)
      }
      ask(1)
    } catch (error) {
      if (!alive()) return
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

  // The first model the chain will try, so the status line can name it while
  // the request is still open. Display only: the real answer comes back on the
  // response and that is what gets shown when it differs.
  useEffect(() => {
    api
      .plan()
      .then((data) => {
        const first = (data.plan || [])[0] || ''
        const model = first.split('/')[1]
        if (model) firstModel.current = model
      })
      .catch(() => {})
  }, [])

  useEffect(() => {
    runAnalyse(EXAMPLE_BRIEF)
  }, [runAnalyse])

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

      <main className="wrap space-y-4 pb-6">
        <BriefCard
          brief={brief}
          onChange={setBrief}
          onAnalyse={() => runAnalyse(brief)}
          onExample={() => {
            setBrief(EXAMPLE_BRIEF)
            runAnalyse(EXAMPLE_BRIEF)
          }}
          loading={analysing}
          engine={analysis ? analysis.engine : null}
          stage={stage}
          error={analyseError}
        />

        {analysing && !analysis ? (
          <div className="panel flex items-center gap-3 p-5 text-[13px] text-[var(--muted)]">
            <span className="spin" aria-hidden="true" />
            Reading the brief, extracting requirements and building the dependency graph…
          </div>
        ) : null}

        {analysis ? (
          <>
            <MetricStrip analysis={analysis} />
            <RequirementExplorer
              requirements={analysis.project.requirements}
              affectedIds={affectedIds}
              newIds={newIds}
            />
            <DependencyGraph graph={analysis.graph} affectedIds={affectedIds} newIds={newIds} />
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
          <div className="panel border-emerald-500/30 bg-emerald-500/[0.06] px-4 py-3 text-[12.5px] text-emerald-200">
            {notice}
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
    </div>
  )
}
