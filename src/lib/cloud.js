// The server store, when the deployment has one.
//
// The app keeps working with no server at all: everything still lands in this
// browser's storage. When a store is configured, the same project is also
// saved on the server, so a scenario survives a refresh, another device and a
// cleared cache. A missing store is not an error the user has to see: the
// Projects panel simply shows what is local.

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

async function post(path, body) {
  // A request that never settles is worse than one that fails: the screen sits
  // on a loading line with no way out. Twenty seconds is longer than any of
  // these calls takes, and short enough that a person still waits for it.
  const control = typeof AbortController === 'function' ? new AbortController() : null
  const timer = control ? setTimeout(() => control.abort(), 20000) : null
  let response
  try {
    response = await fetch(path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: control ? control.signal : undefined,
    })
  } catch (error) {
    if (error && error.name === 'AbortError') throw new Error('The server did not answer in time.')
    throw error
  } finally {
    if (timer) clearTimeout(timer)
  }
  const data = await response.json().catch(() => ({}))
  if (!response.ok) throw new Error(data.error || `HTTP ${response.status}`)
  return data
}

export async function cloudSave(analysis, brief) {
  const token = ownerToken()
  if (!token || !analysis || !analysis.project) return null
  try {
    return await post('/api/projects', {
      action: 'save',
      owner_token: token,
      analysis: { ...analysis, project: { ...analysis.project, brief: brief || analysis.project.brief } },
    })
  } catch (error) {
    return null
  }
}

export async function cloudList() {
  const token = ownerToken()
  if (!token) return []
  try {
    const data = await post('/api/projects', { action: 'list', owner_token: token })
    return Array.isArray(data.projects) ? data.projects : []
  } catch (error) {
    return []
  }
}

export async function cloudGet(projectId) {
  try {
    const data = await post('/api/projects', { action: 'get', project_id: projectId })
    return data && data.project ? data.project : null
  } catch (error) {
    return null
  }
}

export async function cloudSaveScenario({ projectId, name, changeText, snapshot, impact, baselineFingerprint }) {
  if (!projectId) return null
  try {
    return await post('/api/scenarios', {
      action: 'save',
      project_id: projectId,
      name,
      change_text: changeText,
      snapshot,
      impact,
      baseline_fingerprint: baselineFingerprint,
    })
  } catch (error) {
    return null
  }
}

export async function cloudScenarios(projectId) {
  if (!projectId) return []
  try {
    const data = await post('/api/scenarios', { action: 'list', project_id: projectId })
    return Array.isArray(data.scenarios) ? data.scenarios : []
  } catch (error) {
    return []
  }
}

export async function cloudCompare(scenarioIds, rate) {
  try {
    const data = await post('/api/compare', { scenario_ids: scenarioIds, rate: rate || null })
    return { rows: Array.isArray(data.rows) ? data.rows : [], recommended: data.recommended || null }
  } catch (error) {
    return []
  }
}
