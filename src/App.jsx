import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import Header from './components/Header.jsx'
import AppRail from './components/AppRail.jsx'
import BriefCard from './components/BriefCard.jsx'
import DependencyGraph from './components/DependencyGraph.jsx'
import Inspector from './components/Inspector.jsx'
import ScopeTwin from './components/ScopeTwin.jsx'
import AddOns from './components/AddOns.jsx'
import AddRequirement from './components/AddRequirement.jsx'
import Sheet from './components/Sheet.jsx'
import ImpactReport from './components/ImpactReport.jsx'
import UpdatedBrief from './components/UpdatedBrief.jsx'
import Projects from './components/Projects.jsx'
import { listProjects, projectId, removeProject, saveProject } from './lib/projects.js'
import { api, EXAMPLE_BRIEF } from './api'
import { describe, logFailure } from './lib/failures'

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

const DONE_LABEL = 'Your analysis is complete. Pick a requirement to see the evidence behind it.'

// Preview switch: ?tryone=1..5 picks where the add-a-requirement control
// lives. 0 (no param) is the app exactly as main has it.
const TRY_ONE = Number(new URLSearchParams(window.location.search).get('tryone')) || 0

export default function App() {
  const [brief, setBrief] = useState('')
  const [analysis, setAnalysis] = useState(null)
  const [analysing, setAnalysing] = useState(false)
  const [analyseError, setAnalyseError] = useState(null)
  const [projects, setProjects] = useState([])
  const [projectsError, setProjectsError] = useState(null)

  const [change, setChange] = useState('')
  // The hourly rate is the owner's to set. The cost line is only ever hours x rate.
  const updateRate = (value) => {
    setRate(value)
    try {
      window.localStorage.setItem('briefready-rate', String(value))
    } catch (error) {
      /* a browser that refuses storage still gets the number on screen */
    }
  }
  const [rate, setRate] = useState(() => {
    if (typeof window === 'undefined') return 1200
    const stored = Number(window.localStorage.getItem('briefready-rate'))
    return Number.isFinite(stored) && stored > 0 ? stored : 1200
  })
  const [sim, setSim] = useState(null)
  const [simulating, setSimulating] = useState(false)
  const [simError, setSimError] = useState(null)

  const [applied, setApplied] = useState(null)
  // The baseline that Apply replaced, kept for this session so the rail can
  // show what the project looked like before the change.
  const [previousBaseline, setPreviousBaseline] = useState(null)
  const [applying, setApplying] = useState(false)
  const [notice, setNotice] = useState(null)
  const [stage, setStage] = useState(null)
  const [selectedId, setSelectedId] = useState(null)
  const [sheet, setSheet] = useState(null)
  const [mobileOpen, setMobileOpen] = useState(false)
  const [addonsOpen, setAddonsOpen] = useState(false)
  const [stageMode, setStageMode] = useState('graph')
  const [pillOpen, setPillOpen] = useState(false)

  const analyseToken = useRef(0)
  const runningRef = useRef(false)
  const briefRef = useRef('')

  useEffect(() => {
    briefRef.current = brief
  }, [brief])

  const refreshProjects = useCallback(() => {
    const result = listProjects()
    setProjects(result.projects)
    if (!result.ok) {
      logFailure('projects-read', result.error)
      setProjectsError(describe('projects', result.error))
    } else {
      setProjectsError(null)
    }
    return result
  }, [])

  useEffect(() => {
    refreshProjects()
  }, [refreshProjects])

  // The working area always opens empty. Past work lives in Projects and comes
  // back only when the user presses Open, so opening the site never traps
  // anyone inside the last brief they analysed.

  // Every finished analysis becomes a saved project. Nothing to press.
  useEffect(() => {
    if (!analysis || !analysis.project || analysing) return
    if (!stage || !stage.done || stage.key !== 'done') return
    const result = saveProject(analysis, briefRef.current)
    setProjects(result.projects)
    if (!result.ok) {
      logFailure('projects-save', result.error)
      setProjectsError(describe('projects', result.error))
    }
  }, [analysis, analysing, stage])

  const runAnalyse = useCallback(async (text) => {
    if (runningRef.current) return
    if (!text || !text.trim()) return
    runningRef.current = true
    const token = analyseToken.current + 1
    analyseToken.current = token
    const alive = () => analyseToken.current === token
    const startedAt = Date.now()

    setAnalysing(true)
    setSelectedId(null)
    setSheet(null)
    setAnalyseError(null)
    setSim(null)
    setApplied(null)
    setNotice(null)
    setStage({ key: 'rules', label: 'Reading the brief', startedAt })

    try {
      const rules = await api.stage(text, 'rules')
      if (!alive()) return
      setAnalysis(rules)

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
            label: 'Analysis ready from the rules pass. The model was not available.',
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
      logFailure('analyse', error)
      runningRef.current = false
      setAnalyseError(describe('analyse', error))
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
      setSelectedId(null)
    } catch (error) {
      logFailure('simulate', error)
      setSimError(describe('simulate', error))
    } finally {
      setSimulating(false)
    }
  }, [analysis, change])

  const applyTwin = useCallback(async (twin) => {
    const result = await api.apply(twin)
    if (analysis) {
      setPreviousBaseline({ fingerprint: analysis.fingerprint, count: analysis.metrics.total })
    }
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
    return result
  }, [analysis])

  const apply = useCallback(async () => {
    if (!sim) return
    setApplying(true)
    try {
      const result = await applyTwin(sim.twin)
      setNotice('Change applied. The working project and the updated brief both include it now.')
      // On a phone the report sits over the composer: close it so the next
      // change can be typed without hunting for the handle.
      setMobileOpen(false)
    } catch (error) {
      logFailure('apply', error)
      setSimError(describe('apply', error))
    } finally {
      setApplying(false)
    }
  }, [sim, analysis, applyTwin])

  const discard = useCallback(() => {
    if (!sim) return
    setNotice(`Simulation discarded. The baseline is unchanged (fingerprint ${sim.baseline_fingerprint}).`)
    setSim(null)
    setApplied(null)
  }, [sim])

  const openProject = useCallback((id) => {
    const found = projects.find((item) => item.id === id)
    if (!found) return
    analyseToken.current += 1
    runningRef.current = false
    setAnalysis(found.analysis)
    setBrief(found.brief || found.analysis.project.brief || '')
    briefRef.current = found.brief || found.analysis.project.brief || ''
    setStage({ key: 'done', label: DONE_LABEL, done: true, tone: 'done' })
    setSim(null)
    setApplied(null)
    setSimError(null)
    setAnalyseError(null)
    setSelectedId(null)
    setSheet(null)
    setNotice('Opened from your saved projects.')
  }, [projects])

  const deleteProject = useCallback((id) => {
    const result = removeProject(id)
    setProjects(result.projects)
    if (!result.ok) {
      logFailure('projects-delete', result.error)
      setProjectsError(describe('projects', result.error))
    }
    setNotice('Project deleted from this device.')
  }, [])

  const reset = useCallback(() => {
    analyseToken.current += 1
    runningRef.current = false
    setBrief('')
    setAnalysis(null)
    setAnalysing(false)
    setAnalyseError(null)
    setChange('')
    setSim(null)
    setSimulating(false)
    setSimError(null)
    setApplied(null)
    setApplying(false)
    setPreviousBaseline(null)
    setNotice(null)
    setStage(null)
    setSelectedId(null)
    setSheet(null)
    setMobileOpen(false)
  }, [])

  // Only work that is not in Projects yet is worth a question before clearing.
  const unsavedWork = useMemo(() => {
    const typed = String(brief || '').trim()
    if (!typed) return null
    if (!analysis) return 'typed'
    const saved = projects.some((item) => item.id === projectId(typed))
    return saved ? null : 'unsaved'
  }, [brief, analysis, projects])

  const newBrief = useCallback(() => {
    if (unsavedWork) {
      setSheet('new-brief')
      return
    }
    reset()
  }, [unsavedWork, reset])

  // On a phone the inspector is a bottom sheet: open it whenever there is
  // something new to read, and let the handle drag it away.
  useEffect(() => {
    if (selectedId || sim) setMobileOpen(true)
  }, [selectedId, sim])

  // On a phone the inspector is a bottom sheet: open it whenever there is
  // something new to read, and let the handle drag it away.
  useEffect(() => {
    if (selectedId || sim) setMobileOpen(true)
  }, [selectedId, sim])

  useEffect(() => {
    if (!notice) return undefined
    const id = setTimeout(() => setNotice(null), 6000)
    return () => clearTimeout(id)
  }, [notice])

  const affectedIds = useMemo(
    () => (sim ? sim.impact.existing_affected.map((req) => req.id) : []),
    [sim],
  )
  const newIds = useMemo(
    () => (sim ? sim.twin.requirements.filter((req) => req.id.startsWith('N')).map((req) => req.id) : []),
    [sim],
  )

  const titles = useMemo(() => {
    if (!analysis) return {}
    const map = {}
    analysis.project.requirements.forEach((req) => {
      map[req.id] = req.title
    })
    return map
  }, [analysis])

  // While a simulation is open, the canvas shows the proposed requirements
  // too, in the Proposed colour, so the impact is visible as a picture and not
  // only as a list. The baseline itself is untouched.
  const canvasGraph = useMemo(() => {
    if (!analysis) return null
    if (!sim || applied) return analysis.graph
    const extra = [sim.impact.requested_requirement, ...sim.impact.proposed_requirements].filter(Boolean)
    const known = new Set(analysis.graph.nodes.map((node) => node.id))
    const extraNodes = extra
      .filter((req) => !known.has(req.id))
      .map((req) => ({
        id: req.id,
        title: req.title,
        status: req.status,
        category: req.category,
        proposed: true,
      }))
    const knownEdges = new Set(analysis.graph.edges.map((edge) => `${edge.from}>${edge.to}`))
    const extraEdges = sim.impact.dependencies_added.filter((edge) => !knownEdges.has(`${edge.from}>${edge.to}`))
    return {
      nodes: [...analysis.graph.nodes, ...extraNodes],
      edges: [...analysis.graph.edges, ...extraEdges],
    }
  }, [analysis, sim, applied])

  const requirement = analysis && selectedId
    ? analysis.project.requirements.find((req) => req.id === selectedId) || null
    : null

  return (
    <div className="s-app">
      {/*
        The page needs one heading for search engines and screen readers, and the
        interface itself is a control panel rather than an article, so the page
        heading is the product statement, kept off the visual layout.
      */}
      <h1 className="sr-only">
        BriefReady — turn a vague brief into a testable scope, then simulate any change before you commit
      </h1>
      <Header
        onProjects={() => setSheet('projects')}
        projectCount={projects.length}
        title={analysis ? analysis.project.title : ''}
        fingerprint={analysis ? analysis.fingerprint : ''}
        hasRun={Boolean(analysis)}
        onAddons={() => setAddonsOpen(true)}
        onSimulateSection={() => {
          const node = document.querySelector('.s-bar')
          if (node) node.scrollIntoView({ behavior: 'smooth', block: 'start' })
        }}
        onNewBrief={newBrief}
      />

      <div className="s-body">
        <AppRail
          analysis={analysis}
          rate={rate}
          onRate={updateRate}
          previousBaseline={previousBaseline}
          sim={sim}
          applied={applied}
          selectedId={selectedId}
          onSelect={setSelectedId}
          activeOverride={TRY_ONE === 3 && stageMode === 'add' ? 3 : undefined}
          onAddStep={TRY_ONE === 3 ? () => setStageMode((mode) => (mode === 'add' ? 'graph' : 'add')) : undefined}
          forcePickerOpen={TRY_ONE === 4}
          addSlot={
            TRY_ONE === 4 ? (
              <AddRequirement
                layout="card"
                title="Add one requirement"
                change={change}
                onChange={setChange}
                onSimulate={simulate}
                loading={simulating}
                error={simError}
                onRetry={simulate}
                onStartOver={reset}
                suggestions={analysis?.suggestions || []}
              />
            ) : null
          }
        />

        <main className="s-stage">
          {analysis ? (
            <>
              <div className="s-stage-head">
                <span className="eyebrow">Step 3 · See what needs what</span>
                <span className="s-stage-title">Dependency graph</span>
                <span className="s-stage-metrics">
                  {analysis.metrics.total} requirements · {analysis.metrics.dependencies} links ·{' '}
                  {analysis.effort.low}–{analysis.effort.high} h
                </span>
                {!mobileOpen && (sim || selectedId) ? (
                  <button type="button" className="s-head-chip" onClick={() => setMobileOpen(true)}>
                    {sim ? (applied ? 'Applied change' : 'Impact report') : `Requirement ${selectedId}`}
                  </button>
                ) : null}
              </div>
              {TRY_ONE === 3 && stageMode === 'add' ? (
                <div className="s-addpage">
                  <AddRequirement
                    layout="page"
                    title=""
                    note="Nothing is applied until you say so."
                    change={change}
                    onChange={setChange}
                    onSimulate={simulate}
                    loading={simulating}
                    error={simError}
                    onRetry={simulate}
                    onStartOver={reset}
                  />
                </div>
              ) : null}
              <div className="s-canvas" hidden={TRY_ONE === 3 && stageMode === 'add' ? true : undefined}>
                <DependencyGraph
                  bare
                  graph={canvasGraph}
                  affectedIds={affectedIds}
                  newIds={newIds}
                  externalSelected={selectedId}
                  onSelect={setSelectedId}
                />
              </div>
              {TRY_ONE === 0 ? (
                <ScopeTwin
                  change={change}
                  onChange={setChange}
                  onSimulate={simulate}
                  loading={simulating}
                  error={simError}
                  onRetry={simulate}
                  onStartOver={reset}
                  suggestions={analysis.suggestions || []}
                />
              ) : null}

              {TRY_ONE === 1 ? (
                <div className="s-canvas-foot">
                  <AddRequirement
                    layout="compact"
                    change={change}
                    onChange={setChange}
                    onSimulate={simulate}
                    loading={simulating}
                    error={simError}
                    onRetry={simulate}
                    onStartOver={reset}
                  />
                </div>
              ) : null}

              {TRY_ONE === 5 ? (
                <div className="s-scroll-add">
                  <AddRequirement
                    layout="card"
                    title="Add one requirement"
                    note="Try a change and see what it breaks before you keep it."
                    change={change}
                    onChange={setChange}
                    onSimulate={simulate}
                    loading={simulating}
                    error={simError}
                    onRetry={simulate}
                    onStartOver={reset}
                  />
                </div>
              ) : null}

              {TRY_ONE === 2 ? (
                <>
                  <button type="button" className="s-addpill" onClick={() => setPillOpen(true)}>
                    <span className="s-addpill-plus" aria-hidden="true">
                      +
                    </span>
                    Add a requirement
                  </button>
                  {pillOpen ? (
                    <Sheet title="Add one requirement" onClose={() => setPillOpen(false)}>
                      <AddRequirement
                        layout="sheet"
                        title="Try a change"
                        note="Nothing is applied until you say so."
                        change={change}
                        onChange={setChange}
                        onSimulate={simulate}
                        loading={simulating}
                        error={simError}
                        onRetry={simulate}
                        onStartOver={reset}
                      />
                    </Sheet>
                  ) : null}
                </>
              ) : null}
            </>
          ) : (
            <div className="s-compose">
              <div className="s-compose-inner">
                <BriefCard
                  brief={brief}
                  onChange={setBrief}
                  onAnalyse={() => runAnalyse(brief)}
                  onExample={() => setBrief(EXAMPLE_BRIEF)}
                  loading={analysing}
                  engine={analysis ? analysis.engine : null}
                  stage={stage}
                  error={analyseError}
                  onRetry={() => runAnalyse(brief)}
                  onStartOver={reset}
                />
              </div>
            </div>
          )}
        </main>

        <Inspector
          analysis={analysis}
          requirement={requirement}
          titles={titles}
          sim={sim}
          applied={applied}
          applying={applying}
          onApply={apply}
          onDiscard={discard}
          onOpenReport={() => setSheet('report')}
          onOpenBrief={() => setSheet('brief')}
          onSelect={setSelectedId}
          onClear={() => setSelectedId(null)}
          open={mobileOpen}
          onClose={() => setMobileOpen(false)}
        />
      </div>

      {notice ? (
        <div className="s-toast" role="status">
          {notice}
        </div>
      ) : null}

      {sheet === 'report' && sim ? (
        <Sheet title="Scope Twin result" onClose={() => setSheet(null)}>
          <ImpactReport
            sim={sim}
            applied={Boolean(applied)}
            applying={applying}
            onApply={apply}
            onDiscard={discard}
            error={simError}
            onRetry={simulate}
            baselineDeps={analysis ? analysis.metrics.dependencies : 0}
          />
        </Sheet>
      ) : null}

      {addonsOpen && analysis ? (
        <Sheet title="Add-ons simulation" onClose={() => setAddonsOpen(false)}>
          <AddOns
            analysis={analysis}
            onClose={() => setAddonsOpen(false)}
            onApplyTwin={async (twin) => {
              const result = await applyTwin(twin)
              setNotice('Add-ons applied. The project and the updated brief include them now.')
              return result
            }}
          />
        </Sheet>
      ) : null}

      {sheet === 'projects' ? (
        <Sheet title="Projects" onClose={() => setSheet(null)}>
          <Projects
            projects={projects}
            error={projectsError}
            onOpen={openProject}
            onDelete={deleteProject}
            onRetry={refreshProjects}
          />
        </Sheet>
      ) : null}

      {sheet === 'new-brief' ? (
        <Sheet title="Start a new brief?" onClose={() => setSheet(null)}>
          <div className="newbrief">
            <p className="newbrief-sentence">
              {unsavedWork === 'typed'
                ? 'The brief you typed has not been analysed yet, so it will be lost.'
                : 'This project could not be saved on this device, so it will be lost.'}{' '}
              Your saved projects stay in the list.
            </p>
            <div className="newbrief-actions">
              <button
                type="button"
                className="s-btn s-btn-primary"
                onClick={() => {
                  setSheet(null)
                  reset()
                }}
              >
                Start a new brief
              </button>
              <button type="button" className="s-btn s-btn-ghost" onClick={() => setSheet(null)}>
                Keep working
              </button>
            </div>
          </div>
        </Sheet>
      ) : null}

      {sheet === 'brief' && applied ? (
        <Sheet title="Updated brief" onClose={() => setSheet(null)}>
          <UpdatedBrief applied={applied} />
        </Sheet>
      ) : null}
    </div>
  )
}
