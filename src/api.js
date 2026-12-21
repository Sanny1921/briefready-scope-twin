const BASE = import.meta.env.VITE_API_BASE || ''

async function post(path, body) {
  let response
  try {
    response = await fetch(`${BASE}${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })
  } catch (networkError) {
    throw new Error('Could not reach the BriefReady service. Check your connection and try again.')
  }

  let payload = null
  try {
    payload = await response.json()
  } catch (parseError) {
    payload = null
  }

  if (!response.ok) {
    const message = (payload && payload.error) || `Request failed (${response.status})`
    throw new Error(message)
  }
  if (!payload) {
    throw new Error('The service returned an empty response.')
  }
  return payload
}

export const api = {
  analyse: (brief, options = {}) => post('/api/analyze', { brief, fast: Boolean(options.fast) }),
  stage: (brief, mode, extra = {}) => post('/api/analyze', { brief, mode, ...extra }),
  plan: async () => {
    const response = await fetch(`${BASE}/api/models`)
    if (!response.ok) throw new Error('plan unavailable')
    return response.json()
  },
  simulate: (project, change) => post('/api/simulate', { project, change }),
  apply: (twin) => post('/api/apply', { twin }),
  health: async () => {
    const response = await fetch(`${BASE}/api/health`)
    if (!response.ok) throw new Error('health check failed')
    return response.json()
  },
}

export const EXAMPLE_BRIEF =
  'E-commerce website with user authentication, product listings, shopping cart and checkout.'
export const EXAMPLE_CHANGE = 'Include subscription payments with recurring billing.'
