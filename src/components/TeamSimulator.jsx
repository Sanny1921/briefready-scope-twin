import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { api } from '../api'
import { describe, logFailure } from '../lib/failures'

/*
  The team simulator.

  The effort panel answers "how much work is this". This panel answers the next
  question a person actually asks: "when does it land, and who does what". It
  takes the work items the effort engine already counted, the dependencies the
  requirements already carry, and a team the user describes, and puts them on a
  calendar. The scheduling happens on the server, in plain Python, so the same
  scope and the same team always give the same dates.

  Nothing on this screen is invented: if a discipline has no owner the task is
  reported as unscheduled instead of being given to the nearest warm body, and a
  team that cannot cover the scope is told so rather than shown a finish date.
*/

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

function dayLabel(iso) {
  const parts = String(iso || '').split('-').map(Number)
  if (parts.length !== 3 || !parts[0] || !parts[1] || !parts[2]) return ''
  return `${parts[2]} ${MONTHS[parts[1] - 1]} ${parts[0]}`
}

function todayISO() {
  const now = new Date()
  const pad = (value) => String(value).padStart(2, '0')
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`
}

const clone = (team) => (team || []).map((member) => ({ ...member, skills: [...(member.skills || [])] }))

// What makes two teams the same team: who, at what level, for how many hours,
// with which skills. The order of the skills is not a difference.
function signature(team) {
  return (team || [])
    .map((member) => `${member.level}:${Number(member.hours_per_week)}:${[...(member.skills || [])].sort().join('+')}`)
    .sort()
    .join('|')
}

const pct = (value) => `${Math.round((Number(value) || 0) * 100)}%`

function plural(count, one, many) {
  return count === 1 ? one : many
}

export default function TeamSimulator({ analysis, onNotice }) {
  const [catalogue, setCatalogue] = useState(null)
  const [loadError, setLoadError] = useState(null)
  const [team, setTeam] = useState(null)
  const [startDate, setStartDate] = useState(todayISO)

  const [plan, setPlan] = useState(null)
  const [planFor, setPlanFor] = useState('')
  const [planning, setPlanning] = useState(false)
  const [planError, setPlanError] = useState(null)

  const [awayDev, setAwayDev] = useState('')
  const [awayMode, setAwayMode] = useState('whole')
  const [awayFrom, setAwayFrom] = useState(1)
  const [awayDays, setAwayDays] = useState(5)
  const [awayBusy, setAwayBusy] = useState(false)

  const [comparison, setComparison] = useState(null)
  const [comparing, setComparing] = useState(false)
  const [compareError, setCompareError] = useState(null)

  const mounted = useRef(true)
  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])

  const run = useCallback(
    async (members, nextAway = null, options = {}) => {
      const quiet = Boolean(options.quiet)
      if (!members || !members.length) return
      setPlanning(true)
      setPlanError(null)
      try {
        const result = await api.teamPlan(analysis, members, startDate, nextAway)
        if (!mounted.current) return
        setPlan(result)
        setPlanFor(signature(members))
        if (!quiet) {
          const who = (members || []).find((member) => member.id === (nextAway && nextAway.dev_id))
          if (nextAway && result.away) {
            const after = result.away.schedule
            const delta = result.away.delta_days
            if (!after.complete) {
              onNotice(
                `${who ? who.name : 'That developer'} away: this team can no longer cover the scope. The panel names the work that has nobody.`,
              )
            } else if (delta === 0) {
              onNotice(
                `${who ? who.name : 'That developer'} away: the finish date does not move, ${dayLabel(after.finish_date)} either way.`,
              )
            } else {
              onNotice(
                `${who ? who.name : 'That developer'} away: the plan finishes ${dayLabel(after.finish_date)}, ${Math.abs(delta)} working ${plural(Math.abs(delta), 'day', 'days')} ${delta > 0 ? 'later' : 'earlier'}.`,
              )
            }
          } else if (result.schedule.complete) {
            onNotice(
              `Scheduled ${result.schedule.tasks.length} tasks for ${members.length} ${plural(members.length, 'developer', 'developers')}: finishes ${dayLabel(result.schedule.finish_date)}, ${result.schedule.working_days} working days.`,
            )
          } else {
            const gap = result.schedule.unassigned.length + result.schedule.blocked.length
            onNotice(
              `${gap} ${plural(gap, 'task has', 'tasks have')} nobody who can do ${plural(gap, 'it', 'them')}. Add a developer or a skill to schedule the rest.`,
            )
          }
        }
      } catch (error) {
        if (!mounted.current) return
        logFailure('team-plan', error)
        setPlanError(describe('team', error))
      } finally {
        if (mounted.current) setPlanning(false)
      }
    },
    [analysis, startDate, onNotice],
  )

  // The panel opens with the ready-made teams for this scope and one real plan
  // already on screen, so nobody has to press a button to see what it does.
  useEffect(() => {
    let live = true
    const load = async () => {
      try {
        const result = await api.teamPresets(analysis, startDate)
        if (!live || !mounted.current) return
        setCatalogue(result)
        // Three developers is the honest starting point for a scope like this:
        // enough that the date is not just one person's calendar, and small
        // enough that "what if someone is away" still changes something.
        const pick = result.configurations[2] || result.configurations[1] || result.configurations[0]
        const start = clone(pick.team)
        setTeam(start)
        setAwayDev(start[0] ? start[0].id : '')
        setLoadError(null)
        run(start, null, { quiet: true })
      } catch (error) {
        if (!live || !mounted.current) return
        logFailure('team-presets', error)
        setLoadError(describe('team', error))
      }
    }
    load()
    return () => {
      live = false
    }
    // The teams depend on the scope, not on the date the panel was opened.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [analysis])

  const disciplines = catalogue ? catalogue.disciplines : []
  const levels = catalogue ? catalogue.levels : []
  const presets = catalogue ? catalogue.configurations : []

  const update = (next) => {
    setTeam(next)
    if (next[0] && !next.some((member) => member.id === awayDev)) setAwayDev(next[0].id)
  }

  const editMember = (id, patch) => {
    update((team || []).map((member) => (member.id === id ? { ...member, ...patch } : member)))
  }

  const toggleSkill = (id, key) => {
    update(
      (team || []).map((member) => {
        if (member.id !== id) return member
        const skills = member.skills || []
        return {
          ...member,
          skills: skills.includes(key) ? skills.filter((item) => item !== key) : [...skills, key],
        }
      }),
    )
  }

  const addMember = () => {
    if (!team) return
    if (team.length >= 8) {
      onNotice('Eight developers is the most this simulator will schedule at once.')
      return
    }
    const used = new Set(team.map((member) => member.id))
    let index = team.length + 1
    while (used.has(`D${index}`)) index += 1
    const next = [
      ...team,
      {
        id: `D${index}`,
        name: `Developer ${index}`,
        level: 'mid',
        hours_per_week: 40,
        skills: [],
      },
    ]
    update(next)
    onNotice(`${`Developer ${index}`} added to the team. Give them a skill, then plan the work.`)
  }

  const removeMember = (id) => {
    if (!team || team.length <= 1) {
      onNotice('A team needs at least one developer.')
      return
    }
    const gone = team.find((member) => member.id === id)
    const next = team.filter((member) => member.id !== id)
    update(next)
    onNotice(`${gone ? gone.name : 'That developer'} removed from the team.`)
  }

  const applyPreset = (config) => {
    const next = clone(config.team)
    setTeam(next)
    setAwayDev(next[0] ? next[0].id : '')
    setPlan(null)
    setComparison(null)
    onNotice(`${config.name} loaded: ${next.length} ${plural(next.length, 'developer', 'developers')} with the skills this scope needs.`)
  }

  const planAway = async () => {
    if (!team) return
    const who = awayDev || (team[0] && team[0].id)
    if (!who) return
    const payload =
      awayMode === 'whole'
        ? { dev_id: who, whole_project: true }
        : { dev_id: who, from_day: Math.max(0, Number(awayFrom) - 1), days: Math.max(1, Number(awayDays)) }
    setAwayBusy(true)
    await run(team, payload)
    if (mounted.current) setAwayBusy(false)
  }

  const clearAway = async () => {
    if (!team) return
    setAwayBusy(true)
    await run(team, null)
    if (mounted.current) setAwayBusy(false)
  }

  const compare = async () => {
    if (!team) return
    const mine = { name: 'Your team', team: clone(team) }
    const others = presets
      .filter((config) => signature(config.team) !== signature(team))
      .map((config) => ({ name: config.name, team: clone(config.team) }))
    const configurations = [mine, ...others].slice(0, 6)
    setComparing(true)
    setCompareError(null)
    try {
      const result = await api.teamCompare(analysis, configurations, startDate)
      if (!mounted.current) return
      setComparison(result)
      onNotice(
        `Compared ${result.rows.length} team configurations. ${result.fastest} is the fastest, finishing ${dayLabel(
          (result.rows.find((row) => row.fastest) || {}).finish_date,
        )}.`,
      )
    } catch (error) {
      if (!mounted.current) return
      logFailure('team-compare', error)
      setCompareError(describe('team', error))
    } finally {
      if (mounted.current) setComparing(false)
    }
  }

  const stale = Boolean(plan && team && planFor !== signature(team))
  const schedule = plan ? plan.schedule : null
  const after = plan && plan.away ? plan.away.schedule : null
  const awayName = useMemo(() => {
    const found = (team || []).find((member) => member.id === (plan && plan.away ? plan.away.dev_id : awayDev))
    return found ? found.name : 'That developer'
  }, [team, plan, awayDev])

  const moved = useMemo(() => {
    if (!schedule || !after) return []
    const before = new Map(schedule.tasks.map((task) => [task.key, task]))
    return after.tasks
      .filter((task) => {
        const was = before.get(task.key)
        if (!was) return true
        return was.who !== task.who || was.start_date !== task.start_date || was.end_date !== task.end_date
      })
      .map((task) => ({ now: task, was: before.get(task.key) || null }))
  }, [schedule, after])

  if (loadError) {
    return (
      <div className="tm">
        <p className="tm-lead">The team simulator could not read this scope. {loadError.sentence}</p>
        <button type="button" className="s-btn s-btn-ghost s-btn-sm" onClick={() => window.location.reload()}>
          Reload the page
        </button>
      </div>
    )
  }

  if (!catalogue || !team) {
    return (
      <div className="tm">
        <p className="tm-lead">Reading the scope and the ready-made teams…</p>
      </div>
    )
  }

  return (
    <div className="tm">
      <header className="tm-head">
        <h3 className="tm-title">Who builds this, and when it lands</h3>
        <p className="tm-lead">
          {plan ? `${plan.scope.tasks} work items` : 'The work items'} worth{' '}
          <strong>{plan ? plan.scope.hours : catalogue.scope.hours} hours</strong> from the effort panel, on the
          dependency graph, given to a team you describe. The hours are not estimated twice and no model is involved:
          the same scope and the same team always give the same calendar.
        </p>
      </header>

      <section className="tm-block" aria-labelledby="tm-team-head">
        <div className="tm-block-head">
          <h4 id="tm-team-head">Your team</h4>
          <span className="tm-block-note">
            {team.length} {plural(team.length, 'developer', 'developers')} ·{' '}
            {team.reduce((sum, member) => sum + (Number(member.hours_per_week) || 0), 0)} h a week
          </span>
        </div>

        <div className="tm-presets">
          <span className="tm-presets-label">Start from a size</span>
          <div className="tm-preset-row">
            {presets.map((config) => (
              <button
                key={config.name}
                type="button"
                className="tm-chip"
                aria-pressed={signature(config.team) === signature(team)}
                onClick={() => applyPreset(config)}
              >
                {config.name}
              </button>
            ))}
          </div>
        </div>

        <ul className="tm-members">
          {team.map((member) => (
            <li key={member.id} className="tm-member">
              <div className="tm-member-top">
                <label className="tm-field tm-field-name">
                  <span className="tm-label">Name</span>
                  <input
                    type="text"
                    value={member.name}
                    maxLength={40}
                    onChange={(event) => editMember(member.id, { name: event.target.value })}
                  />
                </label>
                <label className="tm-field">
                  <span className="tm-label">Experience</span>
                  <select value={member.level} onChange={(event) => editMember(member.id, { level: event.target.value })}>
                    {levels.map((level) => (
                      <option key={level.key} value={level.key}>
                        {level.label}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="tm-field tm-field-hours">
                  <span className="tm-label">Hours a week</span>
                  <input
                    type="number"
                    inputMode="numeric"
                    min="4"
                    max="60"
                    step="1"
                    value={member.hours_per_week}
                    onChange={(event) => editMember(member.id, { hours_per_week: event.target.value })}
                  />
                </label>
                <button
                  type="button"
                  className="s-btn s-btn-ghost s-btn-sm tm-remove"
                  onClick={() => removeMember(member.id)}
                  aria-label={`Remove ${member.name}`}
                >
                  Remove
                </button>
              </div>
              <div className="tm-skills" role="group" aria-label={`Skills for ${member.name}`}>
                <span className="tm-label">Can do</span>
                {disciplines.map((discipline) => (
                  <button
                    key={discipline.key}
                    type="button"
                    className="tm-skill"
                    aria-pressed={(member.skills || []).includes(discipline.key)}
                    onClick={() => toggleSkill(member.id, discipline.key)}
                  >
                    {discipline.label}
                  </button>
                ))}
              </div>
            </li>
          ))}
        </ul>

        <div className="tm-row">
          <button type="button" className="s-btn s-btn-ghost s-btn-sm" onClick={addMember}>
            Add a developer
          </button>
          <label className="tm-field tm-field-date">
            <span className="tm-label">Project starts</span>
            <input
              type="date"
              value={startDate}
              onChange={(event) => {
                setStartDate(event.target.value || todayISO())
                setPlan(null)
                setComparison(null)
              }}
            />
          </label>
        </div>

        <div className="tm-actions">
          <button type="button" className="s-btn s-btn-primary" onClick={() => run(team)} disabled={planning}>
            {planning ? 'Scheduling…' : 'Plan the work'}
          </button>
          {stale ? <span className="tm-stale">The team changed since this plan. Plan again to see the new dates.</span> : null}
        </div>
        {planError ? (
          <p className="tm-error" role="alert">
            {planError.sentence}{' '}
            <button type="button" className="tm-link" onClick={() => run(team)}>
              Try again
            </button>
          </p>
        ) : null}
      </section>

      {schedule ? (
        <section className="tm-block" aria-labelledby="tm-plan-head">
          <div className="tm-block-head">
            <h4 id="tm-plan-head">The plan</h4>
            <span className="tm-block-note">
              {schedule.tasks.length} {plural(schedule.tasks.length, 'task', 'tasks')} scheduled ·{' '}
              {schedule.unassigned.length + schedule.blocked.length} not
            </span>
          </div>

          {schedule.complete ? (
            <div className="tm-hero">
              <div className="tm-hero-main">
                <span className="tm-hero-label">Finishes</span>
                <span className="tm-hero-value">{dayLabel(schedule.finish_date)}</span>
                <span className="tm-hero-sub">
                  {schedule.working_days} working {plural(schedule.working_days, 'day', 'days')} · {schedule.weeks} weeks
                  · from {dayLabel(schedule.start_date)}
                </span>
              </div>
              <div className="tm-hero-cell">
                <span className="tm-hero-cell-label">Scope hours</span>
                <strong className="tm-hero-cell-value">{schedule.hours} h</strong>
              </div>
              <div className="tm-hero-cell">
                <span className="tm-hero-cell-label">Hours worked</span>
                <strong className="tm-hero-cell-value">{schedule.effective_hours} h</strong>
              </div>
              <div className="tm-hero-cell">
                <span className="tm-hero-cell-label">Busiest</span>
                <strong className="tm-hero-cell-value">
                  {pct(Math.max(...schedule.members.map((member) => member.utilisation)))}
                </strong>
              </div>
            </div>
          ) : (
            <div className="tm-warn" role="status">
              <strong>This team cannot cover the scope, so there is no finish date to promise.</strong>
              <span>
                {schedule.unassigned.length + schedule.blocked.length}{' '}
                {plural(schedule.unassigned.length + schedule.blocked.length, 'task has', 'tasks have')} nobody who can do{' '}
                {plural(schedule.unassigned.length + schedule.blocked.length, 'it', 'them')}. Everything else below is
                scheduled for real.
              </span>
            </div>
          )}

          <h5 className="tm-sub">Who does what</h5>
          <div className="tm-table-wrap">
            <table className="tm-table">
              <thead>
                <tr>
                  <th scope="col">Task</th>
                  <th scope="col">Skill</th>
                  <th scope="col">Who</th>
                  <th scope="col">Starts</th>
                  <th scope="col">Ends</th>
                  <th scope="col">Hours</th>
                </tr>
              </thead>
              <tbody>
                {schedule.tasks.map((task) => (
                  <tr key={task.key}>
                    <td data-label="Task">{task.label}</td>
                    <td data-label="Skill">{task.discipline_label}</td>
                    <td data-label="Who">{task.who_name}</td>
                    <td data-label="Starts">{dayLabel(task.start_date)}</td>
                    <td data-label="Ends">{dayLabel(task.end_date)}</td>
                    <td data-label="Hours">{task.hours} h</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <h5 className="tm-sub">Load</h5>
          <ul className="tm-load">
            {schedule.members.map((member) => (
              <li key={member.id} className="tm-load-row">
                <span className="tm-load-name">{member.name}</span>
                <span
                  className="tm-load-track"
                  role="img"
                  aria-label={`${member.name} is loaded to ${pct(member.utilisation)} of the calendar`}
                >
                  <span
                    className="tm-load-fill"
                    style={{ width: `${Math.min(100, Math.round((member.utilisation || 0) * 100))}%` }}
                  />
                </span>
                <span className="tm-load-value">{pct(member.utilisation)}</span>
                <span className="tm-load-note">
                  {member.tasks} {plural(member.tasks, 'task', 'tasks')} · {member.hours} h · {member.level_label}
                </span>
              </li>
            ))}
          </ul>

          {schedule.unassigned.length || schedule.blocked.length ? (
            <div className="tm-gap">
              <h5 className="tm-sub">Nobody on this team can do this</h5>
              <ul className="tm-gap-list">
                {schedule.unassigned.map((item) => (
                  <li key={item.key}>
                    <strong>{item.label}</strong> · {item.discipline_label} · {item.hours} h — {item.reason}
                  </li>
                ))}
                {schedule.blocked.map((item) => (
                  <li key={item.key}>
                    <strong>{item.label}</strong> · waits on {item.waiting_on.join(', ')} — {item.reason}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          <h5 className="tm-sub">What is holding the date</h5>
          {schedule.bottlenecks.length ? (
            <ul className="tm-bottles">
              {schedule.bottlenecks.map((item) => (
                <li key={`${item.kind}-${item.title}`} className={`tm-bottle tm-bottle-${item.severity}`}>
                  <strong className="tm-bottle-title">{item.title}</strong>
                  <span className="tm-bottle-detail">{item.detail}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="tm-note">
              Nothing is stretched: every developer has room, every task has an owner, and no task waited for a free
              pair of hands.
            </p>
          )}

          <details className="tm-more">
            <summary>How these dates are worked out</summary>
            <ul className="tm-assumptions">
              {schedule.assumptions.map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
          </details>
        </section>
      ) : null}

      {schedule ? (
        <section className="tm-block" aria-labelledby="tm-away-head">
          <div className="tm-block-head">
            <h4 id="tm-away-head">If someone is away</h4>
            <span className="tm-block-note">Same scope, same team, one person missing</span>
          </div>
          <div className="tm-away-row">
            <label className="tm-field">
              <span className="tm-label">Developer</span>
              <select value={awayDev} onChange={(event) => setAwayDev(event.target.value)}>
                {team.map((member) => (
                  <option key={member.id} value={member.id}>
                    {member.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="tm-field">
              <span className="tm-label">Away</span>
              <select value={awayMode} onChange={(event) => setAwayMode(event.target.value)}>
                <option value="whole">for the whole project</option>
                <option value="window">for a stretch of it</option>
              </select>
            </label>
            {awayMode === 'window' ? (
              <>
                <label className="tm-field tm-field-small">
                  <span className="tm-label">From working day</span>
                  <input
                    type="number"
                    min="1"
                    max="400"
                    value={awayFrom}
                    onChange={(event) => setAwayFrom(event.target.value)}
                  />
                </label>
                <label className="tm-field tm-field-small">
                  <span className="tm-label">For days</span>
                  <input
                    type="number"
                    min="1"
                    max="200"
                    value={awayDays}
                    onChange={(event) => setAwayDays(event.target.value)}
                  />
                </label>
              </>
            ) : null}
            <button type="button" className="s-btn s-btn-ghost s-btn-sm" onClick={planAway} disabled={awayBusy}>
              {awayBusy ? 'Working…' : 'Simulate the absence'}
            </button>
            {after ? (
              <button type="button" className="s-btn s-btn-ghost s-btn-sm" onClick={clearAway} disabled={awayBusy}>
                Put them back
              </button>
            ) : null}
          </div>

          {after ? (
            <div className="tm-away-result">
              <p className="tm-away-verdict">
                {after.complete ? (
                  <>
                    <strong>
                      {awayName} away: finishes {dayLabel(after.finish_date)}
                    </strong>{' '}
                    · {after.working_days} working {plural(after.working_days, 'day', 'days')},{' '}
                    {plan.away.delta_days === 0
                      ? 'the same as with them in'
                      : `${Math.abs(plan.away.delta_days)} ${plural(Math.abs(plan.away.delta_days), 'day', 'days')} ${
                          plan.away.delta_days > 0 ? 'later' : 'earlier'
                        } than with them in`}
                    .
                  </>
                ) : (
                  <>
                    <strong>{awayName} away: this team cannot cover the scope.</strong>{' '}
                    {after.unassigned.length + after.blocked.length}{' '}
                    {plural(after.unassigned.length + after.blocked.length, 'task has', 'tasks have')} nobody who can do{' '}
                    {plural(after.unassigned.length + after.blocked.length, 'it', 'them')}, so there is no date to
                    promise.
                  </>
                )}
              </p>
              {after.unassigned.length ? (
                <ul className="tm-gap-list">
                  {after.unassigned.map((item) => (
                    <li key={item.key}>
                      <strong>{item.label}</strong> · {item.discipline_label} · {item.hours} h — {item.reason}
                    </li>
                  ))}
                </ul>
              ) : null}
              {moved.length ? (
                <>
                  <h5 className="tm-sub">What moves</h5>
                  <ul className="tm-moves">
                    {moved.slice(0, 10).map(({ now, was }) => (
                      <li key={now.key}>
                        <strong>{now.label}</strong>{' '}
                        {was ? (
                          <>
                            {was.who === now.who
                              ? `${dayLabel(was.end_date)} → ${dayLabel(now.end_date)}`
                              : `${was.who_name} → ${now.who_name}, ${dayLabel(was.end_date)} → ${dayLabel(now.end_date)}`}
                          </>
                        ) : (
                          <>
                            was unscheduled, now {now.who_name}, ending {dayLabel(now.end_date)}
                          </>
                        )}
                      </li>
                    ))}
                  </ul>
                  {moved.length > 10 ? <p className="tm-note">{moved.length - 10} more tasks moved.</p> : null}
                </>
              ) : after.complete ? (
                <p className="tm-note">No task changes hands and no date moves. The team absorbs the absence.</p>
              ) : null}
            </div>
          ) : (
            <p className="tm-note">
              Pick someone and simulate. Their work goes to whoever else can do it; work nobody else can do is reported
              as unscheduled instead of being reassigned to a person who cannot do it.
            </p>
          )}
        </section>
      ) : null}

      <section className="tm-block" aria-labelledby="tm-compare-head">
        <div className="tm-block-head">
          <h4 id="tm-compare-head">Compare team sizes</h4>
          <span className="tm-block-note">Same scope, same start date; only the team changes</span>
        </div>
        <div className="tm-actions">
          <button type="button" className="s-btn s-btn-ghost s-btn-sm" onClick={compare} disabled={comparing}>
            {comparing ? 'Comparing…' : 'Compare configurations'}
          </button>
        </div>
        {compareError ? (
          <p className="tm-error" role="alert">
            {compareError.sentence}{' '}
            <button type="button" className="tm-link" onClick={compare}>
              Try again
            </button>
          </p>
        ) : null}
        {comparison ? (
          <>
            <div className="tm-table-wrap">
              <table className="tm-table tm-table-compare">
                <thead>
                  <tr>
                    <th scope="col">Configuration</th>
                    <th scope="col">Developers</th>
                    <th scope="col">h a week</th>
                    <th scope="col">Finishes</th>
                    <th scope="col">Working days</th>
                    <th scope="col">Busiest</th>
                    <th scope="col">Unscheduled</th>
                  </tr>
                </thead>
                <tbody>
                  {comparison.rows.map((row) => (
                    <tr key={row.name} className={row.fastest ? 'tm-row-fastest' : undefined}>
                      <td data-label="Configuration">
                        {row.name}
                        {row.fastest ? <span className="tm-fastest">fastest</span> : null}
                      </td>
                      <td data-label="Developers">{row.size}</td>
                      <td data-label="h a week">{row.hours_per_week}</td>
                      <td data-label="Finishes">{row.finish_date ? dayLabel(row.finish_date) : '—'}</td>
                      <td data-label="Working days">
                        {row.working_days}
                        {row.delta_days ? ` (+${row.delta_days})` : ''}
                      </td>
                      <td data-label="Busiest">{pct(row.busiest)}</td>
                      <td data-label="Unscheduled">{row.unscheduled}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="tm-note">
              The scope is the same {comparison.rows[0].hours} hours in every row, so what changes is the calendar, not
              the work. {comparison.fastest} finishes first.
            </p>
          </>
        ) : (
          <p className="tm-note">
            The comparison runs your current team against the ready-made sizes, on this scope and this start date. It
            adds no people and changes nothing on the page.
          </p>
        )}
      </section>
    </div>
  )
}
