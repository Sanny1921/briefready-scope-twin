const BASE = import.meta.env.VITE_API_BASE || ''

// How long a call may take before it is stopped. The analyse chain runs three
// steps and a model call, so it gets the most room; the rest are quick.
const TIMEOUTS = { '/api/analyze': 75000, '/api/simulate': 30000, '/api/apply': 30000, '/api/health': 10000 }

function fail(code, message) {
  const error = new Error(message)
  error.code = code
  return error
}

async function call(path, options) {
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null
  const limit = TIMEOUTS[path] || 30000
  const timer = controller ? setTimeout(() => controller.abort(), limit) : null
  let response
  try {
    response = await fetch(`${BASE}${path}`, { ...options, signal: controller ? controller.signal : undefined })
  } catch (error) {
    if (error && (error.name === 'AbortError' || error.code === 20)) {
      throw fail('timeout', 'The request took too long')
    }
    throw fail('network', 'The request could not be sent')
  } finally {
    if (timer) clearTimeout(timer)
  }

  let payload = null
  try {
    payload = await response.json()
  } catch (parseError) {
    payload = null
  }

  if (!response.ok) {
    const message = (payload && payload.error) || ''
    throw fail('server', message || 'The service could not complete this request')
  }
  if (!payload || typeof payload !== 'object') {
    throw fail('shape', 'The service returned an empty response')
  }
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
  return payload
}

export const api = {
  analyse: (brief, options = {}) => post('/api/analyze', { brief, fast: Boolean(options.fast) }),
  stage: (brief, mode, extra = {}) => post('/api/analyze', { brief, mode, ...extra }),
  plan: async () => call('/api/models', {}),
  simulate: (project, change) => post('/api/simulate', { project, change }),
  apply: (twin) => post('/api/apply', { twin }),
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
