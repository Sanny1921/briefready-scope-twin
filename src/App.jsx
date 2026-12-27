import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import Header from './components/Header.jsx'
import AppRail from './components/AppRail.jsx'
import BriefCard from './components/BriefCard.jsx'
import DependencyGraph from './components/DependencyGraph.jsx'
import Inspector from './components/Inspector.jsx'
import ScopeTwin from './components/ScopeTwin.jsx'
import Personas from './components/Personas.jsx'
import Sheet from './components/Sheet.jsx'
import ImpactReport from './components/ImpactReport.jsx'
import UpdatedBrief from './components/UpdatedBrief.jsx'
import Projects from './components/Projects.jsx'
import Scenarios from './components/Scenarios.jsx'
import ExportBrief from './components/ExportBrief.jsx'
import { listProjects, projectId, removeProject, saveProject } from './lib/projects.js'
import { cloudGet, cloudList, cloudSave, cloudSaveScenario } from './lib/cloud.js'
import { api, EXAMPLE_BRIEF } from './api'
import { describe, logFailure } from './lib/failures'
import { TourProvider } from './guide/TourContext.jsx'
import TourRoot from './guide/TourRoot.jsx'

// The example the walkthrough offers at the simulate step. It only ever fills
// the field; the user still presses the button.
const TOUR_EXAMPLE = 'Add subscription-based payments to the existing e-commerce platform.'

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
  const [exportOpen, setExportOpen] = useState(false)
  // The baseline that Apply replaced, kept for this session so the rail can
  // show what the project looked like before the change.
  const [previousBaseline, setPreviousBaseline] = useState(null)
  const [applying, setApplying] = useState(false)
  const [notice, setNotice] = useState(null)
  const [stage, setStage] = useState(null)
  const [selectedId, setSelectedId] = useState(null)
  const [advisorOpen, setAdvisorOpen] = useState(false)
  const [sheet, setSheet] = useState(null)
  const [mobileOpen, setMobileOpen] = useState(false)
  const [personasOpen, setPersonasOpen] = useState(false)
  const [scenariosOpen, setScenariosOpen] = useState(false)
  const [cloudProjectId, setCloudProjectId] = useState(null)
  const [savingScenario, setSavingScenario] = useState(false)
  const [savedScenario, setSavedScenario] = useState(null)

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
    // The server list, when there is one, is merged in behind the local list.
    // A project saved on this device and on the server appears once, by
    // fingerprint; a project saved only on the server still appears.
    cloudList().then((remote) => {
      if (!remote.length) return
      const seen = new Set(result.projects.map((item) => item.fingerprint))
      const extra = remote
        .filter((item) => item.fingerprint && !seen.has(item.fingerprint))
        .map((item) => ({
          id: 'cloud:' + item.id,
          cloudId: item.id,
          fingerprint: item.fingerprint,
          savedAt: item.updated_at,
          brief: '',
          analysis: null,
          summary: {
            title: item.title,
            count: item.requirements,
            low: item.effort_low || 0,
            high: item.effort_high || 0,
            confirmed: item.confirmed || 0,
            unclear: item.unclear || 0,
            missing: item.missing || 0,
            fingerprint: item.fingerprint,
          },
        }))
      if (extra.length) setProjects([...result.projects, ...extra])
    })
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
    cloudSave(analysis, briefRef.current).then((saved) => {
      if (saved && saved.project_id) setCloudProjectId(saved.project_id)
    })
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

  // Keeping the change is separate from applying it: a simulation the client is
  // not ready for is still worth keeping, and it can be applied later from
  // Scenarios. Discarding the simulation does not remove the saved scenario.
  const saveScenarioFromResult = useCallback(async () => {
    if (!sim || !sim.twin || !sim.impact) return
    if (!cloudProjectId) {
      setNotice('This project is not saved on the server yet, so a scenario cannot be kept.')
      return
    }
    const title = (sim.impact.requested_requirement && sim.impact.requested_requirement.title) || change.trim()
    const name = (title || 'Simulated change').slice(0, 80)
    setSavingScenario(true)
    try {
      const saved = await cloudSaveScenario({
        projectId: cloudProjectId,
        name,
        changeText: title || name,
        snapshot: sim.twin,
        impact: sim.impact,
        baselineFingerprint: analysis ? analysis.fingerprint : '',
      })
      if (!saved) {
        setNotice('That scenario could not be saved. The store may be unavailable.')
      } else {
        setSavedScenario(name)
        setNotice(`Saved as scenario "${name}". It is in Scenarios; applying it is still your call.`)
      }
    } finally {
      setSavingScenario(false)
    }
  }, [sim, cloudProjectId, change, analysis])

  const openProject = useCallback(async (id) => {
    const found = projects.find((item) => item.id === id)
    if (found && found.cloudId && !found.analysis) {
      const remote = await cloudGet(found.cloudId)
      if (!remote || !remote.project) {
        setNotice('That project could not be opened from the server.')
        return
      }
      analyseToken.current += 1
      runningRef.current = false
      setAnalysis(remote.project)
      setBrief(remote.project.project.brief || '')
      briefRef.current = remote.project.project.brief || ''
      setStage({ key: 'done', label: DONE_LABEL, done: true, tone: 'done' })
      setSim(null)
      setApplied(null)
      setSimError(null)
      setAnalyseError(null)
      setSelectedId(null)
      setSheet(null)
      setNotice('Opened from the server.')
      return
    }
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

  // What the walkthrough may do in the app on its own: open or close a panel,
  // put the example in the change field, and scroll to the section it is
  // talking about. It never runs an analysis, a simulation or an apply.
  const guideNav = useMemo(
    () => ({
      openInspector: () => setMobileOpen(true),
      openAdvisor: () => {
        const list = (analysis && analysis.project && analysis.project.requirements) || []
        const pick = list.find((item) => /auth|account|sign in|login/i.test(item.title || '')) || list[0]
        if (pick) setSelectedId(pick.id)
        setMobileOpen(true)
      },
      closeInspector: () => setMobileOpen(false),
      openPersonas: () => setPersonasOpen(true),
      closePersonas: () => setPersonasOpen(false),
      openUpdatedBrief: () => setSheet('brief'),
      closeSheets: () => setSheet(null),
      prepareSimulation: () => {
        const node = document.querySelector('.s-bar')
        if (node && typeof node.scrollIntoView === 'function') {
          node.scrollIntoView({ behavior: 'smooth', block: 'center' })
        }
        setChange((current) => (current.trim() ? current : TOUR_EXAMPLE))
      },
    }),
    [analysis],
  )

  const guideState = useMemo(
    () => ({
      hasBrief: Boolean(brief && brief.trim()),
      hasAnalysis: Boolean(analysis),
      hasAdvisor: advisorOpen,
      hasSim: Boolean(sim),
      hasApplied: Boolean(applied),
    }),
    [brief, analysis, advisorOpen, sim, applied],
  )

  const requirement = analysis && selectedId
    ? analysis.project.requirements.find((req) => req.id === selectedId) || null
    : null

  return (
    <TourProvider state={guideState} nav={guideNav}>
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
        onPersonas={() => setPersonasOpen(true)}
        onScenarios={() => setScenariosOpen(true)}
        onExport={() => setExportOpen(true)}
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
        />

        <main className="s-stage">
          {analysis ? (
            <>
              <div className="s-stage-head" data-tour="stage-head">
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
              <div className="s-canvas" data-tour="graph">
                <DependencyGraph
                  bare
                  graph={canvasGraph}
                  affectedIds={affectedIds}
                  newIds={newIds}
                  externalSelected={selectedId}
                  onSelect={setSelectedId}
                />
              </div>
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
          onAdvisorChange={setAdvisorOpen}
          analysis={analysis}
          requirement={requirement}
          titles={titles}
          sim={sim}
          applied={applied}
          applying={applying}
          onApply={apply}
          onDiscard={discard}
          onSaveScenario={sim ? saveScenarioFromResult : null}
          savingScenario={savingScenario}
          savedScenario={savedScenario}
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
            projectId={cloudProjectId}
            baselineFingerprint={analysis ? analysis.fingerprint : ''}
            onSaved={(name) => setNotice(`Saved as scenario "${name}". It is in Scenarios.`)}
          />
        </Sheet>
      ) : null}

      {personasOpen && analysis ? (
        <Sheet title="Four reviewers" onClose={() => setPersonasOpen(false)}>
          <Personas analysis={analysis} />
        </Sheet>
      ) : null}


      {scenariosOpen ? (
        <Sheet title="Scenarios" onClose={() => setScenariosOpen(false)}>
          <Scenarios
            projectId={cloudProjectId}
            sim={sim}
            rate={rate}
            baselineFingerprint={analysis ? analysis.fingerprint : ''}
            onPromote={(result) => {
              setScenariosOpen(false)
              // The store hands back the project it just wrote. Showing that is
              // what keeps the header honest the moment the promote lands,
              // instead of leaving the previous baseline on screen.
              if (result && result.analysis) {
                analyseToken.current += 1
                runningRef.current = false
                setAnalysis(result.analysis)
                const text = result.analysis.project.brief || brief
                setBrief(text)
                briefRef.current = text
                setStage({ key: 'done', label: DONE_LABEL, done: true, tone: 'done' })
                setSim(null)
                setApplied(null)
                setSimError(null)
                setAnalyseError(null)
                setSelectedId(null)
                setNotice('Scenario promoted. The project now carries the new baseline.')
                return
              }
              setNotice('Scenario promoted. Reopen the brief to work from the new baseline.')
            }}
            onClose={() => setScenariosOpen(false)}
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

      {exportOpen ? (
        <Sheet title="Exported brief" onClose={() => setExportOpen(false)}>
          <ExportBrief
            analysis={analysis}
            project={applied && applied.project ? applied.project : analysis ? analysis.project : null}
            baseline={applied ? analysis.project.requirements : null}
            changeText={change}
            onClose={() => setExportOpen(false)}
          />
        </Sheet>
      ) : null}

      {sheet === 'brief' && applied ? (
        <Sheet title="Updated brief" onClose={() => setSheet(null)}>
          <div data-tour="brief-document">
            <UpdatedBrief applied={applied} />
          </div>
        </Sheet>
      ) : null}
    </div>
    <TourRoot />
    </TourProvider>
  )
}
