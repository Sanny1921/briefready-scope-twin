"""BriefReady team simulator - a deterministic schedule for a scope and a team.

The question this answers is not "how long does the work take" - the effort
engine already answers that - but "when does it finish with these people".
Every number here comes from three places and nowhere else:

  * the hours the effort engine already computed for each work item,
  * the dependency graph the requirements already carry,
  * the team the caller describes: who, what they can do, how many hours a
    week, and how experienced they are.

Nothing is sampled, nothing is guessed, and there is no model in this file.
The same scope and the same team always produce the same calendar.

The method is plain list scheduling, the one a person would do on a whiteboard:

  1. Every work item is a task. Two requirements that need the same work item
     share one task, exactly as they share its hours in the effort panel.
  2. A task can start when every task it depends on has finished. The
     dependency comes from the requirements: if requirement B needs
     requirement A, every task of B waits for every task of A.
  3. Tasks are taken in dependency order, longest first. Each one goes to the
     eligible developer who can finish it earliest; ties go to the developer
     carrying fewer hours, then to the lower id, so the answer is stable.
  4. A developer is eligible for a task when their skills include the task's
     discipline. If nobody on the team covers a discipline, the task is not
     scheduled and the panel says so - it is never handed to someone who
     cannot do it.

Assumptions that move the calendar are constants below and are printed in the
panel: a working day is capacity / 5, weekends are not worked, a junior takes
1.3x the hours, a senior 0.85x.
"""
from __future__ import annotations

import datetime
from typing import Any, Dict, Iterable, List, Optional, Tuple

# ---------------------------------------------------------------------------
# Disciplines: the skill a work item needs. Fixed, one per work item key, so a
# task's discipline never depends on who is on the team.
# ---------------------------------------------------------------------------

DISCIPLINES: List[Dict[str, str]] = [
    {"key": "frontend", "label": "Front end"},
    {"key": "backend", "label": "Back end"},
    {"key": "data", "label": "Data"},
    {"key": "devops", "label": "Infrastructure"},
    {"key": "content", "label": "Content"},
]

DISCIPLINE_LABEL = {item["key"]: item["label"] for item in DISCIPLINES}
DISCIPLINE_LABEL["any"] = "Any developer"

# Which discipline each work item in the effort model needs. A key that is not
# here is "any": it is implementation work any developer can pick up.
WORK_DISCIPLINE: Dict[str, str] = {
    "auth_core": "backend",
    "auth_recovery": "backend",
    "catalog_model": "backend",
    "catalog_ui": "frontend",
    "cart_ui": "frontend",
    "order_model": "backend",
    "checkout_flow": "frontend",
    "payment_integration": "backend",
    "billing_engine": "backend",
    "billing_ui": "frontend",
    "webhook_recovery": "backend",
    "search_index": "backend",
    "admin_crud": "frontend",
    "notification_channel": "backend",
    "reviews_core": "backend",
    "reporting_core": "data",
    "integration_core": "backend",
    "infra_core": "devops",
    "page_templates": "frontend",
    "page_copy": "content",
    "seo_basics": "content",
    "mobile_layout": "frontend",
    "enquiry_form": "frontend",
    "other_core": "any",
}

LEVELS: Dict[str, Dict[str, Any]] = {
    "junior": {"label": "Junior", "factor": 1.3, "note": "1.3x the hours: still learning the stack"},
    "mid": {"label": "Mid", "factor": 1.0, "note": "the hours as estimated"},
    "senior": {"label": "Senior", "factor": 0.85, "note": "0.85x the hours: works faster, and unblocks others"},
}
LEVEL_ORDER = ["junior", "mid", "senior"]

DEFAULT_HOURS_PER_WEEK = 40.0
WORKING_DAYS_PER_WEEK = 5
MIN_HOURS_PER_WEEK = 4.0
MAX_HOURS_PER_WEEK = 60.0
MAX_TEAM = 8

LOAD_CEILING = 0.85  # at or above this a developer is the constraint
QUEUE_TOLERANCE = 0.5  # working days of waiting before a task counts as queued

ASSUMPTIONS = [
    "A working day is the developer's weekly hours divided by 5; weekends are not worked.",
    "A junior takes 1.3x the estimated hours, a mid developer the hours as estimated, a senior 0.85x.",
    "Only a developer whose skills cover a task's discipline is eligible for it; nobody is handed work they cannot do.",
    "A task starts after every task it depends on has finished, and only when its developer is free.",
    "The scope and its hours are the effort engine's own numbers, unchanged by the team.",
]


# ---------------------------------------------------------------------------
# Small helpers
# ---------------------------------------------------------------------------

def _hours(value: Any, fallback: float = 0.0) -> float:
    try:
        number = float(value)
    except (TypeError, ValueError):
        return fallback
    if number != number or number in (float("inf"), float("-inf")):  # NaN / inf
        return fallback
    return number


def _round(value: float, places: int = 1) -> float:
    return round(float(value) + 0.0, places)


def _working_day(start: datetime.date, index: int) -> datetime.date:
    """The calendar date of the index-th working day (0 = start, if a weekday)."""
    day = start
    remaining = max(0, int(index))
    while True:
        if day.weekday() < 5:
            if remaining == 0:
                return day
            remaining -= 1
        day += datetime.timedelta(days=1)


def _working_days_between(start: datetime.date, end: datetime.date) -> int:
    if end < start:
        return 0
    count = 0
    day = start
    while day <= end:
        if day.weekday() < 5:
            count += 1
        day += datetime.timedelta(days=1)
    return count


def _day_index(value: float) -> int:
    """The working day a fractional day offset lands on.

    0.5 days of work is all of day 0; 1.0 days of work ends exactly at the end
    of day 0, so the second day is only reached by going past it.
    """
    import math

    return max(0, int(math.floor(float(value) - 1e-9)))


def _parse_date(value: Any) -> datetime.date:
    text = str(value or "").strip()
    if text:
        try:
            return datetime.date.fromisoformat(text[:10])
        except ValueError:
            pass
    return datetime.date.today()


def _clean_name(value: Any, index: int) -> str:
    text = " ".join(str(value or "").split())
    return text[:40] if text else "Developer %d" % index


def _clean_skills(value: Any) -> List[str]:
    keys = set(DISCIPLINE_LABEL) - {"any"}
    chosen: List[str] = []
    if isinstance(value, str):
        value = [part for part in value.replace(";", ",").split(",")]
    if isinstance(value, (list, tuple)):
        for item in value:
            key = str(item or "").strip().lower()
            if key in keys and key not in chosen:
                chosen.append(key)
    return [item["key"] for item in DISCIPLINES if item["key"] in chosen]


def _clean_level(value: Any) -> str:
    key = str(value or "").strip().lower()
    return key if key in LEVELS else "mid"


# ---------------------------------------------------------------------------
# Tasks: the effort engine's work items, with the dependencies they inherit
# ---------------------------------------------------------------------------

def build_tasks(requirements: List[Dict[str, Any]], effort: Dict[str, Any]) -> List[Dict[str, Any]]:
    """One task per work item the effort engine counted, with its dependencies.

    The hours are the effort line's own hours, so the sum of the tasks is
    exactly the total the effort panel shows - shared work counted once.
    """
    by_id = {str(req.get("id")): req for req in requirements}
    tasks: List[Dict[str, Any]] = []
    for line in effort.get("lines", []):
        key = str(line.get("key") or "")
        discipline = WORK_DISCIPLINE.get(key, "any")
        tasks.append(
            {
                "key": key,
                "label": str(line.get("label") or key),
                "hours": _hours(line.get("hours")),
                "discipline": discipline,
                "discipline_label": DISCIPLINE_LABEL.get(discipline, "Any developer"),
                "requirements": [str(r) for r in (line.get("requirements") or [])],
                "depends_on": [],
            }
        )

    # A task of requirement B waits for a task of requirement A when B needs A.
    task_of: Dict[str, List[str]] = {}
    for task in tasks:
        for rid in task["requirements"]:
            task_of.setdefault(rid, []).append(task["key"])
    for task in tasks:
        needs: List[str] = []
        for rid in task["requirements"]:
            req = by_id.get(rid) or {}
            for dependency in req.get("depends_on", []) or []:
                for other in task_of.get(str(dependency), []):
                    if other != task["key"] and other not in needs:
                        needs.append(other)
        task["depends_on"] = sorted(needs)
    return tasks


def task_order(tasks: List[Dict[str, Any]]) -> List[str]:
    """Dependency order, longest task first, key as the final tie-break."""
    by_key = {task["key"]: task for task in tasks}
    remaining = {task["key"]: set(task["depends_on"]) for task in tasks}
    ordered: List[str] = []
    while remaining:
        ready = [key for key, deps in remaining.items() if not deps]
        if not ready:  # a cycle cannot happen upstream, but never loop forever
            ready = list(remaining.keys())
        ready.sort(key=lambda key: (-by_key[key]["hours"], key))
        chosen = ready[0]
        ordered.append(chosen)
        remaining.pop(chosen)
        for deps in remaining.values():
            deps.discard(chosen)
    return ordered


# ---------------------------------------------------------------------------
# Teams
# ---------------------------------------------------------------------------

def normalise_team(raw: Any) -> List[Dict[str, Any]]:
    members: List[Dict[str, Any]] = []
    if not isinstance(raw, (list, tuple)):
        return members
    for index, item in enumerate(raw[:MAX_TEAM], start=1):
        if not isinstance(item, dict):
            continue
        level = _clean_level(item.get("level"))
        hours = _hours(item.get("hours_per_week"), DEFAULT_HOURS_PER_WEEK)
        hours = min(MAX_HOURS_PER_WEEK, max(MIN_HOURS_PER_WEEK, hours))
        members.append(
            {
                "id": str(item.get("id") or "D%d" % index)[:16],
                "name": _clean_name(item.get("name"), index),
                "level": level,
                "level_label": LEVELS[level]["label"],
                "hours_per_week": hours,
                "skills": _clean_skills(item.get("skills")),
            }
        )
    # Ids must be unique or two people share one calendar.
    seen: Dict[str, int] = {}
    for member in members:
        base = member["id"]
        seen[base] = seen.get(base, 0) + 1
        if seen[base] > 1:
            member["id"] = "%s-%d" % (base, seen[base])
    return members


def preset_team(requirements: List[Dict[str, Any]], effort: Dict[str, Any], size: int) -> List[Dict[str, Any]]:
    """A team of `size` developers whose skills cover the scope's own mix.

    Disciplines are handed out biggest first to the developer carrying the
    fewest hours so far, so two developers split the scope instead of one
    hoarding it. A single developer covers everything, because a team of one
    is a real answer to "how long if it is just me".
    """
    size = max(1, min(MAX_TEAM, int(size)))
    tasks = build_tasks(requirements, effort)
    by_discipline: Dict[str, float] = {}
    for task in tasks:
        key = task["discipline"]
        by_discipline[key] = by_discipline.get(key, 0.0) + task["hours"]
    load = sorted(by_discipline.items(), key=lambda item: (-item[1], item[0]))
    skills: List[List[str]] = [[] for _ in range(size)]
    carried = [0.0] * size
    for discipline, hours in load:
        if discipline == "any":
            continue  # any developer can take it, so it needs no owner
        target = min(range(size), key=lambda index: (carried[index], index))
        skills[target].append(discipline)
        carried[target] += hours
    if size == 1:
        skills[0] = [item["key"] for item in DISCIPLINES]
    else:
        # A team bigger than the scope's discipline mix is not a team of idle
        # people: the extra developers take the heaviest discipline, so the
        # biggest task can be split.
        heaviest = load[0][0] if load else "any"
        if heaviest == "any" and len(load) > 1:
            heaviest = load[1][0]
        for index in range(size):
            if not skills[index]:
                skills[index] = [heaviest] if heaviest != "any" else [item["key"] for item in DISCIPLINES]

    members: List[Dict[str, Any]] = []
    for index in range(size):
        if size == 1:
            level = "senior"
        elif index == 0:
            level = "senior"
        elif size == 2:
            level = "mid"
        else:
            level = "mid" if index == 1 else "junior"
        members.append(
            {
                "id": "D%d" % (index + 1),
                "name": "Developer %d" % (index + 1),
                "level": level,
                "hours_per_week": DEFAULT_HOURS_PER_WEEK,
                "skills": [item["key"] for item in DISCIPLINES if item["key"] in skills[index]],
            }
        )
    return members


# ---------------------------------------------------------------------------
# The schedule
# ---------------------------------------------------------------------------

def _away_window(member_id: str, away: Any) -> Optional[Tuple[str, Optional[float], Optional[float]]]:
    """(dev id, first unavailable day, days unavailable) - days None means all of it."""
    if not isinstance(away, dict):
        return None
    if str(away.get("dev_id") or "") != member_id:
        return None
    if away.get("whole_project"):
        return (member_id, None, None)
    days = _hours(away.get("days"), 0.0)
    if days <= 0:
        return None
    from_day = max(0.0, _hours(away.get("from_day"), 0.0))
    return (member_id, from_day, days)


def schedule(
    requirements: List[Dict[str, Any]],
    effort: Dict[str, Any],
    members: List[Dict[str, Any]],
    start_date: Any = None,
    away: Any = None,
) -> Dict[str, Any]:
    """Assign every task and put it on a calendar. Pure function of its inputs."""
    if not members:
        raise ValueError("A team needs at least one developer.")
    start = _parse_date(start_date)
    tasks = build_tasks(requirements, effort)
    if not tasks:
        raise ValueError("This project has no work items to schedule yet.")

    day_hours = {m["id"]: max(1.0, m["hours_per_week"] / WORKING_DAYS_PER_WEEK) for m in members}
    factor = {m["id"]: LEVELS[m["level"]]["factor"] for m in members}
    free_at = {m["id"]: 0.0 for m in members}
    carried = {m["id"]: 0.0 for m in members}
    windows: Dict[str, Optional[Tuple[Optional[float], Optional[float]]]] = {}
    for member in members:
        window = _away_window(member["id"], away)
        windows[member["id"]] = (window[1], window[2]) if window else None

    by_key = {task["key"]: task for task in tasks}
    finished: Dict[str, Optional[float]] = {}
    assigned: List[Dict[str, Any]] = []
    unassigned: List[Dict[str, Any]] = []
    blocked: List[Dict[str, Any]] = []

    for key in task_order(tasks):
        task = by_key[key]
        missing = [dep for dep in task["depends_on"] if finished.get(dep) is None]
        if missing:
            blocked.append(
                {
                    "key": key,
                    "label": task["label"],
                    "discipline": task["discipline"],
                    "discipline_label": task["discipline_label"],
                    "hours": _round(task["hours"]),
                    "waiting_on": sorted(missing),
                    "reason": "waits on work that could not be scheduled",
                }
            )
            finished[key] = None
            continue

        ready = max([finished[dep] or 0.0 for dep in task["depends_on"]] or [0.0])
        candidates = [
            member
            for member in members
            if windows[member["id"]] != (None, None)
            and (task["discipline"] == "any" or task["discipline"] in member["skills"])
        ]
        if not candidates:
            unassigned.append(
                {
                    "key": key,
                    "label": task["label"],
                    "discipline": task["discipline"],
                    "discipline_label": task["discipline_label"],
                    "hours": _round(task["hours"]),
                    "reason": (
                        "nobody on this team covers %s" % task["discipline_label"].lower()
                        if not _window_removes_all(members, windows, task["discipline"])
                        else "the only developer who covers %s is away" % task["discipline_label"].lower()
                    ),
                }
            )
            finished[key] = None
            continue

        best: Optional[Dict[str, Any]] = None
        for member in candidates:
            duration = (task["hours"] * factor[member["id"]]) / day_hours[member["id"]]
            start_at = _fit_around_away(max(ready, free_at[member["id"]]), windows[member["id"]], duration)
            finish_at = start_at + duration
            score = (round(finish_at, 4), round(carried[member["id"]], 4), member["id"])
            if best is None or score < best["score"]:
                best = {
                    "score": score,
                    "member": member,
                    "start": start_at,
                    "finish": finish_at,
                    "duration": duration,
                    "waited": start_at - ready,
                }

        if best is None:  # every candidate is away for the whole project
            unassigned.append(
                {
                    "key": key,
                    "label": task["label"],
                    "discipline": task["discipline"],
                    "discipline_label": task["discipline_label"],
                    "hours": _round(task["hours"]),
                    "reason": "the developers who cover %s are away" % task["discipline_label"].lower(),
                }
            )
            finished[key] = None
            continue
        member = best["member"]
        effective = task["hours"] * factor[member["id"]]
        free_at[member["id"]] = best["finish"]
        carried[member["id"]] += effective
        finished[key] = best["finish"]
        assigned.append(
            {
                "key": key,
                "label": task["label"],
                "discipline": task["discipline"],
                "discipline_label": task["discipline_label"],
                "requirements": task["requirements"],
                "hours": _round(task["hours"]),
                "effective_hours": _round(effective),
                "who": member["id"],
                "who_name": member["name"],
                "level": member["level"],
                "level_label": LEVELS[member["level"]]["label"],
                "depends_on": task["depends_on"],
                "start_day": _round(best["start"], 2),
                "finish_day": _round(best["finish"], 2),
                "start_date": _working_day(start, _day_index(best["start"])).isoformat(),
                "end_date": _working_day(start, _day_index(best["finish"])).isoformat(),
                "waited_days": _round(max(0.0, best["waited"]), 2),
            }
        )

    assigned.sort(key=lambda task: (task["start_day"], task["finish_day"], task["key"]))
    horizon = max([task["finish_day"] for task in assigned] or [0.0])
    working_days = (_day_index(horizon) + 1) if assigned else 0
    finish_date = _working_day(start, working_days - 1) if working_days else start

    member_rows: List[Dict[str, Any]] = []
    for member in members:
        own = [task for task in assigned if task["who"] == member["id"]]
        capacity = working_days * day_hours[member["id"]]
        utilisation = (carried[member["id"]] / capacity) if capacity else 0.0
        member_rows.append(
            {
                "id": member["id"],
                "name": member["name"],
                "level": member["level"],
                "level_label": LEVELS[member["level"]]["label"],
                "hours_per_week": _round(member["hours_per_week"]),
                "skills": member["skills"],
                "skill_labels": [DISCIPLINE_LABEL[key] for key in member["skills"]],
                "tasks": len(own),
                "hours": _round(sum(task["hours"] for task in own)),
                "effective_hours": _round(carried[member["id"]]),
                "utilisation": _round(utilisation, 3),
                "first_start": min([task["start_day"] for task in own]) if own else None,
                "last_end": max([task["finish_day"] for task in own]) if own else None,
                "away": _describe_away(windows.get(member["id"])),
            }
        )

    bottlenecks = _bottlenecks(assigned, member_rows, members, unassigned, blocked)
    critical = _critical_chain(assigned)
    disciplines = _discipline_rows(assigned, unassigned, blocked, members)

    return {
        "start_date": start.isoformat(),
        "finish_date": finish_date.isoformat(),
        "working_days": working_days,
        "weeks": _round(working_days / float(WORKING_DAYS_PER_WEEK), 1),
        "tasks": assigned,
        "unassigned": unassigned,
        "blocked": blocked,
        # A finish date only means something when every task found a developer.
        # When one did not, the panel says which and does not promise a date.
        "complete": not unassigned and not blocked,
        "members": member_rows,
        "bottlenecks": bottlenecks,
        "critical": critical,
        "disciplines": disciplines,
        "hours": _round(sum(task["hours"] for task in tasks)),
        "effective_hours": _round(sum(task["effective_hours"] for task in assigned)),
        "assumptions": ASSUMPTIONS,
    }


def _window_removes_all(members: List[Dict[str, Any]], windows: Dict[str, Any], discipline: str) -> bool:
    """True when someone could do this task but is away for the whole project."""
    for member in members:
        if discipline != "any" and discipline not in member["skills"]:
            continue
        if windows.get(member["id"]) == (None, None):
            return True
    return False


def _fit_around_away(start: float, window: Optional[Tuple[Optional[float], Optional[float]]], duration: float) -> float:
    """Push a task past the window when it would otherwise run through it."""
    if not window:
        return start
    first, days = window
    if first is None or days is None:  # away for the whole project: never free
        return start
    end = first + days
    if start < end and start + duration > first:
        return max(start, end)
    return start


def _describe_away(window: Optional[Tuple[Optional[float], Optional[float]]]) -> Optional[Dict[str, Any]]:
    if not window:
        return None
    first, days = window
    if first is None or days is None:
        return {"whole_project": True, "label": "away for the whole project"}
    return {
        "whole_project": False,
        "from_day": first,
        "days": days,
        "label": "away from working day %d for %d day%s"
        % (int(first) + 1, int(days), "" if int(days) == 1 else "s"),
    }


def _critical_chain(assigned: List[Dict[str, Any]]) -> List[str]:
    """The chain of tasks that decides the finish date, earliest first."""
    if not assigned:
        return []
    by_key = {task["key"]: task for task in assigned}
    last = max(assigned, key=lambda task: (task["finish_day"], task["key"]))
    chain = [last["key"]]
    current = last
    guard = 0
    while current["depends_on"] and guard < 200:
        guard += 1
        options = [by_key[key] for key in current["depends_on"] if key in by_key]
        if not options:
            break
        current = max(options, key=lambda task: (task["finish_day"], task["key"]))
        chain.append(current["key"])
    return list(reversed(chain))


def _bottlenecks(
    assigned: List[Dict[str, Any]],
    member_rows: List[Dict[str, Any]],
    members: List[Dict[str, Any]],
    unassigned: List[Dict[str, Any]],
    blocked: List[Dict[str, Any]],
) -> List[Dict[str, Any]]:
    """What is holding the date, in plain words with the numbers behind it."""
    found: List[Dict[str, Any]] = []

    if unassigned:
        hours = sum(item["hours"] for item in unassigned)
        found.append(
            {
                "kind": "skill",
                "severity": "high",
                "title": (
                    "1 task has nobody who can do it"
                    if len(unassigned) == 1
                    else "%d tasks have nobody who can do it" % len(unassigned)
                ),
                "detail": "%s hours are unscheduled. Add a developer who covers %s."
                % (_round(hours), ", ".join(sorted({item["discipline_label"].lower() for item in unassigned}))),
            }
        )
    if blocked:
        found.append(
            {
                "kind": "blocked",
                "severity": "high",
                "title": (
                    "1 task is stuck behind unscheduled work"
                    if len(blocked) == 1
                    else "%d tasks are stuck behind unscheduled work" % len(blocked)
                ),
                "detail": "The plan cannot place it until the task it depends on has a developer.",
            }
        )

    for row in member_rows:
        if row["utilisation"] >= LOAD_CEILING and row["hours"] > 0:
            found.append(
                {
                    "kind": "load",
                    "severity": "medium",
                    "title": "%s carries %d%% of the calendar" % (row["name"], round(row["utilisation"] * 100)),
                    "detail": "%s of %s hours. A day off moves the finish date."
                    % (_round(row["effective_hours"]), row["level_label"].lower()),
                }
            )

    # A discipline with one owner is a single point of failure, and it is the
    # first thing that breaks when that person is away.
    for discipline in DISCIPLINES:
        key = discipline["key"]
        owners = [member for member in members if key in member["skills"]]
        if len(owners) != 1:
            continue
        hours = sum(task["hours"] for task in assigned if task["discipline"] == key)
        if hours <= 0:
            continue
        found.append(
            {
                "kind": "single-owner",
                "severity": "medium",
                "title": "%s work has one owner" % discipline["label"].lower(),
                "detail": "Only %s covers it, for %s hours. If they are away it cannot be done."
                % (owners[0]["name"], _round(hours)),
            }
        )

    queued = [task for task in assigned if task["waited_days"] >= QUEUE_TOLERANCE]
    if queued:
        worst = max(queued, key=lambda task: (task["waited_days"], task["key"]))
        found.append(
            {
                "kind": "queue",
                "severity": "low",
                "title": (
                    "1 task waited for a free developer"
                    if len(queued) == 1
                    else "%d tasks waited for a free developer" % len(queued)
                ),
                "detail": "The longest wait was %s working days on %s." % (_round(worst["waited_days"]), worst["label"]),
            }
        )

    order = {"high": 0, "medium": 1, "low": 2}
    found.sort(key=lambda item: (order.get(item["severity"], 3), item["title"]))
    return found


def _discipline_rows(
    assigned: List[Dict[str, Any]],
    unassigned: List[Dict[str, Any]],
    blocked: List[Dict[str, Any]],
    members: List[Dict[str, Any]],
) -> List[Dict[str, Any]]:
    rows: List[Dict[str, Any]] = []
    for discipline in DISCIPLINES + [{"key": "any", "label": "Any developer"}]:
        key = discipline["key"]
        done = [task for task in assigned if task["discipline"] == key]
        missed = [task for task in unassigned if task["discipline"] == key]
        owners = [member["name"] for member in members if key == "any" or key in member["skills"]]
        if not done and not missed:
            continue
        rows.append(
            {
                "key": key,
                "label": discipline["label"],
                "hours": _round(sum(task["hours"] for task in done + missed)),
                "tasks": len(done) + len(missed),
                "owners": owners,
                "unscheduled": len(missed),
            }
        )
    return rows


# ---------------------------------------------------------------------------
# The three questions the panel asks
# ---------------------------------------------------------------------------

def _requirements(body: Dict[str, Any]) -> List[Dict[str, Any]]:
    requirements = body.get("requirements")
    if not isinstance(requirements, list) or not requirements:
        raise ValueError("Analyse a brief before planning a team for it.")
    cleaned: List[Dict[str, Any]] = []
    for item in requirements:
        if not isinstance(item, dict):
            continue
        cleaned.append(
            {
                "id": str(item.get("id") or ""),
                "title": str(item.get("title") or ""),
                "category": str(item.get("category") or "Other"),
                "status": str(item.get("status") or "unclear"),
                "depends_on": [str(dep) for dep in (item.get("depends_on") or [])],
                "work_items": [
                    {
                        "key": str(work.get("key") or ""),
                        "label": str(work.get("label") or ""),
                        "hours": _hours(work.get("hours")),
                    }
                    for work in (item.get("work_items") or [])
                    if isinstance(work, dict)
                ],
            }
        )
    if not cleaned:
        raise ValueError("Analyse a brief before planning a team for it.")
    return cleaned


def plan(body: Dict[str, Any], engine: Any) -> Dict[str, Any]:
    """One schedule for one team, with the baseline when someone is away."""
    requirements = _requirements(body)
    effort = engine.compute_effort(requirements)
    if not effort.get("lines"):
        raise ValueError("This project has no work items to schedule yet.")
    members = normalise_team(body.get("team"))
    if not members:
        raise ValueError("Add at least one developer to the team.")
    start_date = body.get("start_date")
    away = body.get("away")

    baseline = schedule(requirements, effort, members, start_date, None)
    result: Dict[str, Any] = {
        "scope": {
            "requirements": len(requirements),
            "tasks": len(effort.get("lines") or []),
            "hours": effort.get("total_hours"),
            "low": effort.get("low"),
            "high": effort.get("high"),
            "note": effort.get("note"),
        },
        "team": {
            "size": len(members),
            "members": [
                {
                    "id": member["id"],
                    "name": member["name"],
                    "level": member["level"],
                    "level_label": LEVELS[member["level"]]["label"],
                    "hours_per_week": _round(member["hours_per_week"]),
                    "skills": member["skills"],
                    "skill_labels": [DISCIPLINE_LABEL[key] for key in member["skills"]],
                }
                for member in members
            ],
            "hours_per_week": _round(sum(member["hours_per_week"] for member in members)),
        },
        "schedule": baseline,
        "away": None,
    }
    if isinstance(away, dict) and away.get("dev_id"):
        after = schedule(requirements, effort, members, start_date, away)
        result["away"] = {
            "dev_id": str(away.get("dev_id")),
            "schedule": after,
            "delta_days": after["working_days"] - baseline["working_days"],
            "delta_hours": _round(after["effective_hours"] - baseline["effective_hours"]),
        }
    return result


def presets(body: Dict[str, Any], engine: Any) -> Dict[str, Any]:
    """Ready-made teams of one to four developers for this scope.

    The skills are handed out from the scope's own discipline mix, so the
    smallest team that covers the work is not invented: it is the scope's
    shape. The panel starts from these and the user edits them.
    """
    requirements = _requirements(body)
    effort = engine.compute_effort(requirements)
    configs: List[Dict[str, Any]] = []
    for size in (1, 2, 3, 4):
        members = preset_team(requirements, effort, size)
        configs.append(
            {
                "name": "%d developer%s" % (size, "" if size == 1 else "s"),
                "team": members,
                "size": size,
            }
        )
    return {
        "configurations": configs,
        "scope": {
            "requirements": len(requirements),
            "tasks": len(effort.get("lines") or []),
            "hours": effort.get("total_hours"),
        },
    }


def compare(body: Dict[str, Any], engine: Any) -> Dict[str, Any]:
    """The same scope across up to four team configurations, side by side."""
    requirements = _requirements(body)
    effort = engine.compute_effort(requirements)
    configs = body.get("configurations")
    if not isinstance(configs, list) or not configs:
        raise ValueError("Add at least one team configuration to compare.")
    start_date = body.get("start_date")
    rows: List[Dict[str, Any]] = []
    for index, config in enumerate(configs[:4], start=1):
        if not isinstance(config, dict):
            continue
        members = normalise_team(config.get("team"))
        if not members:
            continue
        result = schedule(requirements, effort, members, start_date, None)
        rows.append(
            {
                "name": _clean_name(config.get("name"), index),
                "size": len(members),
                "hours_per_week": _round(sum(member["hours_per_week"] for member in members)),
                "finish_date": result["finish_date"],
                "working_days": result["working_days"],
                "weeks": result["weeks"],
                "busiest": max([row["utilisation"] for row in result["members"]] or [0.0]),
                "unscheduled": len(result["unassigned"]) + len(result["blocked"]),
                "bottlenecks": len(result["bottlenecks"]),
                "hours": result["hours"],
            }
        )
    if not rows:
        raise ValueError("None of those team configurations could be scheduled.")
    fastest = min(rows, key=lambda row: (row["working_days"], row["size"]))
    for row in rows:
        row["delta_days"] = row["working_days"] - fastest["working_days"]
        row["fastest"] = row is fastest
    return {"rows": rows, "fastest": fastest["name"], "start_date": _parse_date(start_date).isoformat()}
