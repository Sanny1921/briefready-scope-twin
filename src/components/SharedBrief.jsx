import { useEffect, useState } from 'react'
import BriefDocument from './BriefDocument.jsx'
import { describe, logFailure } from '../lib/failures.js'
import { downloadBriefFile, loadSharedBrief, respondToBrief } from '../lib/exportbrief.js'
import { friendly } from '../lib/request.js'

/*
  The page behind a share link. A client opens it and reads the same document the
  person who sent it saw. No app chrome, no account, no editing: one page to read
  and one question to answer.

  The answer is the point. Approving, or saying what needs to change, is stored
  against this link and read back inside the app by whoever sent it, so the
  client's reply arrives without a meeting and without a thread of email.
*/
export default function SharedBrief({ shareId }) {
  const [doc, setDoc] = useState(null)
  const [error, setError] = useState(null)
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [fileError, setFileError] = useState(null)
  // The answer half.
  const [note, setNote] = useState('')
  const [name, setName] = useState('')
  const [sending, setSending] = useState(null)
  const [sent, setSent] = useState(null)
  const [answerError, setAnswerError] = useState(null)
  const [slow, setSlow] = useState(false)
  const [lastTry, setLastTry] = useState(null)

  useEffect(() => {
    let live = true
    loadSharedBrief(shareId)
      .then((data) => {
        if (!live) return
        setDoc(data.document)
        const earlier = (data.responses || [])[0]
        if (earlier) setSent(earlier)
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

  const submit = async (kind) => {
    if (sending) return
    setLastTry(kind)
    setSending(kind)
    setSlow(false)
    setAnswerError(null)
    // The write takes a few seconds on a cold link. Saying so beats a button
    // that looks stuck, and the request still has a hard deadline.
    const slowTimer = setTimeout(() => setSlow(true), 4000)
    try {
      const result = await respondToBrief({ shareId, answer: kind, note: note.trim(), name: name.trim() })
      const saved = (result.responses || [])[0] || null
      setSent(saved)
    } catch (problem) {
      logFailure('shared-answer', problem)
      setAnswerError(describe('answer', problem).sentence)
    } finally {
      clearTimeout(slowTimer)
      setSending(null)
      setSlow(false)
    }
  }

  const trimmedNote = note.trim()
  const wantsChange = trimmedNote.length > 0
  const wantsChangeTooShort = wantsChange && trimmedNote.length < 4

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
      {doc ? (
        <section className="bd-answer" aria-labelledby="bd-answer-title">
          <h2 id="bd-answer-title">Is this the scope you want?</h2>
          {sent ? (
            <div className="bd-answer-done" role="status">
              <p className="bd-answer-saved">
                {sent.answer === 'approved'
                  ? 'Approved. Your approval is saved against this brief, and the person who sent it sees it in their plan.'
                  : 'Corrections sent. They are saved against this brief, and the person who sent it sees them in their plan.'}
              </p>
              {sent.note ? <p className="bd-answer-quote">“{sent.note}”</p> : null}
              <p className="bd-answer-meta">
                {sent.name ? `${sent.name} · ` : ''}
                {new Date(sent.created_at).toLocaleString('en-GB', {
                  day: 'numeric',
                  month: 'short',
                  hour: '2-digit',
                  minute: '2-digit',
                })}
              </p>
              <button type="button" className="s-btn s-btn-ghost" onClick={() => setSent(null)}>
                Change my answer
              </button>
            </div>
          ) : (
            <div className="bd-answer-form">
              <p className="bd-answer-lead">
                Approve it as it stands, or say what needs to change. Your answer goes back to the person who sent this
                link. No account, and no meeting to arrange.
              </p>
              <label className="bd-answer-label" htmlFor="bd-answer-name">
                Your name <span className="bd-answer-optional">(optional)</span>
              </label>
              <input
                id="bd-answer-name"
                className="s-input"
                value={name}
                maxLength={120}
                placeholder="Who is answering"
                onChange={(event) => setName(event.target.value)}
              />
              <label className="bd-answer-label" htmlFor="bd-answer-note">
                What needs to change? <span className="bd-answer-optional">(leave it empty to approve)</span>
              </label>
              <textarea
                id="bd-answer-note"
                className="s-input bd-answer-note"
                rows={4}
                value={note}
                maxLength={2000}
                placeholder="For example: we do not need the loyalty scheme, and the admin panel can wait for phase two."
                onChange={(event) => setNote(event.target.value)}
              />
              <div className="bd-answer-row">
                <button
                  type="button"
                  className="s-btn s-btn-primary"
                  disabled={Boolean(sending) || wantsChangeTooShort}
                  onClick={() => submit(wantsChange ? 'corrections' : 'approved')}
                >
                  {sending ? 'Sending…' : wantsChange ? 'Send change request' : 'Approve this scope'}
                </button>
              </div>
              {wantsChangeTooShort ? (
                <p className="bd-answer-hint">Add a few more words so they know what to change.</p>
              ) : null}
              {sending ? (
                <p className="bd-answer-status" role="status">
                  {slow
                    ? 'Still sending. A fresh link can take a few seconds.'
                    : 'Sending your answer…'}
                </p>
              ) : null}
              {answerError ? (
                <p className="bd-answer-error" role="alert">
                  {answerError}{' '}
                  {lastTry ? (
                    <button type="button" className="link-title" onClick={() => submit(lastTry)}>
                      Try again
                    </button>
                  ) : null}
                </p>
              ) : null}
            </div>
          )}
        </section>
      ) : null}
    </div>
  )
}
