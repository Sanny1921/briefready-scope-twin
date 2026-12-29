// Saved projects, kept on this device. Every analysed brief lands here without
// the user pressing anything, and the list works with no account and no server.

const KEY = 'briefready:projects:v1'
const LIMIT = 20

function hash(text) {
  let value = 5381
  for (let i = 0; i < text.length; i += 1) {
    value = ((value << 5) + value + text.charCodeAt(i)) | 0
  }
  return Math.abs(value).toString(36)
}

export function projectId(brief) {
  return 'p' + hash(String(brief || '').slice(0, 4000))
}

export function listProjects() {
  if (typeof window === 'undefined' || !window.localStorage) {
    return { ok: false, projects: [], error: new Error('storage unavailable') }
  }
  try {
    const raw = window.localStorage.getItem(KEY)
    if (!raw) return { ok: true, projects: [] }
    const parsed = JSON.parse(raw)
    if (!Array.isArray(parsed)) return { ok: true, projects: [] }
    const projects = parsed.filter((item) => item && item.id && item.analysis && item.analysis.project)
    projects.sort((a, b) => String(b.savedAt).localeCompare(String(a.savedAt)))
    return { ok: true, projects }
  } catch (error) {
    return { ok: false, projects: [], error }
  }
}

export function summarise(analysis, brief) {
  const text = String(brief || analysis?.project?.brief || '').trim()
  const firstSentence = text.split(/(?<=[.!?])\s/)[0] || text
  const summary = firstSentence.length > 110 ? firstSentence.slice(0, 107).trimEnd() + '…' : firstSentence
  return {
    title: analysis?.project?.title || 'Untitled project',
    summary,
    count: analysis?.metrics?.total ?? analysis?.project?.requirements?.length ?? 0,
    low: analysis?.effort?.low ?? 0,
    high: analysis?.effort?.high ?? 0,
    confirmed: analysis?.metrics?.confirmed ?? 0,
    unclear: analysis?.metrics?.unclear ?? 0,
    missing: analysis?.metrics?.missing ?? 0,
    fingerprint: analysis?.fingerprint || '',
  }
}

export function saveProject(analysis, brief) {
  if (!analysis || !analysis.project) return listProjects()
  const existing = listProjects()
  if (!existing.ok) return existing
  const id = projectId(brief || analysis.project.brief)
  // Reopening or reloading a project must not restamp the day it was analysed.
  const previous = existing.projects.find((item) => item.id === id)
  const entry = {
    id,
    savedAt: previous ? previous.savedAt : new Date().toISOString(),
    brief: brief || analysis.project.brief || '',
    analysis,
    // The id the store gave this project, carried across saves. Without it a
    // reopened project cannot find the scenarios kept for it: the sheet would
    // read an id that belongs to nothing.
    cloudId: (previous && previous.cloudId) || null,
  }
  const others = existing.projects.filter((item) => item.id !== id)
  const projects = [entry, ...others].slice(0, LIMIT)
  try {
    window.localStorage.setItem(KEY, JSON.stringify(projects))
    return { ok: true, projects }
  } catch (error) {
    return { ok: false, projects: existing.projects, error }
  }
}

// The server keeps the project under its own id. The local record remembers it
// so a project opened tomorrow reads the same scenarios it kept today.
export function attachCloudId(localId, cloudId) {
  if (!localId || !cloudId) return listProjects()
  const existing = listProjects()
  if (!existing.ok) return existing
  const projects = existing.projects.map((item) => (item.id === localId ? { ...item, cloudId } : item))
  try {
    window.localStorage.setItem(KEY, JSON.stringify(projects))
    return { ok: true, projects }
  } catch (error) {
    return { ok: false, projects: existing.projects, error }
  }
}

export function removeProject(id) {
  const existing = listProjects()
  if (!existing.ok) return existing
  const projects = existing.projects.filter((item) => item.id !== id)
  try {
    window.localStorage.setItem(KEY, JSON.stringify(projects))
    return { ok: true, projects }
  } catch (error) {
    return { ok: false, projects: existing.projects, error }
  }
}

export function formatSaved(iso) {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return ''
  const now = new Date()
  const sameDay = date.toDateString() === now.toDateString()
  const time = date.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })
  if (sameDay) return 'Today, ' + time
  return date.toLocaleDateString(undefined, { day: 'numeric', month: 'short' }) + ', ' + time
}
