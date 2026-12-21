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

  const analyseToken = useRef(0)

  const runAnalyse = useCallback(async (text) => {
    const token = analyseToken.current + 1
    analyseToken.current = token
    setAnalysing(true)
    setAnalyseError(null)
    setSim(null)
    setApplied(null)
    setNotice(null)
    try {
      // First pass is instant: the deterministic engine answers in milliseconds.
      const fast = await api.analyse(text, { fast: true })
      setAnalysis(fast)
      setAnalysing(false)

      // Second pass may use the model. If it answers, upgrade quietly. A free
      // tier key can rate limit one attempt and allow the next, so try twice.
      const upgrade = (attempt) => {
        api
          .analyse(text)
          .then((upgraded) => {
            if (analyseToken.current !== token) return
            if (upgraded.engine && upgraded.engine.ai) {
              setAnalysis(upgraded)
              setNotice(`Requirements were re-read with ${upgraded.engine.label}.`)
              return
            }
            if (attempt < 2) setTimeout(() => upgrade(attempt + 1), 4000)
          })
          .catch(() => {
            if (attempt < 2) setTimeout(() => upgrade(attempt + 1), 4000)
          })
      }
      upgrade(1)
    } catch (error) {
      setAnalyseError(error.message)
      setAnalysing(false)
    }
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
