// The exported brief, as data.
//
// One call builds the document on the server from the analysis the app already
// holds, so the screen, the download and the shared link are the same object.
// Nothing here decides scope; it only asks for the document and hands it on.

async function post(path, body) {
  const response = await fetch(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
  const data = await response.json().catch(() => ({}))
  if (!response.ok) throw new Error(data.error || `HTTP ${response.status}`)
  return data
}

export async function buildBriefDocument({ analysis, project, baseline, changeText, preparedFor }) {
  const data = await post('/api/export', {
    action: 'build',
    analysis,
    project: project || null,
    baseline_requirements: baseline || null,
    change_text: changeText || '',
    prepared_for: preparedFor || '',
  })
  return data.document
}

export async function shareBriefDocument({ analysis, project, baseline, changeText, preparedFor }) {
  const data = await post('/api/export', {
    action: 'share',
    analysis,
    project: project || null,
    baseline_requirements: baseline || null,
    change_text: changeText || '',
    prepared_for: preparedFor || '',
  })
  const origin = typeof window !== 'undefined' ? window.location.origin : ''
  return { ...data, url: origin + data.url_path }
}

export async function loadSharedBrief(shareId) {
  const data = await post('/api/export', { action: 'get', share_id: shareId })
  return data
}

export function downloadText(filename, text, type = 'text/markdown;charset=utf-8') {
  const blob = new Blob([text], { type })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.appendChild(link)
  link.click()
  document.body.removeChild(link)
  setTimeout(() => URL.revokeObjectURL(url), 2000)
}

export function downloadWord(filename, html) {
  // Word opens an HTML file with its own header, so a .doc that keeps the
  // layout costs no extra dependency and no second generator.
  const shell = `<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word" xmlns="http://www.w3.org/TR/REC-html40"><head><meta charset="utf-8"><title>Scope brief</title><style>body{font-family:Georgia,serif;font-size:11pt;color:#192b45}h1{font-size:20pt}h2{font-size:14pt;border-bottom:1px solid #cbd5e1;padding-bottom:4px}h3{font-size:12pt;margin-bottom:2px}blockquote{margin:6px 0;padding-left:10px;border-left:3px solid #f47716;color:#3f5069}table{border-collapse:collapse;width:100%}td,th{border-bottom:1px solid #cbd5e1;padding:4px;text-align:left;font-size:10pt}</style></head><body>${html}</body></html>`
  downloadText(filename, shell, 'application/msword')
}

export function fileStem(title) {
  const stem = String(title || 'scope-brief')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60)
  return stem || 'scope-brief'
}
