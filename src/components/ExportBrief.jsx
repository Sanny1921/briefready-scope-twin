import { useEffect, useRef, useState } from 'react'
import BriefDocument from './BriefDocument.jsx'
import Failure from './Failure.jsx'
import {
  buildBriefDocument,
  downloadBriefFile,
  downloadText,
  fileStem,
  shareBriefDocument,
} from '../lib/exportbrief.js'

/*
  Improvement 3: the brief that writes itself back to the client.

  One page the client can approve or correct without a call: the scope with
  plain acceptance criteria, one numbered question list, the risks, the effort
  range and a diff that says what came from the brief and what we had to assume.
  It leaves as a PDF, a Markdown file, a Word document or a link.
*/
export default function ExportBrief({ analysis, project, baseline, changeText, onClose }) {
  const [doc, setDoc] = useState(null)
  const [error, setError] = useState(null)
  const [loading, setLoading] = useState(true)
  const [share, setShare] = useState(null)
  const [busy, setBusy] = useState(false)
  const [copied, setCopied] = useState(false)
  const article = useRef(null)

  useEffect(() => {
    let live = true
    const run = async () => {
      setLoading(true)
      setError(null)
      try {
        const built = await buildBriefDocument({ analysis, project, baseline, changeText })
        if (live) setDoc(built)
      } catch (problem) {
        if (live) setError(problem.message || 'The brief could not be built.')
      } finally {
        if (live) setLoading(false)
      }
    }
    run()
    return () => {
      live = false
    }
  }, [analysis, project, baseline, changeText])

  // PDF and Word are typeset on the server from the same document the sheet
  // shows: real pages with margins and a running footer, and a real .docx with
  // named styles, rather than the browser's print of a screen layout.
  const saveFile = async (format) => {
    if (!doc) return
    setBusy(true)
    setError(null)
    try {
      await downloadBriefFile({ format, document: doc })
    } catch (problem) {
      setError(problem.message || 'The file could not be prepared.')
    } finally {
      setBusy(false)
    }
  }

  const savePdf = () => saveFile('pdf')

  const saveMarkdown = () => {
    if (!doc) return
    downloadText(`${fileStem(doc.title)}.md`, doc.markdown)
  }

  const saveWord = () => saveFile('docx')

  const createShare = async () => {
    setBusy(true)
    setError(null)
    try {
      const result = await shareBriefDocument({ analysis, project, baseline, changeText })
      setShare(result)
    } catch (problem) {
      setError(problem.message || 'The link could not be created.')
    } finally {
      setBusy(false)
    }
  }

  const copy = async () => {
    if (!share) return
    try {
      await navigator.clipboard.writeText(share.url)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch (problem) {
      setCopied(false)
    }
  }

  return (
    <>
      <p className="helper" style={{ marginTop: 0 }}>
        One page the client can approve or correct without a call: the scope with acceptance criteria, the questions
        to answer, the risks, the effort range and what changed against the brief.
      </p>

      <div className="s-bar-field" style={{ marginTop: 4, flexWrap: 'wrap' }}>
        <button type="button" className="s-btn s-btn-primary" onClick={savePdf} disabled={!doc || busy}>
          {busy ? 'Preparing…' : 'Save as PDF'}
        </button>
        <button type="button" className="s-btn s-btn-ghost" onClick={saveWord} disabled={!doc || busy}>
          Word
        </button>
        <button type="button" className="s-btn s-btn-ghost" onClick={saveMarkdown} disabled={!doc}>
          Markdown
        </button>
        <button type="button" className="s-btn s-btn-ghost" onClick={createShare} disabled={!doc || busy}>
          {busy ? 'Creating…' : share ? 'New link' : 'Create a share link'}
        </button>
      </div>

      {share ? (
        <div className="bd-share">
          <span className="bd-share-label">Anyone with this link can read the brief:</span>
          <input className="s-input" readOnly value={share.url} onFocus={(event) => event.target.select()} />
          <button type="button" className="s-btn s-btn-ghost" onClick={copy}>
            {copied ? 'Copied' : 'Copy'}
          </button>
        </div>
      ) : null}

      {error ? (
        <div style={{ marginTop: 10 }}>
          <Failure compact title="That did not work" message={error} />
        </div>
      ) : null}

      <div className="bd-scroll">
        {loading ? <div className="s-empty">Building the document…</div> : null}
        {doc ? (
          <div ref={article}>
            <BriefDocument document={doc} />
          </div>
        ) : null}
      </div>

      {onClose ? (
        <div className="s-acts">
          <button type="button" className="s-btn s-btn-ghost" onClick={onClose}>
            Close
          </button>
        </div>
      ) : null}
    </>
  )
}
