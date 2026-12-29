import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import TopNavigation from './components/TopNavigation.jsx'
import WorkflowStepper from './components/WorkflowStepper.jsx'
import RequirementsDrawer from './components/RequirementsDrawer.jsx'
import BriefCard from './components/BriefCard.jsx'
import DependencyGraph from './components/DependencyGraph.jsx'
import RequirementInspector from './components/RequirementInspector.jsx'
import SimulationCommandBar from './components/SimulationCommandBar.jsx'
import RateField from './components/RateField.jsx'
import Sheet from './components/Sheet.jsx'
import Personas from './components/Personas.jsx'
import Scenarios from './components/Scenarios.jsx'
import ExportBrief from './components/ExportBrief.jsx'
import ImpactReport from './components/ImpactReport.jsx'
import UpdatedBrief from './components/UpdatedBrief.jsx'
import Projects from './components/Projects.jsx'
import TeamSimulator from './components/TeamSimulator.jsx'
import VersionNotice from './components/VersionNotice.jsx'
import { attachCloudId, listProjects, projectId, removeProject, saveProject } from './lib/projects.js'
import { cloudSave } from './lib/cloud.js'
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

// A recomputed project replaces the derived half of the analysis and nothing
// else: the engine label, the brief the user pasted and the panels that read
// them stay exactly as they were.
function mergeAnalysis(previous, result) {
  const next = previous ? { ...previous } : {}
  ;['project', 'fingerprint', 'graph', 'effort', 'metrics', 'risks', 'decisions', 'questions', 'suggestions'].forEach(
    (key) => {
      if (result[key] !== undefined) next[key] = result[key]
    },
  )
  return next
}

const inr = (value) => '₹' + Math.round(value).toLocaleString('en-IN')

const DONE_LABEL = 'Your analysis is complete. Pick a requirement to see the evidence behind it.'

export default function App() {
  const [brief, setBrief] = useState('')
  const [analysis, setAnalysis] = useState(null)
  const [analysing, setAnalysing] = useState(false)
  const [analyseError, setAnalyseError] = useState(null)
  const [projects, setProjects] = useState([])
  const [projectsError, setProjectsError] = useState(null)

  const [change, setChange] = useState('')
  // The hourly rate is the owner's to set: 1,200 is only the first number a
  // new project starts from. It is kept per project, keyed by the baseline
  // fingerprint, so two briefs can be priced differently and a reload keeps
  // the number that was typed.
  const DEFAULT_RATE = 1200
  const rateKey = (fingerprint) => (fingerprint ? `briefready-rate:${fingerprint}` : 'briefready-rate')
  const readRate = (fingerprint) => {
    if (typeof window === 'undefined') return DEFAULT_RATE
    try {
      const own = Number(window.localStorage.getItem(rateKey(fingerprint)))
      if (Number.isFinite(own) && own > 0) return own
      const shared = Number(window.localStorage.getItem('briefready-rate'))
      if (Number.isFinite(shared) && shared > 0) return shared
    } catch (error) {
      /* a browser that refuses storage still gets the number on screen */
    }
    return DEFAULT_RATE
  }
  const fingerprintRef = useRef('')
  const updateRate = (value) => {
    setRate(value)
    try {
      window.localStorage.setItem(rateKey(fingerprintRef.current), String(value))
      window.localStorage.setItem('briefready-rate', String(value))
    } catch (error) {
      /* a browser that refuses storage still gets the number on screen */
    }
  }
  const [rate, setRate] = useState(() => readRate(''))
  // A different project brings its own rate back with it.
  useEffect(() => {
    const next = analysis && analysis.fingerprint ? analysis.fingerprint : ''
    if (next === fingerprintRef.current) return
    fingerprintRef.current = next
    setRate(readRate(next))
  }, [analysis])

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
  const [cloudProjectId, setCloudProjectId] = useState(null)
  const [personasOpen, setPersonasOpen] = useState(false)
  const [scenariosOpen, setScenariosOpen] = useState(false)
  // The team simulator: who builds the analysed scope, and when it lands. It
  // reads the project and changes nothing in it.
  const [teamOpen, setTeamOpen] = useState(false)
  const [exportOpen, setExportOpen] = useState(false)
  // The requirements list moved off the page into a drawer the graph opens.
  const [drawerOpen, setDrawerOpen] = useState(false)
  // The inspector can be folded away to give the graph the whole width.
  const [inspectorCollapsed, setInspectorCollapsed] = useState(false)

  const analyseToken = useRef(0)
  const runningRef = useRef(false)
  const briefRef = useRef('')
  // The one server save in flight, so a sheet that opens mid-save waits for it
  // instead of starting a second one.
  const cloudSaveRef = useRef(null)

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

  // The same project goes to the store, because a scenario needs a project id
  // on the server to belong to. One save at a time: a sheet that opens while
  // this is in flight waits on this promise rather than starting another.
  const startCloudSave = useCallback(() => {
    if (!analysis || !analysis.project) return Promise.resolve(null)
    if (!cloudSaveRef.current) {
      cloudSaveRef.current = cloudSave(analysis, briefRef.current)
        .then((saved) => (saved && saved.project_id ? saved.project_id : null))
        .catch(() => null)
        .then((id) => {
          cloudSaveRef.current = null
          if (id) {
            setCloudProjectId(id)
            // Remember which server project this brief became, so the same
            // brief opened tomorrow reads the scenarios kept for it.
            const saved = attachCloudId(projectId(briefRef.current), id)
            if (saved.projects) setProjects(saved.projects)
          }
          return id
        })
    }
    return cloudSaveRef.current
  }, [analysis])

  // A sheet asks for the project id instead of telling the user the project
  // cannot be kept: the save that follows an analysis takes a few seconds, and
  // opening Scenarios inside that window used to read as a dead end.
  const ensureCloudProject = useCallback(async () => {
    if (cloudProjectId) return cloudProjectId
    for (let attempt = 0; attempt < 3; attempt += 1) {
      const id = await startCloudSave()
      if (id) return id
      await new Promise((resolve) => setTimeout(resolve, 900))
    }
    return null
  }, [cloudProjectId, startCloudSave])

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
    startCloudSave()
  }, [analysis, analysing, stage, startCloudSave])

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
      // The fast pass only takes the screen when it read something. An empty
      // pass is not a result: showing it would let the workspace state a
      // conclusion about a set it has not read yet.
      const fastCount = rules && rules.project && rules.project.requirements ? rules.project.requirements.length : 0
      if (fastCount > 0) setAnalysis(rules)

      const ASKING_LINES = [
        'Asking the model',
        'Model is processing',
        "Model is checking your client's requirements",
        "Analyzing your client's brief",
        'Understanding the brief',
      ]

      // With nothing read in the fast pass there is less to wait for: one try
      // at the model, then the plain answer, instead of three long retries.
      const maxAttempt = fastCount === 0 ? 1 : 2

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
          if (attempt < maxAttempt) {
            setStage({ key: 'retry', label: 'Asking the model', detail: 'one more try', startedAt: Date.now() })
            setTimeout(() => ask(attempt + 1), 4000)
            return
          }
          runningRef.current = false
          setAnalysing(false)
          // Nothing came back at all: show the plain empty read rather than a
          // blank screen with a finished status over it.
          if (fastCount === 0 && rules) setAnalysis(rules)
          setStage({
            key: 'done',
            label:
              fastCount === 0
                ? 'Read. Nothing in the text could be read as a requirement.'
                : 'Analysis ready from the rules pass. The model was not available.',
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
        setNotice(
          full.no_readable_requirements
            ? 'Nothing in that text could be read as a requirement.'
            : `Requirements were re-read with ${full.engine.label}.`,
        )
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

  // An alternative approach applied to one requirement. The server does the
  // arithmetic - work items, effort range, dependency links - and hands back the
  // whole analysis again, so every panel on screen reads the same project.
  const applyAlternative = useCallback(async (requirementId, alternative) => {
    if (!analysis) throw new Error('There is no project to change')
    const result = await api.applyAlternative(analysis, requirementId, alternative)
    setAnalysis((prev) => mergeAnalysis(prev, result))
    setNotice(`Approach applied to ${requirementId}. The effort range moved; the earlier approach is kept on the requirement.`)
    return result
  }, [analysis])

  const undoAlternative = useCallback(async (requirementId) => {
    if (!analysis) throw new Error('There is no project to change')
    const result = await api.undoAlternative(analysis, requirementId)
    setAnalysis((prev) => mergeAnalysis(prev, result))
    setNotice(`The earlier approach is back on ${requirementId}.`)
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
    // The opened project is its own project on the server. Keeping the id of
    // the brief that was on screen before would file its scenarios under the
    // wrong project.
    setCloudProjectId(found.cloudId || null)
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
    setDrawerOpen(false)
    // A new brief is a new project on the server: the id from the last one
    // would file its scenarios under the wrong project.
    setCloudProjectId(null)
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
      closeInspector: () => setMobileOpen(false),
      openUpdatedBrief: () => setSheet('brief'),
      closeSheets: () => setSheet(null),
      prepareSimulation: () => {
        const node = document.querySelector('.s-bar')
        if (node && typeof node.scrollIntoView === 'function') {
          node.scrollIntoView({ behavior: 'smooth', block: 'center' })
        }
        setChange((current) => (current.trim() ? current : TOUR_EXAMPLE))
      },
      openScenarios: () => setScenariosOpen(true),
      // The share control lives on the page, behind the Scenarios sheet. The
      // step that points at it closes the sheet first, so the control it asks
      // for is the control that can actually be pressed.
      openExport: () => {
        setSheet(null)
        setScenariosOpen(false)
        setExportOpen(true)
      },
      closeSheets: () => {
        setSheet(null)
        setScenariosOpen(false)
        setExportOpen(false)
      },
    }),
    [],
  )

  const guideState = useMemo(
    () => ({
      hasAnalysis: Boolean(analysis),
      hasSim: Boolean(sim),
      hasApplied: Boolean(applied),
      hasSelection: Boolean(selectedId),
    }),
    [analysis, sim, applied],
  )

  const requirement = analysis && selectedId
    ? analysis.project.requirements.find((req) => req.id === selectedId) || null
    : null

  const emptyRead = Boolean(analysis && analysis.no_readable_requirements)
  const stepActive = applied ? 4 : sim ? 3 : analysis && !emptyRead ? 2 : 0

  const navMeta = analysis
    ? `${analysis.project.brief.length} characters · ${analysis.metrics.total} requirements · baseline ${analysis.fingerprint}`
    : 'No brief yet · paste one to start'

  // The orange action in the navigation goes to the one place a change can be
  // typed. Before an analysis it goes to the brief instead of doing nothing.
  const startSimulate = () => {
    if (!analysis) {
      const input = document.getElementById('brief-input')
      if (input) {
        input.scrollIntoView({ behavior: 'smooth', block: 'center' })
        input.focus()
      }
      return
    }
    const bar = document.querySelector('.s-bar')
    if (bar) bar.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
    const input = document.getElementById('change-input')
    if (input) setTimeout(() => input.focus(), 140)
  }

  const chipLabel = sim ? (applied ? 'Applied change' : 'Impact report') : selectedId ? `Requirement ${selectedId}` : ''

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

      <VersionNotice />

      <TopNavigation
        title={analysis ? analysis.project.title : ''}
        meta={navMeta}
        fingerprint={analysis ? analysis.fingerprint : ''}
        hasRun={Boolean(analysis)}
        projectCount={projects.length}
        projects={projects}
        onOpenProject={openProject}
        onProjects={() => setSheet('projects')}
        onNewBrief={newBrief}
        onPersonas={() => setPersonasOpen(true)}
        onScenarios={() => setScenariosOpen(true)}
        onTeam={() => setTeamOpen(true)}
        onShare={() => setExportOpen(true)}
        onSimulate={startSimulate}
        sim={sim}
        applied={applied}
        onOpenReport={() => setSheet('report')}
        onOpenBrief={() => setSheet('brief')}
      />

      <WorkflowStepper active={stepActive} />

      <div className="s-body" data-inspector={inspectorCollapsed ? 'collapsed' : 'open'}>
        <main className="s-stage">
          {emptyRead ? (
            <div className="s-compose">
              <div className="s-compose-inner">
                <section className="section" aria-labelledby="empty-read-heading" data-tour="empty-read">
                  <div className="section-head">
                    <div>
                      <div className="eyebrow">Nothing to read</div>
                      <h2 className="h-section" id="empty-read-heading">
                        This text has no requirements I can read
                      </h2>
                      <p className="section-desc">{analysis.read_note}</p>
                    </div>
                  </div>
                  <div className="section-body">
                    {analysis.project.requirements.length ? (
                      <ul className="s-proposals" aria-label="Proposed requirements, not quoted from the brief">
                        {analysis.project.requirements.map((req) => (
                          <li key={req.id}>
                            <span className="s-proposal-tag">Proposal</span>
                            <span className="s-proposal-title">{req.title}</span>
                            <span className="s-proposal-cat">{req.category}</span>
                            <span className="s-proposal-note">Not in the brief</span>
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p className="helper">
                        There was nothing to propose either. Paste the brief your client sent, even a rough
                        paragraph is enough.
                      </p>
                    )}
                    <div className="field-foot">
                      <button type="button" className="btn btn-ghost btn-sm" onClick={reset}>
                        Paste a different brief
                      </button>
                    </div>
                  </div>
                </section>
              </div>
            </div>
          ) : analysis ? (
            <>
              <section className="s-workspace">
                {/*
                  On a phone the right rail is not on screen, so the hours and
                  what they cost at the owner's rate are shown side by side
                  under the graph header: the number and its cost read as one
                  thing. Same figures, same wording as the panel on a desktop.
                */}
                <div className="s-phone-cost" data-tour="phone-cost">
                  <div className="s-phone-cost-cell">
                    <span className="s-phone-cost-label">Illustrative effort</span>
                    <span className="s-phone-cost-value">
                      {analysis.effort.low}–{analysis.effort.high} h
                    </span>
                  </div>
                  <div className="s-phone-cost-cell">
                    <span className="s-phone-cost-label">Cost at your rate</span>
                    <span className="s-phone-cost-value">
                      {inr(analysis.effort.low * rate)}–{inr(analysis.effort.high * rate)}
                    </span>
                  </div>
                  <span className="s-phone-cost-note">
                    <RateField rate={rate} onRate={updateRate} className="s-phone-rate" hintClass="s-phone-rate-note" />
                    <span className="s-phone-cost-hint">hours × your rate</span>
                  </span>
                </div>

                <div className="s-canvas" data-tour="graph">
                  <DependencyGraph
                    bare
                    graph={canvasGraph}
                    effort={analysis.effort}
                    affectedIds={affectedIds}
                    newIds={newIds}
                    externalSelected={selectedId}
                    onSelect={setSelectedId}
                    onOpenDrawer={() => setDrawerOpen((value) => !value)}
                    drawerOpen={drawerOpen}
                    inspectorCollapsed={inspectorCollapsed}
                    onReopenInspector={() => {
                      setInspectorCollapsed(false)
                      setMobileOpen(true)
                    }}
                    reopenLabel={chipLabel}
                  />
                </div>

                <RequirementsDrawer
                  open={drawerOpen}
                  onClose={() => setDrawerOpen(false)}
                  requirements={analysis.project.requirements}
                  selectedId={selectedId}
                  onSelect={setSelectedId}
                  title={analysis.project.title}
                />
              </section>

              <SimulationCommandBar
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

        <RequirementInspector
          analysis={analysis}
          requirement={requirement}
          titles={titles}
          decisions={analysis ? analysis.decisions || [] : []}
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
          collapsed={inspectorCollapsed}
          onToggleCollapse={() => setInspectorCollapsed((value) => !value)}
          onSimulateChange={startSimulate}
          projectId={cloudProjectId}
          ensureProject={ensureCloudProject}
          baselineFingerprint={analysis ? analysis.fingerprint : ''}
          onSavedScenario={(name) => setNotice(`Saved as scenario "${name}". It is in Scenarios.`)}
          rate={rate}
          onRate={updateRate}
          previousBaseline={previousBaseline}
          onApplyAlternative={applyAlternative}
          onUndoAlternative={undoAlternative}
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
            baselineCount={analysis ? analysis.metrics.total : null}
          />
        </Sheet>
      ) : null}

      {personasOpen && analysis ? (
        <Sheet title="Four reviewers" onClose={() => setPersonasOpen(false)}>
          <Personas analysis={analysis} />
        </Sheet>
      ) : null}

      {teamOpen && analysis ? (
        <Sheet title="Team simulator" onClose={() => setTeamOpen(false)}>
          <div data-tour="team-simulator">
            <TeamSimulator analysis={analysis} onNotice={setNotice} />
          </div>
        </Sheet>
      ) : null}

      {scenariosOpen ? (
        <Sheet title="Scenarios" onClose={() => setScenariosOpen(false)}>
          <div data-tour="scenarios-sheet">
          <Scenarios
            analysis={analysis}
            projectId={cloudProjectId}
            ensureProject={ensureCloudProject}
            sim={sim}
            rate={rate}
            baselineFingerprint={analysis ? analysis.fingerprint : ''}
            onPromote={(result) => {
              setScenariosOpen(false)
              if (result && result.analysis) {
                setAnalysis(result.analysis)
                setNotice('Scenario applied to the working project.')
              }
            }}
            onClose={() => setScenariosOpen(false)}
          />
          </div>
        </Sheet>
      ) : null}

      {exportOpen && analysis ? (
        <Sheet title="Share or export the brief" onClose={() => setExportOpen(false)}>
          <div data-tour="export-sheet">
            <ExportBrief analysis={analysis} project={analysis.project} rate={rate} onClose={() => setExportOpen(false)} />
          </div>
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
