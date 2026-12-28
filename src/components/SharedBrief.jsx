import { useEffect, useState } from 'react'
import BriefDocument from './BriefDocument.jsx'
import { describe, logFailure } from '../lib/failures.js'
import { downloadBriefFile, loadSharedBrief } from '../lib/exportbrief.js'
import { friendly } from '../lib/request.js'

/*
  The page behind a share link. A client opens it and reads the same document the
  person who sent it saw. No app chrome, no account, no editing: one page to read
  and answer.
*/
export default function SharedBrief({ shareId }) {
  const [doc, setDoc] = useState(null)
  const [error, setError] = useState(null)
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [fileError, setFileError] = useState(null)

  useEffect(() => {
    let live = true
    loadSharedBrief(shareId)
      .then((data) => {
        if (live) setDoc(data.document)
      })
      .catch((problem) => {
        if (live) setError(friendly(problem, 'That brief could not be opened. Try again.'))
      })
      .finally(() => {
        if (live) setLoading(false)
      })
    return () => {
      live = false
    }
  }, [shareId])

  return (
    <div className="bd-page">
      <div className="bd-page-top">
        <span className="bd-page-brand">BriefReady</span>
        <span className="s-spacer" />
        <button
          type="button"
          className="s-btn s-btn-ghost"
          disabled={!doc || busy}
          onClick={async () => {
            setBusy(true)
            setFileError(null)
            try {
              await downloadBriefFile({ format: 'pdf', document: doc })
            } catch (problem) {
              logFailure('shared-pdf', problem)
              setFileError(describe('file', problem).sentence)
            } finally {
              setBusy(false)
            }
          }}
        >
          {busy ? 'Preparing…' : 'Save as PDF'}
        </button>
      </div>
      {loading ? <div className="s-empty">Opening the brief…</div> : null}
      {error ? (
        <div className="s-empty">
          {error}{' '}
          <button type="button" className="link-title" onClick={() => window.location.reload()}>
            Try again
          </button>
        </div>
      ) : null}
      {fileError ? <div className="s-empty">{fileError}</div> : null}
      {doc ? <BriefDocument document={doc} /> : null}
    </div>
  )
}
