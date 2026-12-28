// The server store, when the deployment has one.
//
// The app keeps working with no server at all: everything still lands in this
// browser's storage. When a store is configured, the same project is also
// saved on the server, so a scenario survives a refresh, another device and a
// cleared cache. A missing store is not an error the user has to see: the
// Projects panel simply shows what is local.

import { RequestError, requestJson } from './request.js'

const OWNER_KEY = 'briefready:owner:v1'

export function ownerToken() {
  if (typeof window === 'undefined' || !window.localStorage) return ''
  let token = window.localStorage.getItem(OWNER_KEY)
  if (!token) {
    const bytes = new Uint8Array(16)
    if (window.crypto && window.crypto.getRandomValues) window.crypto.getRandomValues(bytes)
    token = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('') || String(Date.now())
    window.localStorage.setItem(OWNER_KEY, token)
  }
  return token
}

async function post(path, body, deadlineMs = 12000) {
  // Every store call has a deadline and reports its own failure. It used to
  // swallow the error and hand back null or an empty list, which made a failed
  // load look like an empty result: "no scenarios" is not the same answer as
  // "the store did not answer".
  return requestJson(path, { body, deadlineMs })
}

// Best effort: the project save that runs after an analysis must not interrupt
// the screen, so this one keeps its null-on-failure shape. Anything a person
// pressed uses the throwing functions below.
export async function cloudSave(analysis, brief) {
  const token = ownerToken()
  if (!token || !analysis || !analysis.project) return null
  return post('/api/projects', {
    action: 'save',
    owner_token: token,
    analysis: { ...analysis, project: { ...analysis.project, brief: brief || analysis.project.brief } },
  })
}

export async function cloudList() {
  const token = ownerToken()
  if (!token) return []
  const data = await post('/api/projects', { action: 'list', owner_token: token })
  if (!Array.isArray(data.projects)) throw new RequestError('The store returned no list of projects', { kind: 'shape' })
  return data.projects
}

export async function cloudGet(projectId) {
  const data = await post('/api/projects', { action: 'get', project_id: projectId })
  if (!data || !data.project) throw new RequestError('That project could not be opened', { kind: 'shape' })
  return data.project
}

export async function cloudSaveScenario({ projectId, name, changeText, snapshot, impact, baselineFingerprint }) {
  if (!projectId) throw new RequestError('This project is not on the server yet, so a scenario cannot be kept', { kind: 'shape' })
  return post('/api/scenarios', {
    action: 'save',
    project_id: projectId,
    name,
    change_text: changeText,
    snapshot,
    impact,
    baseline_fingerprint: baselineFingerprint,
  })
}

export async function cloudScenarios(projectId) {
  if (!projectId) return []
  const data = await post('/api/scenarios', { action: 'list', project_id: projectId })
  if (!Array.isArray(data.scenarios)) throw new RequestError('The store returned no list of scenarios', { kind: 'shape' })
  return data.scenarios
}

export async function cloudCompare(scenarioIds, rate) {
  const data = await post('/api/compare', { scenario_ids: scenarioIds, rate: rate || null })
  return { rows: Array.isArray(data.rows) ? data.rows : [], recommended: data.recommended || null }
}
