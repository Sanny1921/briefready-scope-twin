// The exported brief, as data.
//
// One call builds the document on the server from the analysis the app already
// holds, so the screen, the download and the shared link are the same object.
// Nothing here decides scope; it only asks for the document and hands it on.

import { RequestError, requestJson } from './request.js'

// The document is dated the day the reader is having, not the server's.
export function localDate() {
  return new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })
}

async function post(path, body, limit = 30000) {
  const data = await requestJson(path, { body, deadlineMs: limit })
  if (!data || typeof data !== 'object') throw new RequestError('The service returned an empty response', { kind: 'shape' })
  return data
}

// Two versions of the same document: `short` is the one or two page client
// brief, `full` is the whole scope. The server builds both from one analysis.
export async function buildBriefDocument({ analysis, project, baseline, changeText, preparedFor, variant = 'full' }) {
  const data = await post('/api/export', {
    action: 'build',
    variant,
    analysis,
    project: project || null,
    baseline_requirements: baseline || null,
    change_text: changeText || '',
    prepared_for: preparedFor || '',
    prepared_at: localDate(),
  })
  if (!data.document) throw fail('shape', 'The service did not return a document')
  return data.document
}

export async function shareBriefDocument({ analysis, project, baseline, changeText, preparedFor, variant = 'full' }) {
  const data = await post('/api/export', {
    action: 'share',
    variant,
    analysis,
    project: project || null,
    baseline_requirements: baseline || null,
    change_text: changeText || '',
    prepared_for: preparedFor || '',
    prepared_at: localDate(),
  })
  const origin = typeof window !== 'undefined' ? window.location.origin : ''
  // A link is the whole point of this call: a reply without one is not a
  // success, whatever its status line said.
  if (!data.url_path) throw fail('shape', 'The service did not return a link')
  return { ...data, url: origin + data.url_path }
}

export async function loadSharedBrief(shareId) {
  const data = await post('/api/export', { action: 'get', share_id: shareId })
  return data
}

// The client's half of the link: approved, or what needs to change. The share id
// is the only key, so no account is needed on either side. A fresh link can take
// a few seconds to write, but the answer is one small row: it gets a shorter
// deadline than a document build, and it always settles.
export async function respondToBrief({ shareId, answer, note, name }) {
  const data = await post(
    '/api/export',
    {
      action: 'respond',
      share_id: shareId,
      answer,
      note: note || '',
      name: name || '',
    },
    20000,
  )
  if (!data.response) throw fail('shape', 'The answer was not saved')
  return data
}

export async function downloadBriefFile({ format, document: doc, analysis, project, baseline, changeText, preparedFor, variant }) {
  // The file is typeset on the server: a real PDF, or a real .docx. It arrives
  // base64-encoded inside the JSON reply and is saved as bytes, never as text.
  const data = await post('/api/export', {
    action: 'download',
    format,
    // The document carries its own variant, so a download from a share page and
    // a download from the app produce the same file.
    variant: variant || (doc && doc.variant) || 'full',
    document: doc || null,
    analysis: analysis || null,
    project: project || null,
    baseline_requirements: baseline || null,
    change_text: changeText || '',
    prepared_for: preparedFor || '',
    prepared_at: localDate(),
  }, 60000)
  if (!data.base64) throw fail('shape', 'The service did not return a file')
  const binary = window.atob(data.base64)
  const bytes = new Uint8Array(binary.length)
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index)
  const blob = new Blob([bytes], { type: data.mime })
  const url = URL.createObjectURL(blob)
  const link = window.document.createElement('a')
  link.href = url
  link.download = data.filename
  window.document.body.appendChild(link)
  link.click()
  window.document.body.removeChild(link)
  setTimeout(() => URL.revokeObjectURL(url), 2000)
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
