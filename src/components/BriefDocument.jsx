/*
  The exported brief, drawn once and used twice: in the export sheet, and on the
  page a client opens from a shared link. It renders the document the server
  built and makes no decisions of its own, so what the client reads and what the
  screen shows cannot drift apart.
*/

const KIND_LABEL = {
  from_brief: 'From the brief',
  added: 'Added',
  changed: 'Changed',
  removed: 'Removed',
}

function Group({ group }) {
  if (!group.items.length) return null
  return (
    <section className="bd-group">
      <h2 className="bd-h2">
        {group.label} <span className="bd-count">{group.items.length}</span>
      </h2>
      {group.items.map((item) => (
        <article className="bd-req" key={item.id}>
          <div className="bd-req-head">
            <h3 className="bd-h3">{item.title}</h3>
            <span className="bd-req-id">{item.id}</span>
            <span className="s-spacer" />
            <span className="bd-effort">
              {item.effort.high ? `${item.effort.low}–${item.effort.high} h` : 'effort not estimated'}
            </span>
          </div>
          <p className="bd-why">{item.why}</p>
          {item.from_brief ? <blockquote className="bd-quote">{item.from_brief}</blockquote> : null}
          {item.acceptance.length ? (
            <>
              <div className="bd-label">Done when</div>
              <ul className="bd-list">
                {item.acceptance.map((line) => (
                  <li key={line}>{line}</li>
                ))}
              </ul>
            </>
          ) : null}
          {item.assumptions.length ? (
            <p className="bd-note">Assumed: {item.assumptions.join('; ')}</p>
          ) : null}
          {item.depends_on.length ? <p className="bd-note">Needs first: {item.depends_on.join(', ')}.</p> : null}
        </article>
      ))}
    </section>
  )
}

function hoursLine(hours) {
  if (!hours || !hours.high) return 'effort not estimated'
  return hours.low === hours.high ? `${hours.high} h` : `${hours.low}–${hours.high} h`
}

/*
  The short client brief: one page, maybe two, that a client reads and answers.
  Same document object as the full brief, laid out for the lines a client acts
  on, and it says where the rest lives instead of pretending it is not there.
*/
function ShortBrief({ document: doc }) {
  const build = doc.build || []
  const questions = doc.questions || []
  const risks = doc.risks || []
  return (
    <article className="bd-doc bd-doc-short">
      <header className="bd-head">
        <div className="bd-eyebrow">Client brief</div>
        <h1 className="bd-h1">{doc.title}</h1>
        <div className="bd-meta">
          Prepared {doc.prepared_at}
          {doc.prepared_for ? ` for ${doc.prepared_for}` : ''} · baseline {doc.fingerprint}
        </div>
        <p className="bd-headline">{doc.headline}</p>
        {doc.lead ? <p className="bd-intro">{doc.lead}</p> : null}
      </header>

      {build.length ? (
        <section className="bd-group">
          <h2 className="bd-h2">
            {doc.build_label} <span className="bd-count">{build.length}</span>
          </h2>
          <ul className="bd-build">
            {build.map((row) => (
              <li key={row.id}>
                <div className="bd-build-top">
                  <span className="bd-build-title">{row.title}</span>
                  <span className="bd-effort">{hoursLine(row.hours)}</span>
                </div>
                {row.done_when ? (
                  <p className="bd-build-done">
                    <span className="bd-build-label">Done when</span> {row.done_when}
                  </p>
                ) : null}
              </li>
            ))}
          </ul>
          {doc.build_note ? <p className="bd-note">{doc.build_note}</p> : null}
        </section>
      ) : null}

      {questions.length ? (
        <section className="bd-group">
          <h2 className="bd-h2">
            What we need from you{' '}
            <span className="bd-count">
              {questions.length} of {doc.questions_total}
            </span>
          </h2>
          <ol className="bd-questions">
            {questions.map((question) => (
              <li key={question.number}>
                <span className="bd-q-text">{question.question}</span>
              </li>
            ))}
          </ol>
          {doc.more_questions ? (
            <p className="bd-note">{doc.more_questions} more questions in the full brief.</p>
          ) : null}
        </section>
      ) : null}

      {risks.length ? (
        <section className="bd-group">
          <h2 className="bd-h2">
            What can go wrong <span className="bd-count">{risks.length}</span>
          </h2>
          <ul className="bd-list">
            {risks.map((risk) => (
              <li key={risk.title}>
                <b>{risk.title}</b> ({risk.severity}): {risk.reason}
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <section className="bd-group">
        <h2 className="bd-h2">Effort</h2>
        <p className="bd-why">
          {doc.effort.low} to {doc.effort.high} engineering hours, illustrative: a range built from work items,
          with shared work counted once.
        </p>
        {doc.effort.note && !doc.effort.note.toLowerCase().includes('illustrative') ? (
          <p className="bd-note">{doc.effort.note}</p>
        ) : null}
      </section>

      <footer className="bd-foot">{doc.next}</footer>
    </article>
  )
}

export default function BriefDocument({ document: doc }) {
  if (!doc) return null
  if (doc.variant === 'short') return <ShortBrief document={doc} />
  const counts = doc.scope.counts
  const diffCounts = doc.diff.counts
  return (
    <article className="bd-doc">
      <header className="bd-head">
        <div className="bd-eyebrow">Scope brief</div>
        <h1 className="bd-h1">{doc.title}</h1>
        <div className="bd-meta">
          Prepared {doc.prepared_at}
          {doc.prepared_for ? ` for ${doc.prepared_for}` : ''} · baseline {doc.fingerprint}
        </div>
        <p className="bd-headline">{doc.headline}.</p>
        <p className="bd-intro">
          This is the scope we read from your brief. Requirements under <b>In the brief</b> come from your own
          words. Anything under <b>Not in the brief</b> is a proposal: answer the question beside it and it becomes
          part of the plan, or strike it out.
        </p>
        <div className="bd-chips">
          <span className="bd-chip">{counts.confirmed} in the brief</span>
          <span className="bd-chip">{counts.unclear} need your answer</span>
          <span className="bd-chip">{counts.missing} not in the brief</span>
          <span className="bd-chip">
            {doc.summary.effort_low}–{doc.summary.effort_high} h
          </span>
          <span className="bd-chip">{doc.summary.dependencies} links</span>
          <span className="bd-chip">{doc.summary.questions} questions</span>
        </div>
      </header>

      {doc.scope.groups.map((group) => (
        <Group group={group} key={group.status} />
      ))}

      {doc.questions.length ? (
        <section className="bd-group">
          <h2 className="bd-h2">
            Questions to answer <span className="bd-count">{doc.questions.length}</span>
          </h2>
          <ol className="bd-questions">
            {doc.questions.map((question) => (
              <li key={question.number}>
                <span className="bd-q-text">{question.question}</span>
                {question.requirement ? <span className="bd-q-ref">{question.requirement}</span> : null}
              </li>
            ))}
          </ol>
        </section>
      ) : null}

      {doc.risks.length ? (
        <section className="bd-group">
          <h2 className="bd-h2">
            What can go wrong <span className="bd-count">{doc.risks.length}</span>
          </h2>
          <ul className="bd-list">
            {doc.risks.map((risk) => (
              <li key={risk.title}>
                <b>{risk.title}</b> ({risk.severity}): {risk.reason}
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <section className="bd-group">
        <h2 className="bd-h2">What changed, against {doc.diff.against}</h2>
        <p className="bd-why">
          {diffCounts.from_brief || 0} from the brief, {diffCounts.added || 0} added, {diffCounts.changed || 0}{' '}
          changed, {diffCounts.removed || 0} removed. Read across: what the earlier version said on the left, what the
          plan says now on the right, and the reason under each pair.
        </p>
        <div className="bd-diff">
          <div className="bd-diff-head">
            <span>The brief as received</span>
            <span>The updated brief</span>
          </div>
          {doc.diff.rows.map((row, index) => (
            <div className="bd-diff-row" data-kind={row.kind} key={`${row.title}-${index}`}>
              <div className="bd-diff-cell bd-diff-before">{row.before || row.title}</div>
              <div className="bd-diff-cell bd-diff-after">
                <span className="bd-diff-kind">{KIND_LABEL[row.kind] || row.kind}</span>
                <span className="bd-diff-now">{row.after || row.title}</span>
                <span className="bd-diff-why">{row.detail}</span>
              </div>
            </div>
          ))}
        </div>
      </section>

      <section className="bd-group">
        <h2 className="bd-h2">Effort</h2>
        <p className="bd-why">
          {doc.summary.effort_low} to {doc.summary.effort_high} engineering hours.{' '}
          {doc.effort_note}
        </p>
      </section>

      <footer className="bd-foot">
        Prepared with BriefReady. Approve this scope or correct a line, and the plan follows your answer.
      </footer>
    </article>
  )
}
