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
  const [error, setError] = useState(null)
  const [loading, setLoading] = useState(true)
  const [share, setShare] = useState(null)
  // One action in flight at a time, named: a button that is working says so, and
  // the other buttons do not pretend to be working too.
  const [pending, setPending] = useState(null)
  const [copied, setCopied] = useState(false)
  const input = useRef(null)

  const doc = docs[variant] || null

  useEffect(() => {
    let live = true
    if (docs[variant]) {
      setLoading(false)
      return undefined
    }
    setLoading(true)
    setError(null)
    buildBriefDocument({ analysis, project, baseline, changeText, variant })
      .then((built) => {
        if (live) setDocs((current) => ({ ...current, [variant]: built }))
      })
      .catch((problem) => {
        if (live) setError(problem.message || 'The brief could not be built.')
      })
      .finally(() => {
        if (live) setLoading(false)
      })
    return () => {
      live = false
    }
    // `docs` is deliberately not a dependency: it is written here.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [analysis, project, baseline, changeText, variant])

  // A link is for one version of the document. Switching version makes the old
  // link the wrong thing to send, so it is dropped rather than left looking
  // current.
  const choose = (next) => {
    setVariant(next)
    setShare(null)
    setCopied(false)
    setError(null)
  }

  const saveFile = async (format) => {
    if (!doc) return
    setPending(format)
    setError(null)
    try {
      await downloadBriefFile({ format, document: doc })
    } catch (problem) {
      setError(problem.message || 'The file could not be prepared.')
    } finally {
      setPending(null)
    }
  }

  const saveMarkdown = () => {
    if (!doc) return
    const suffix = doc.variant === 'short' ? 'client-brief' : 'scope-brief'
    downloadText(`${fileStem(doc.title)}-${suffix}.md`, doc.markdown)
  }

  const createShare = async () => {
    if (!doc) return
    setPending('share')
    setError(null)
    try {
      const result = await shareBriefDocument({ analysis, project, baseline, changeText, variant })
      setShare({ ...result, variant })
    } catch (problem) {
      setError(problem.message || 'The link could not be created.')
    } finally {
      setPending(null)
    }
  }

  const copy = async () => {
    if (!share) return
    try {
      await navigator.clipboard.writeText(share.url)
      setCopied(true)
    } catch (problem) {
      // A browser that refuses the clipboard still gets the link selected, so
      // the next keystroke copies it.
      if (input.current) {
        input.current.focus()
        input.current.select()
      }
      setCopied(false)
    }
  }

  const version = VERSIONS.find((item) => item.id === variant)
  const pages = doc && doc.pages ? `${doc.pages} ${doc.pages === 1 ? 'page' : 'pages'}` : null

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
              {copied ? 'Copied' : 'Copy link'}
            </button>
            <button type="button" className="s-btn s-btn-ghost" onClick={createShare} disabled={pending === 'share'}>
              New link
            </button>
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
      </section>

      {error ? (
        <div className="xp-error">
          <Failure compact title="That did not work" message={error} />
        </div>
      ) : null}

      <section className="xp-preview" aria-labelledby="xp-preview-title">
        <h3 id="xp-preview-title">
          What the client reads
          {pages ? <span className="xp-preview-pages">{pages}</span> : null}
        </h3>
        <div className={doc && doc.variant === 'short' ? 'bd-scroll bd-scroll-short' : 'bd-scroll'}>
          {loading && !doc ? <div className="s-empty">Building the brief…</div> : null}
          {doc ? <BriefDocument document={doc} /> : null}
        </div>
      </section>

      {onClose ? (
        <div className="xp-foot">
          <button type="button" className="s-btn s-btn-ghost" onClick={onClose}>
            Close
          </button>
        </div>
      ) : null}
    </div>
  )
}
