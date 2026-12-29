import { useEffect, useRef, useState } from 'react'
import BriefDocument from './BriefDocument.jsx'
import Failure from './Failure.jsx'
import { describe, logFailure } from '../lib/failures.js'
import {
  buildBriefDocument,
  downloadBriefFile,
  downloadText,
  fileStem,
  loadSharedBrief,
  shareBriefDocument,
} from '../lib/exportbrief.js'

/*
  The brief that writes itself back to the client.

  Two versions of one document, and one obvious way out: send a link. The sheet
  opens on the share block, because the question a person arrives with is "how do
  I get this to the client", not "which file format". The link opens the brief
  itself, with no account and no app around it. The files are one row below it,
  and the preview shows exactly what the client will read.

  `short` is the client brief: one page, maybe two, the lines a client acts on.
  `full` is the whole scope, unchanged.
*/

const VERSIONS = [
  {
    id: 'short',
    name: 'Client brief',
    note: 'One page, maybe two. What we will build, what we need from the client, what can go wrong.',
  },
  {
    id: 'full',
    name: 'Full document',
    note: 'Every requirement with its acceptance criteria, every question, the risks and the diff.',
  },
]

export default function ExportBrief({ analysis, project, baseline, changeText, onClose }) {
  const [variant, setVariant] = useState('short')
  const [docs, setDocs] = useState({})
  // One failure, named by the action that produced it, so a panel never sits
  // under the link explaining something the link did not do.
  const [failure, setFailure] = useState(null)
  const [loading, setLoading] = useState(true)
  const [share, setShare] = useState(null)
  // The client's answer on the link that is on screen: null until we ask, then
  // the list the server holds for that share id.
  const [answers, setAnswers] = useState(null)
  // One action in flight at a time, named: a button that is working says so, and
  // the other buttons do not pretend to be working too.
  const [pending, setPending] = useState(null)
  const [copyState, setCopyState] = useState(null)
  // Every action says it happened: a file that downloaded and a link that was
  // replaced are both silent otherwise, and silence reads as a failed press.
  const [done, setDone] = useState(null)
  const [attempt, setAttempt] = useState(0)
  const input = useRef(null)

  const doc = docs[variant] || null

  const buildFailure = (problem) => ({
    where: 'brief',
    title: 'The brief could not be built',
    sentence: describe('brief', problem).sentence,
    retry: () => {
      setFailure(null)
      setAttempt((count) => count + 1)
    },
  })

  useEffect(() => {
    let live = true
    if (docs[variant]) {
      setLoading(false)
      return undefined
    }
    setLoading(true)
    setFailure((current) => (current && current.where === 'brief' ? null : current))
    buildBriefDocument({ analysis, project, baseline, changeText, variant })
      .then((built) => {
        if (live) setDocs((current) => ({ ...current, [variant]: built }))
      })
      .catch((problem) => {
        logFailure('export-build', problem)
        if (live) setFailure(buildFailure(problem))
      })
      .finally(() => {
        if (live) setLoading(false)
      })
    return () => {
      live = false
    }
    // `docs` is deliberately not a dependency: it is written here.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [analysis, project, baseline, changeText, variant, attempt])

  // A link is for one version of the document. Switching version makes the old
  // link the wrong thing to send, so it is dropped rather than left looking
  // current.
  const choose = (next) => {
    setVariant(next)
    setShare(null)
    setCopyState(null)
    setFailure(null)
  }

  const saveFile = async (format) => {
    if (!doc) return
    setPending(format)
    setFailure(null)
    setDone(null)
    try {
      await downloadBriefFile({ format, document: doc })
      setDone({
        where: format,
        text: `${format === 'pdf' ? 'PDF' : 'Word file'} saved to your downloads.`,
      })
    } catch (problem) {
      logFailure('export-file', problem)
      setFailure({
        where: format,
        title: format === 'pdf' ? 'The PDF was not prepared' : 'The Word file was not prepared',
        sentence: describe('file', problem).sentence,
        retry: () => saveFile(format),
      })
    } finally {
      setPending(null)
    }
  }

  const saveMarkdown = () => {
    if (!doc) return
    const suffix = doc.variant === 'short' ? 'client-brief' : 'scope-brief'
    const name = `${fileStem(doc.title)}-${suffix}.md`
    downloadText(name, doc.markdown)
    setDone({ where: 'md', text: `Markdown saved to your downloads as ${name}.` })
  }

  const createShare = async () => {
    if (!doc) return
    setPending('share')
    setFailure(null)
    setCopyState(null)
    try {
      const result = await shareBriefDocument({ analysis, project, baseline, changeText, variant })
      setShare({ ...result, variant })
      setAnswers(null)
      setDone({
        where: 'share',
        text: share ? 'New link made. The old one stops working.' : 'Link created. Copy it to send it.',
      })
    } catch (problem) {
      logFailure('export-share', problem)
      const sentence = describe('share', problem).sentence
      setFailure({
        where: 'share',
        title: 'The link was not created',
        // A link that is already on screen still works, and the panel has to say
        // so, or the user throws away a link that is fine.
        sentence: share ? `${sentence} The link above still works.` : sentence,
        retry: createShare,
      })
    } finally {
      setPending(null)
    }
  }

  const checkAnswer = async () => {
    if (!share) return
    setPending('answer')
    setFailure(null)
    try {
      const data = await loadSharedBrief(share.share_id)
      setAnswers(data.responses || [])
    } catch (problem) {
      logFailure('export-answer', problem)
      setFailure({
        where: 'share',
        title: 'The answer could not be read',
        sentence: describe('share', problem).sentence,
        retry: checkAnswer,
      })
    } finally {
      setPending(null)
    }
  }

  // The answer is the reason the link exists, so the panel reads it as soon as a
  // link is on screen instead of making the sender ask for it. One automatic
  // read per link; after that the button is theirs.
  useEffect(() => {
    if (share && answers === null) checkAnswer()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [share && share.share_id])

  const copy = async () => {    if (!share) return
    try {
      if (!navigator.clipboard || typeof navigator.clipboard.writeText !== 'function') {
        throw new Error('This browser does not offer the clipboard to the page')
      }
      await navigator.clipboard.writeText(share.url)
      setCopyState('copied')
    } catch (problem) {
      // A browser that refuses the clipboard is not a failure of the link: it
      // stays on screen, selected, and one keystroke copies it.
      logFailure('export-copy', problem)
      if (input.current) {
        input.current.focus()
        input.current.select()
      }
      setCopyState('blocked')
    }
  }

  const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad|iPod/.test(navigator.platform || navigator.userAgent || '')

  const banner = (...wheres) => (failure && wheres.includes(failure.where) ? (
    <div className="xp-error" data-error={failure.where}>
      <Failure compact title={failure.title} sentence={failure.sentence} onRetry={failure.retry} />
    </div>
  ) : null)

  const version = VERSIONS.find((item) => item.id === variant)
  const pages = doc && doc.pages ? `${doc.pages} ${doc.pages === 1 ? 'page' : 'pages'}` : null

  // Two states side by side: whether the client approved, and what they asked to
  // change. A correction request is the one thing the sender has to act on, so
  // its words, the name and the time are shown in full, not summarised.
  const answerList = answers || []
  const approvedAnswer = answerList.find((item) => item.answer === 'approved') || null
  const changeAnswer = answerList.find((item) => item.answer === 'corrections') || null
  const when = (item) =>
    new Date(item.created_at).toLocaleString('en-GB', {
      day: 'numeric',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    })

  return (
    <div className="xp">
      <div className="xp-bar">
        <div className="xp-versions" role="group" aria-label="Which version of the brief">
          {VERSIONS.map((item) => (
            <button
              key={item.id}
              type="button"
              className="xp-version"
              data-active={variant === item.id ? 'true' : 'false'}
              aria-pressed={variant === item.id}
              onClick={() => choose(item.id)}
            >
              <span className="xp-version-name">{item.name}</span>
              {variant === item.id && pages ? <span className="xp-version-pages">{pages}</span> : null}
            </button>
          ))}
        </div>
      </div>

      <p className="xp-version-note">{version.note}</p>

      {done ? (
        <p className="xp-done" role="status">
          {done.text}
        </p>
      ) : null}

      <section className="xp-send" aria-labelledby="xp-send-title">
        <div className="xp-send-head">
          <span className="xp-send-icon" aria-hidden="true">
            <svg width="15" height="15" viewBox="0 0 16 16" fill="none">
              <path
                d="M8 10.5V2.6m0 0L5.2 5.4M8 2.6l2.8 2.8M3.2 9.6v2.6c0 .7.5 1.2 1.2 1.2h7.2c.7 0 1.2-.5 1.2-1.2V9.6"
                stroke="currentColor"
                strokeWidth="1.4"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </span>
          <div>
            <h3 id="xp-send-title">Send it to the client</h3>
            <p>
              A link opens this brief on its own page: no account, no app, nothing to install. Anyone with the link
              can read it and download the PDF.
            </p>
          </div>
        </div>

        {share ? (
          <div className="xp-link">
            <input
              ref={input}
              className="s-input xp-link-input"
              readOnly
              value={share.url}
              aria-label="Share link"
              onFocus={(event) => event.target.select()}
            />
            <button type="button" className="s-btn s-btn-primary" onClick={copy}>
              {copyState === 'copied' ? 'Copied' : 'Copy link'}
            </button>
            <button type="button" className="s-btn s-btn-ghost" onClick={createShare} disabled={pending === 'share'}>
              New link
            </button>
            {copyState === 'blocked' ? (
              <p className="xp-link-note xp-copy-note" role="status">
                Copying is not allowed in this browser. The link is selected, so press {isMac ? '⌘C' : 'Ctrl+C'} to
                copy it.
              </p>
            ) : null}
          </div>
        ) : (
          <div className="xp-link">
            <button
              type="button"
              className="s-btn s-btn-primary xp-share-cta"
              onClick={createShare}
              disabled={!doc || Boolean(pending)}
            >
              {pending === 'share' ? 'Creating the link…' : 'Create a share link'}
            </button>
            <span className="xp-link-note">Opens the {version.name.toLowerCase()} as a page.</span>
          </div>
        )}
        {banner('share')}
        {share ? (
          <div className="xp-answer" data-answer={answers && answers.length ? answers[0].answer : 'none'}>
            <div className="xp-answer-head">
              <h4>The client&rsquo;s answer</h4>
              <button
                type="button"
                className="s-btn s-btn-ghost"
                onClick={checkAnswer}
                disabled={pending === 'answer'}
              >
                {pending === 'answer' ? 'Checking…' : 'Check for an answer'}
              </button>
            </div>
            {answers === null ? (
              <p className="xp-link-note">
                Approving or asking for corrections happens on the link itself. Check here for what came back.
              </p>
            ) : (
              <div className="xp-answer-pair">
                <div className="xp-answer-card" data-state={approvedAnswer ? 'yes' : 'no'}>
                  <span className="xp-answer-label">Approval</span>
                  {approvedAnswer ? (
                    <>
                      <p className="xp-answer-kind">Approved</p>
                      <p className="xp-link-note">{when(approvedAnswer)}</p>
                    </>
                  ) : (
                    <p className="xp-link-note">Not approved.</p>
                  )}
                </div>
                <div className="xp-answer-card" data-state={changeAnswer ? 'yes' : 'no'}>
                  <span className="xp-answer-label">Change request</span>
                  {changeAnswer ? (
                    <>
                      {changeAnswer.note ? (
                        <p className="xp-answer-note">“{changeAnswer.note}”</p>
                      ) : null}
                      <p className="xp-link-note">
                        {changeAnswer.name ? `${changeAnswer.name} · ` : ''}
                        {when(changeAnswer)}
                      </p>
                    </>
                  ) : (
                    <p className="xp-link-note">No change requested.</p>
                  )}
                </div>
              </div>
            )}
            {answers === null ? null : answers.length ? (
              <p className="xp-link-note">
                {answers.length > 1 ? `${answers.length} answers on this link` : 'One answer on this link.'}
              </p>
            ) : (
              <p className="xp-link-note">Nobody has answered this link yet.</p>
            )}
          </div>
        ) : null}
      </section>

      <section className="xp-files" aria-labelledby="xp-files-title">
        <h3 id="xp-files-title">Or download a file</h3>
        <div className="xp-file-row">
          <button
            type="button"
            className="s-btn s-btn-ghost"
            onClick={() => saveFile('pdf')}
            disabled={!doc || Boolean(pending)}
          >
            {pending === 'pdf' ? 'Preparing…' : 'PDF'}
          </button>
          <button
            type="button"
            className="s-btn s-btn-ghost"
            onClick={() => saveFile('docx')}
            disabled={!doc || Boolean(pending)}
          >
            {pending === 'docx' ? 'Preparing…' : 'Word'}
          </button>
          <button type="button" className="s-btn s-btn-ghost" onClick={saveMarkdown} disabled={!doc}>
            Markdown
          </button>
          <span className="xp-file-note">
            Typeset pages with a running footer{pages ? ` · ${pages}` : ''}. The same file the link downloads.
          </span>
        </div>
        {banner('pdf', 'docx')}
      </section>

      <section className="xp-preview" aria-labelledby="xp-preview-title">
        <h3 id="xp-preview-title">
          What the client reads
          {pages ? <span className="xp-preview-pages">{pages}</span> : null}
        </h3>
        {!doc && !loading ? banner('brief') : null}
        <div className={doc && doc.variant === 'short' ? 'bd-scroll bd-scroll-short' : 'bd-scroll'}>
          {loading && !doc ? <div className="s-empty">Building the brief…</div> : null}
          {doc ? <BriefDocument document={doc} /> : null}
        </div>
      </section>

    </div>
  )
}
