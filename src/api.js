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
