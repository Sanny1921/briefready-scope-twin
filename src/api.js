import { RequestError, requestJson } from './lib/request.js'

const BASE = import.meta.env.VITE_API_BASE || ''

// How long a call may take before it is stopped. The analyse chain runs three
// steps and a model call, so it gets the most room; the rest are quick.
const TIMEOUTS = {
  '/api/analyze': 75000,
  '/api/simulate': 30000,
  '/api/apply': 30000,
  '/api/health': 10000,
  // The model is asked with the whole project in front of it, and the provider
  // chain is allowed thirty seconds before it gives up. This is the screen's
  // own ceiling on that, a little above it, so the server's sentence wins.
  '/api/alternatives': 40000,
  // Removing something answers in two halves: the rebuild is immediate, the
  // replacements are a model call with the same ceiling the alternatives get.
  '/api/scenarios': 45000,
  // Scheduling is arithmetic over the work items: no model, no waiting.
  '/api/team': 25000,
}

function fail(code, message) {
  const error = new Error(message)
  error.code = code
  error.kind = code
  return error
}

const isRange = (value) => Boolean(value) && typeof value.low === 'number' && typeof value.high === 'number'

// Every field the panel draws with, checked once here so a half-filled answer is
// a sentence with Try again instead of a render that throws three steps later.
function usableApproach(item) {
  return (
    Boolean(item) &&
    typeof item === 'object' &&
    Boolean(item.name) &&
    isRange(item.effort) &&
    isRange(item.delta)
  )
}

function usableAlternatives(payload) {
  if (!payload || !Array.isArray(payload.alternatives) || !payload.alternatives.length) return false
  if (!payload.current || !payload.current.name || !isRange(payload.current.effort)) return false
  return payload.alternatives.every(usableApproach)
}

async function call(path, options) {
  const payload = await requestJson(`${BASE}${path}`, {
    ...options,
    deadlineMs: TIMEOUTS[path] || 30000,
  })
  if (!payload || typeof payload !== 'object') throw fail('shape', 'The service returned an empty response')
  return payload
}

async function post(path, body) {
  const payload = await call(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
  // A response that arrives but cannot be used is a failure of its own kind: it
  // is caught here, in words the screen can explain, instead of crashing a
  // render three steps later.
  if (path === '/api/analyze') {
    const usable = payload.project || payload.requirements
    if (!usable) throw fail('shape', 'The analysis response was not usable')
  }
  if (path === '/api/simulate') {
    if (!payload.twin || !payload.impact) throw fail('shape', 'The simulation response was not usable')
  }
  if (path === '/api/apply') {
    if (!payload.project || !payload.brief) throw fail('shape', 'The applied response was not usable')
  }
  if (path === '/api/advisor') {
    if (!payload.necessity || !payload.criticality || !payload.consequences) {
      throw fail('shape', 'The plan check response was not usable')
    }
  }
  if (path === '/api/scenarios' && /impact|replace|apply/.test(String(payload.action || ''))) {
    if (payload.change) {
      // An apply: the project with the removal written in, and the scenario the
      // sheet keeps. Both have to be there or there is nothing to save.
      if (!payload.project || !payload.fingerprint || !payload.scenario) {
        throw fail('shape', 'The removal response was not usable')
      }
    } else if (payload.impact) {
      if (!payload.impact.effort || !payload.impact.plan || !Array.isArray(payload.impact.cannot_know)) {
        throw fail('shape', 'What this removal would cause was not usable')
      }
    } else if (Array.isArray(payload.replacements)) {
      if (!payload.replacements.length) throw fail('shape', 'No replacements came back')
    } else {
      throw fail('shape', 'The removal response was not usable')
    }
  }
  if (path === '/api/team') {
    if (Array.isArray(payload.rows)) {
      if (!payload.rows.length) throw fail('shape', 'No team configuration could be scheduled')
    } else if (Array.isArray(payload.configurations)) {
      if (!payload.configurations.length) throw fail('shape', 'The ready-made teams did not come back')
    } else if (!payload.schedule || !payload.team || !payload.scope) {
      throw fail('shape', 'The team schedule was not usable')
    }
  }
  if (path === '/api/alternatives') {
    if (payload.change) {
      // An apply or an undo: the screen replaces the project with this one.
      if (!payload.project || !payload.fingerprint || !payload.effort) {
        throw fail('shape', 'The applied response was not usable')
      }
    } else if (!usableAlternatives(payload)) {
      // A proposal with no alternatives, or with an approach this screen cannot
      // draw, is a failure it can word, not an object it renders from.
      throw fail('shape', 'The alternatives response was not usable')
    }
  }
  return payload
}

// The team simulator sends the project's requirements and the server rebuilds
// the effort lines from them, so the hours in the schedule are the hours in the
// effort panel - not a second copy that can drift.
function scopeFor(analysis) {
  const requirements = (analysis && analysis.project && analysis.project.requirements) || []
  return requirements.map((req) => ({
    id: req.id,
    title: req.title,
    category: req.category,
    status: req.status,
    depends_on: req.depends_on || [],
    work_items: (req.work_items || []).map((item) => ({ key: item.key, label: item.label, hours: item.hours })),
  }))
}

export const api = {
  analyse: (brief, options = {}) => post('/api/analyze', { brief, fast: Boolean(options.fast) }),
  stage: (brief, mode, extra = {}) => post('/api/analyze', { brief, mode, ...extra }),
  plan: async () => call('/api/models', {}),
  simulate: (project, change) => post('/api/simulate', { project, change }),
  apply: (twin) => post('/api/apply', { twin }),
  // Alternative approaches for one requirement. The first call only reads;
  // apply and undo are the two that change the project, and each runs only when
  // a person presses the control that names it.
  advisor: (analysis, requirementId) => post('/api/advisor', { analysis, requirement_id: requirementId }),
  alternatives: (analysis, requirementId) => post('/api/alternatives', { analysis, requirement_id: requirementId }),
  applyAlternative: (analysis, requirementId, alternative) =>
    post('/api/alternatives', { analysis, requirement_id: requirementId, action: 'apply', alternative }),
  undoAlternative: (analysis, requirementId) =>
    post('/api/alternatives', { analysis, requirement_id: requirementId, action: 'undo' }),
  // Taking something out of the scope. The first two only read: one is the
  // arithmetic on the plan, the other is the model saying what could take the
  // item's place. The third builds the project and the scenario, and still
  // changes nothing the person is looking at.
  removeImpact: (analysis, item, rate, replacement) =>
    post('/api/scenarios', { action: 'impact', analysis, item, rate, replacement }),
  removeReplacements: (analysis, item, impact) =>
    post('/api/scenarios', { action: 'replace', analysis, item, impact }),
  removeApply: (analysis, item, replacement, rate, name) =>
    post('/api/scenarios', { action: 'apply', analysis, item, replacement, rate, name }),
  // The team simulator: the ready-made teams for this scope, one schedule for
  // the team on screen, or the same scope across several teams.
  teamPresets: (analysis, startDate) =>
    post('/api/team', { action: 'team-presets', requirements: scopeFor(analysis), start_date: startDate }),
  teamPlan: (analysis, team, startDate, away) =>
    post('/api/team', {
      action: 'team-plan',
      requirements: scopeFor(analysis),
      team,
      start_date: startDate,
      away: away || null,
    }),
  teamCompare: (analysis, configurations, startDate) =>
    post('/api/team', { action: 'team-compare', requirements: scopeFor(analysis), configurations, start_date: startDate }),
  health: async () => call('/api/health', {}),
}

export const EXAMPLE_BRIEF = [
  'We run a small bakery in Pune and we need a website.',
  'Customers should be able to see our cakes and pastries, add them to a basket and place an order for pickup.',
  'People should be able to make an account and see their past orders.',
  'We want a search box that feels fast and modern, though we can decide how it should work later.',
  'We also want a page about the bakery and a contact form.',
  'Please share a timeline and a price.',
].join('\n')
export const EXAMPLE_CHANGE = 'Include subscription payments with recurring billing.'

// The Scope Twin opens with a real requirement already in the field, so a
// judge can tap Simulate impact without inventing one. It is ordinary text in
// the input: clearing it and typing something else replaces it entirely.
export const DEFAULT_CHANGE = 'Customers should be able to pay online before pickup'
