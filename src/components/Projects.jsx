import { useState } from 'react'
import { formatSaved, summarise } from '../lib/projects.js'
import Failure from './Failure.jsx'

// The Projects list: everything analysed on this device, newest first. Opening
// one restores it exactly; deleting asks first.
export default function Projects({ projects, error, onOpen, onDelete, onRetry }) {
  const [confirming, setConfirming] = useState(null)

  if (error) {
    return (
      <Failure
        title="Your projects could not be read"
        sentence={error.sentence}
        onRetry={onRetry}
      />
    )
  }

  if (projects.length === 0) {
    return (
      <p className="helper">
        No saved projects yet. Every brief you analyse is saved here on this device, with its requirements,
        statuses and estimate, so you can open it again later.
      </p>
    )
  }

  return (
    <ul className="proj-list">
      {projects.map((project) => {
        // A project that lives only on the server arrives with its summary
        // already computed; a local one is summarised from its analysis.
        const info = project.summary
          ? { confirmed: 0, unclear: 0, missing: 0, low: 0, high: 0, summary: '', ...project.summary }
          : summarise(project.analysis, project.brief)
        return (
          <li key={project.id} className="proj-item">
            <div className="proj-head">
              <span className="proj-title">{info.title}</span>
              <span className="proj-date">{formatSaved(project.savedAt)}</span>
            </div>
            <div className="proj-meta">
              {info.count} requirements · {info.low}–{info.high} h · {info.confirmed} confirmed, {info.unclear}{' '}
              unclear, {info.missing} missing
            </div>
            {info.summary ? <div className="proj-summary">{info.summary}</div> : null}

            {confirming === project.id ? (
              <div className="proj-actions">
                <span className="proj-confirm">Delete this project?</span>
                <button
                  type="button"
                  className="failure-btn failure-btn-primary"
                  onClick={() => {
                    onDelete(project.id)
                    setConfirming(null)
                  }}
                >
                  Delete
                </button>
                <button type="button" className="failure-btn" onClick={() => setConfirming(null)}>
                  Keep it
                </button>
              </div>
            ) : (
              <div className="proj-actions">
                <button type="button" className="failure-btn failure-btn-primary" onClick={() => onOpen(project.id)}>
                  Open
                </button>
                <button type="button" className="failure-btn" onClick={() => setConfirming(project.id)}>
                  Delete
                </button>
              </div>
            )}
          </li>
        )
      })}
    </ul>
  )
}
