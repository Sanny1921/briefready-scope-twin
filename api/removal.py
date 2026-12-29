"""Taking one thing out of the scope, before the decision is made.

Three jobs, deliberately separate, the same way altways.py keeps them apart.

`impact()` is arithmetic on the project the app already holds. The project is
rebuilt without the item - one requirement, or one dependency link - and every
number the panel shows is a difference between two real runs of the same engine:
the hours it saves, the links it loses, the requirements left without their
prerequisite, the risks that appear or go, the decisions that open or close.
Nothing here guesses at what a removal would cost, and nothing here is a
hand-written table of consequences.

`replacements()` asks the model what could take the item's place, with this
brief and this project in front of it, and refuses to answer when the model
cannot. There is no list of canned substitutes in this repository, for the same
reason there is none in altways.py: a list kept in the code is a list for the
category, not for this client.

`apply()` writes the removal (and a chosen replacement) into a project and hands
back the envelope an analysis returns, plus an impact report in the shape the
scenario store already compares. It never calls a model: applying is arithmetic,
so every number on the screen traces back to a work item.

Why only these two kinds of item
--------------------------------
A requirement and a dependency link are both real fields of the project, so a
removal of either survives a save and moves the project's fingerprint. The other
things a plan holds are not: an open decision is derived from its requirement's
category and comes back the moment the project is rebuilt, and an assumption is
not part of the fingerprint, so a scenario built on removing one would compare as
identical to the plan it was taken from. A scenario that looks like a change and
moves no number is worse than no scenario, so the panel offers what it can
actually keep.
"""
from __future__ import annotations

import copy
import json
import os
import sys
from typing import Any, Dict, List, Optional

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import advise  # noqa: E402
import engine  # noqa: E402
import providers  # noqa: E402

KINDS = ("requirement", "dependency")
MAX_HOURS = 2000
MIN_REPLACEMENTS = 2
MAX_REPLACEMENTS = 3

# A replacement that needs no build is a real answer ("take the order on the
# phone and enter it by hand"), so its effort may be zero. It may not be free of
# a decision, which is why the trade-offs are still required.
REPLACEMENT_SCHEMA: Dict[str, Any] = {
    "type": "object",
    "properties": {
        "replacements": {
            "type": "array",
            "items": {
                "type": "object",
                "properties": {
                    "name": {"type": "string"},
                    "implementation": {"type": "string"},
                    "keeps": {"type": "array", "items": {"type": "string"}},
                    "gives_up": {"type": "array", "items": {"type": "string"}},
                    "effort": {
                        "type": "object",
                        "properties": {"low": {"type": "integer"}, "high": {"type": "integer"}},
                        "required": ["low", "high"],
                    },
                },
                "required": ["name", "implementation", "keeps", "gives_up", "effort"],
            },
        }
    },
    "required": ["replacements"],
}

SYSTEM_PROMPT = """You are a senior engineer in a scope meeting. The client's plan is on the table and someone has proposed taking one thing out of it. Your job is to say what could take its place, so the outcome it was there for is not simply lost.

Return 2 or 3 replacements. Each one is a different way to cover what the removed item covered, for this project, not a list of technologies and not the item itself put back under another name.

For each replacement:
- "name": 2 to 6 words, specific to this project ("Take orders by phone and enter them by hand"), never a category label ("Alternative checkout") and never the removed item reworded.
- "implementation": 2 to 4 sentences on how it would work here: what the team builds or does, who does it, what the customer sees, and which parts of this plan it touches.
- "keeps": 2 to 4 short sentences on what of the removed item's outcome still happens. If it covers only part of it, say which part.
- "gives_up": 2 to 4 short sentences on what is lost, what gets slower, what the customer notices and what is deferred. Never leave this empty: a replacement with no cost is not a real option.
- "effort": {"low": hours, "high": hours}, whole hours for the whole replacement including the work of switching to it. A manual or process stand-in that needs no build may be 0 to a few hours of setup; do not inflate it to look like a build.

Rules:
- One of the options may be a manual or process stand-in with no build at all. Say so plainly when it is.
- Stay inside this project. Use the brief's own words and the removed item's own evidence. Do not invent client facts, prices, vendors, deadlines or numbers of staff.
- Do not describe the same replacement three times at three sizes. If two differ only in effort, keep one.
- Do not answer with the removed item unchanged. If nothing can honestly replace it, say what covers the part that matters and what is lost.
- Plain English, British spelling, no marketing language, no emoji, no headings, no numbering inside the strings.
- Return JSON only."""


# ---------------------------------------------------------------------------
# Reading the project
# ---------------------------------------------------------------------------

def _requirements(project: Dict[str, Any]) -> List[Dict[str, Any]]:
    items = project.get("requirements")
    return [item for item in items if isinstance(item, dict)] if isinstance(items, list) else []


def _find(project: Dict[str, Any], requirement_id: Any) -> Dict[str, Any]:
    wanted = str(requirement_id or "").strip()
    for requirement in _requirements(project):
        if str(requirement.get("id")) == wanted:
            return requirement
    raise ValueError("No requirement with that id.")


def _text(value: Any, limit: int = 600) -> str:
    return " ".join(str(value or "").split())[:limit]


def _lines(value: Any, limit: int = 4) -> List[str]:
    if isinstance(value, str):
        value = [value]
    if not isinstance(value, list):
        return []
    out: List[str] = []
    for item in value:
        text = _text(item, 240)
        if text and text not in out:
            out.append(text)
        if len(out) >= limit:
            break
    return out


def _rate(value: Any) -> Optional[float]:
    try:
        number = float(value)
    except (TypeError, ValueError):
        return None
    return number if number > 0 else None


def _hours(items: List[Dict[str, Any]]) -> int:
    return sum(int(item.get("hours") or 0) for item in items)


def _cost(effort: Dict[str, Any], rate: Optional[float]) -> Optional[Dict[str, Any]]:
    if rate is None:
        return None
    low = effort.get("low")
    high = effort.get("high")
    if not isinstance(low, (int, float)) or not isinstance(high, (int, float)):
        return None
    return {"low": int(round(low * rate)), "high": int(round(high * rate)), "rate": rate}


def _signed(value: int) -> str:
    return "+%d" % value if value > 0 else "%d" % value


def _reachable(requirements: List[Dict[str, Any]], start: str, goal: str) -> bool:
    """Can `start` still reach `goal` through the links that are left?"""
    by_id = {str(req.get("id")): [str(dep) for dep in (req.get("depends_on") or [])] for req in requirements}
    seen = {start}
    frontier = [start]
    while frontier:
        current = frontier.pop()
        for nxt in by_id.get(current, []):
            if nxt == goal:
                return True
            if nxt not in seen:
                seen.add(nxt)
                frontier.append(nxt)
    return False


# ---------------------------------------------------------------------------
# What can be taken out, resolved against this project
# ---------------------------------------------------------------------------

def _resolve(project: Dict[str, Any], item: Any) -> Dict[str, Any]:
    """The item the caller asked about, checked against the project it holds.

    The panel sends the fields it drew the row from, not an index into a list the
    server might build in a different order: an id that means one thing on screen
    and another on the server is how the wrong requirement gets removed.
    """
    if not isinstance(item, dict):
        raise ValueError("Say which part of the scope to remove.")
    kind = str(item.get("kind") or "").strip().lower()
    if kind not in KINDS:
        raise ValueError("That is not something this panel can remove.")
    if kind == "requirement":
        requirement = _find(project, item.get("requirement_id") or item.get("id"))
        return {
            "kind": "requirement",
            "id": str(requirement.get("id")),
            "requirement_id": str(requirement.get("id")),
            "title": _text(requirement.get("title"), 200),
            "category": str(requirement.get("category") or ""),
            "status": str(requirement.get("status") or ""),
        }
    from_id = str(item.get("from") or "").strip()
    to_id = str(item.get("to") or "").strip()
    dependent = _find(project, from_id)
    prerequisite = _find(project, to_id)
    if to_id not in [str(dep) for dep in (dependent.get("depends_on") or [])]:
        raise ValueError("Those two requirements are not linked in this project.")
    reason = ""
    for edge in engine.graph_edges(_requirements(project)):
        if str(edge.get("from")) == from_id and str(edge.get("to")) == to_id:
            reason = str(edge.get("reason") or "")
            break
    return {
        "kind": "dependency",
        "id": "dep:%s>%s" % (from_id, to_id),
        "from": from_id,
        "to": to_id,
        "from_title": _text(dependent.get("title"), 200),
        "to_title": _text(prerequisite.get("title"), 200),
        "title": "%s waits for %s" % (_text(dependent.get("title"), 120), _text(prerequisite.get("title"), 120)),
        "reason": reason,
    }


def _without(project: Dict[str, Any], item: Dict[str, Any]) -> Dict[str, Any]:
    """The project with the item taken out, and what that took with it.

    Only the named item changes. The rest of the plan keeps the links it has, so
    a link removed earlier is not quietly restored by re-inferring every edge from
    the category rules.
    """
    requirements = _requirements(project)
    if item["kind"] == "requirement":
        rid = item["requirement_id"]
        target = _find(project, rid)
        remaining = [req for req in requirements if str(req.get("id")) != rid]
        if not remaining:
            raise ValueError(
                "It is the only requirement in the plan, so removing it would leave nothing to estimate."
            )
        dependents = [req for req in remaining if rid in [str(dep) for dep in (req.get("depends_on") or [])]]
        # Read before the links are pruned: after the prune nothing reaches
        # anything, and the count of what sits further down would read zero.
        downstream = engine.downstream_closure(requirements, [rid])
        lost_edges = [
            edge for edge in engine.graph_edges(requirements)
            if str(edge.get("from")) == rid or str(edge.get("to")) == rid
        ]
        for req in remaining:
            deps = [str(dep) for dep in (req.get("depends_on") or [])]
            if rid in deps:
                req["depends_on"] = [dep for dep in deps if dep != rid]
        facts = {
            "removed": {
                "kind": "requirement",
                "id": rid,
                "title": _text(target.get("title"), 200),
                "category": str(target.get("category") or ""),
                "status": str(target.get("status") or ""),
                "evidence": _text(target.get("evidence"), 400),
                "effort": dict(target.get("effort") or engine.requirement_effort(target.get("work_items") or [])),
                "work_items": [
                    {"label": _text(entry.get("label"), 120), "hours": int(entry.get("hours") or 0)}
                    for entry in (target.get("work_items") or [])
                ],
            },
            "breaks": [{"id": str(req.get("id")), "title": _text(req.get("title"), 200)} for req in dependents],
            "downstream": len(downstream),
            "links_lost": len(lost_edges),
            "edges_lost": [
                {"from": str(edge.get("from")), "to": str(edge.get("to")), "reason": str(edge.get("reason") or "")}
                for edge in lost_edges
            ],
            "necessity": advise.necessity(project, target),
            "shared_note": advise.shared_note(project, target),
        }
        project["requirements"] = remaining
        return {"project": project, "facts": facts}

    dependent = _find(project, item["from"])
    deps = [str(dep) for dep in (dependent.get("depends_on") or [])]
    dependent["depends_on"] = [dep for dep in deps if dep != item["to"]]
    facts = {
        "removed": {
            "kind": "dependency",
            "id": item["id"],
            "from": item["from"],
            "to": item["to"],
            "from_title": item["from_title"],
            "to_title": item["to_title"],
            "reason": item["reason"],
        },
        "breaks": [],
        "downstream": 0,
        "links_lost": 1,
        "edges_lost": [{"from": item["from"], "to": item["to"], "reason": item["reason"]}],
        "still_reaches": _reachable(requirements, item["from"], item["to"]),
        "necessity": {},
        "shared_note": "",
    }
    return {"project": project, "facts": facts}


# ---------------------------------------------------------------------------
# The report: what the removal would cause
# ---------------------------------------------------------------------------

def _titles(rows: List[Dict[str, Any]]) -> List[str]:
    out: List[str] = []
    for row in rows:
        title = _text(row.get("title"), 200)
        if title and title not in out:
            out.append(title)
    return out


def _cannot_know(item: Dict[str, Any], facts: Dict[str, Any]) -> List[str]:
    """The honest limits of this panel, in the panel's own voice."""
    common = [
        "Whether the client expects this in the first release. The brief does not say.",
        "What the work would really take. The hours are an illustrative model, not a quote.",
    ]
    if item["kind"] == "requirement":
        extra = [
            "Whether anything outside this plan uses it. The brief is the only record here.",
            "Whether the client would accept the gap once it is named.",
        ]
        if facts.get("downstream"):
            extra.append(
                "How the %d requirement%s further down would be rebuilt without it."
                % (facts["downstream"], "" if facts["downstream"] == 1 else "s")
            )
        return extra + common
    extra = [
        "Whether the two can be built in the other order in practice. The plan records a rule, not the team's calendar.",
        "What it costs to fix if the order turns out to be wrong.",
    ]
    if facts.get("still_reaches"):
        extra.append(
            "Whether the link still matters at all: the plan can reach the same requirement another way."
        )
    return extra + common


def _plan_row(requirements: List[Dict[str, Any]], effort: Dict[str, Any], links: int,
              risks: int, decisions: int, rate: Optional[float]) -> Dict[str, Any]:
    """One column of the comparison: the same seven numbers the sheet shows."""
    count = len(requirements)
    return {
        "requirements": count,
        "links": links,
        "effort": {"low": int(effort.get("low") or 0), "high": int(effort.get("high") or 0)},
        "cost": _cost(effort, rate),
        "complexity": {"links_per_requirement": round(links / count, 2) if count else 0.0,
                       "links": links, "requirements": count},
        "risks": risks,
        "decisions": decisions,
    }


def _report(analysis: Dict[str, Any], item: Dict[str, Any], facts: Dict[str, Any],
            after_project: Dict[str, Any], rate: Optional[float],
            replacement: Optional[Dict[str, Any]] = None) -> Dict[str, Any]:
    """Every number the panel shows, computed from the two runs."""
    before_project = analysis.get("project") or {}
    before_requirements = _requirements(before_project)
    after_requirements = _requirements(after_project)
    before_effort = analysis.get("effort") or engine.compute_effort(before_requirements)
    after_effort = engine.compute_effort(after_requirements)
    before_risks = analysis.get("risks")
    if not isinstance(before_risks, list):
        before_risks = engine.evaluate_risks(before_requirements)
    after_risks = engine.evaluate_risks(after_requirements)
    before_decisions = analysis.get("decisions")
    if not isinstance(before_decisions, list):
        before_decisions = engine.open_decisions(before_requirements)
    after_decisions = engine.open_decisions(after_requirements)
    before_questions = engine.clarification_questions(before_requirements)
    after_questions = engine.clarification_questions(after_requirements)

    before_risk_titles = {str(risk.get("title")) for risk in before_risks}
    after_risk_titles = {str(risk.get("title")) for risk in after_risks}
    risks_added = [risk for risk in after_risks if str(risk.get("title")) not in before_risk_titles]
    risks_removed = [risk for risk in before_risks if str(risk.get("title")) not in after_risk_titles]

    before_decision_texts = {str(entry.get("question")) for entry in before_decisions}
    after_decision_texts = {str(entry.get("question")) for entry in after_decisions}
    decisions_opened = [entry for entry in after_decisions if str(entry.get("question")) not in before_decision_texts]
    decisions_closed = [entry for entry in before_decisions if str(entry.get("question")) not in after_decision_texts]

    before_question_texts = {str(entry.get("question")) for entry in before_questions}
    questions_added = [entry for entry in after_questions if str(entry.get("question")) not in before_question_texts]

    before_links = len(engine.graph_edges(before_requirements))
    after_links = len(engine.graph_edges(after_requirements))

    saved_low = int(before_effort.get("low") or 0) - int(after_effort.get("low") or 0)
    saved_high = int(before_effort.get("high") or 0) - int(after_effort.get("high") or 0)

    notes: List[str] = []
    if item["kind"] == "requirement":
        if facts.get("shared_note"):
            notes.append(facts["shared_note"])
        notes.append("The rest of the plan is untouched: no other requirement is rewired by this.")
    else:
        notes.append("No hours move. A link is an ordering rule, not work of its own.")
        if facts.get("still_reaches"):
            notes.append(
                "%s still reaches %s through another link, so the order does not change; only this stated reason goes."
                % (item["from"], item["to"])
            )
        else:
            notes.append(
                "Nothing else links %s to %s, so it can now be built before it. The plan no longer records why it came second."
                % (item["from"], item["to"])
            )
    if replacement:
        notes.append(
            "The replacement is added as a proposed line with no dependency links yet, so it cannot break anything."
        )

    return {
        "kind": "removal",
        "item": item,
        "removed": facts.get("removed"),
        "replacement": replacement,
        "requirements": {"before": len(before_requirements), "after": len(after_requirements)},
        "links": {"before": before_links, "after": after_links, "lost": max(0, before_links - after_links)},
        # What the comparison reads: the links this change moves, the same thing
        # a saved simulation reports, so a removal and a simulation compare on
        # one meaning rather than two.
        "dependency_count": max(0, before_links - after_links),
        "breaks": facts.get("breaks") or [],
        "downstream": int(facts.get("downstream") or 0),
        "edges_lost": facts.get("edges_lost") or [],
        "still_reaches": bool(facts.get("still_reaches")),
        "necessity": facts.get("necessity") or {},
        "effort": {
            "before": {"low": int(before_effort.get("low") or 0), "high": int(before_effort.get("high") or 0)},
            "after": {"low": int(after_effort.get("low") or 0), "high": int(after_effort.get("high") or 0)},
            "delta": {
                "low": int(after_effort.get("low") or 0) - int(before_effort.get("low") or 0),
                "high": int(after_effort.get("high") or 0) - int(before_effort.get("high") or 0),
            },
            "saved": {"low": saved_low, "high": saved_high},
            "note": engine.EFFORT_NOTE,
        },
        "cost": {
            "before": _cost(before_effort, rate),
            "after": _cost(after_effort, rate),
            "saved": None if rate is None else {"low": int(round(saved_low * rate)),
                                                "high": int(round(saved_high * rate)), "rate": rate},
        },
        "risks": risks_added,
        "risks_removed": risks_removed,
        "decisions": decisions_opened,
        "decisions_closed": decisions_closed,
        "questions": questions_added,
        # The same seven numbers the scenario comparison shows, for the plan as
        # it is and the plan without the item, so "what would this change" is
        # answered beside the removal instead of needing a second scenario saved
        # to stand for the current plan.
        "plan": {
            "before": _plan_row(before_requirements, before_effort, before_links,
                                len(before_risks), len(before_decisions), rate),
            "after": _plan_row(after_requirements, after_effort, after_links,
                               len(after_risks), len(after_decisions), rate),
        },
        "notes": notes,
        "cannot_know": _cannot_know(item, facts),
        "baseline_unchanged": engine.project_fingerprint(before_project)
        == engine.project_fingerprint(analysis.get("project") or {}),
        "fingerprint_after": engine.project_fingerprint(after_project),
        "fingerprint_before": engine.project_fingerprint(before_project),
    }


def _replacement_requirement(project: Dict[str, Any], replacement: Dict[str, Any]) -> Dict[str, Any]:
    """A chosen replacement written in as a proposed line, never as agreed scope."""
    requirements = _requirements(project)
    numbers = [int(str(req.get("id"))[1:]) for req in requirements
               if str(req.get("id", "")).startswith("N") and str(req.get("id"))[1:].isdigit()]
    next_index = max(numbers) + 1 if numbers else 1
    name = _text(replacement.get("name"), 90)
    effort = replacement.get("effort") or {}
    low = _number(effort.get("low"), minimum=0)
    high = _number(effort.get("high"), minimum=0)
    if not name:
        raise ValueError("That replacement has no name.")
    if low is None or high is None:
        raise ValueError("That replacement has no usable effort estimate.")
    if low > high:
        low, high = high, low
    hours = int(round((low + high) / 2.0))
    line = engine.make_requirement(
        rid="N%d" % next_index,
        title=name,
        category="Other",
        status="unclear",
        confidence=0.5,
        evidence=_text(replacement.get("implementation"), 400) or "A replacement proposed for a removed line.",
        assumptions=[],
        source="replacement",
        depends_on=[],
        proposed=True,
        question="",
        provenance=engine.make_provenance(
            "rules", {"confidence": 0.5},
            "The rules pass wrote this line: it is what the app suggests in place of something removed.",
        ),
    )
    line["work_items"] = [{
        "key": "replacement_%d" % next_index,
        "label": name,
        "hours": hours,
        "requirement_id": line["id"],
    }]
    line["effort"] = engine.requirement_effort(line["work_items"])
    line["replacement"] = {
        "name": name,
        "for": _text(replacement.get("for"), 200),
        "implementation": _text(replacement.get("implementation"), 900),
        "keeps": _lines(replacement.get("keeps")),
        "gives_up": _lines(replacement.get("gives_up")),
        "effort": {"low": low, "high": high},
    }
    return line


def _number(value: Any, minimum: int = 1) -> Optional[int]:
    try:
        number = int(round(float(value)))
    except (TypeError, ValueError):
        return None
    if number < minimum or number > MAX_HOURS:
        return None
    return number


def impact(analysis: Dict[str, Any], item: Any, rate: Any = None,
           replacement: Any = None) -> Dict[str, Any]:
    """What taking this out would cause, computed by rebuilding the project."""
    project = analysis.get("project") or {}
    if not _requirements(project):
        raise ValueError("Analyse a brief before taking anything out of it.")
    resolved = _resolve(project, item)
    working = copy.deepcopy(project)
    result = _without(working, resolved)
    chosen = None
    if isinstance(replacement, dict) and str(replacement.get("name") or "").strip():
        chosen = {
            "name": _text(replacement.get("name"), 90),
            "implementation": _text(replacement.get("implementation"), 900),
            "keeps": _lines(replacement.get("keeps")),
            "gives_up": _lines(replacement.get("gives_up")),
            "effort": {
                "low": _number((replacement.get("effort") or {}).get("low"), minimum=0) or 0,
                "high": _number((replacement.get("effort") or {}).get("high"), minimum=0) or 0,
            },
            "for": resolved.get("title", ""),
        }
        if chosen["effort"]["low"] > chosen["effort"]["high"]:
            chosen["effort"]["low"], chosen["effort"]["high"] = (
                chosen["effort"]["high"], chosen["effort"]["low"])
        result["project"]["requirements"].append(_replacement_requirement(result["project"], chosen))
    report = _report(analysis, resolved, result["facts"], result["project"], _rate(rate), chosen)
    return {"item": resolved, "impact": report, "project": result["project"]}


# ---------------------------------------------------------------------------
# What could take its place: the model's half
# ---------------------------------------------------------------------------

def _project_context(analysis: Dict[str, Any]) -> Dict[str, Any]:
    project = analysis.get("project") or {}
    requirements = _requirements(project)
    effort = analysis.get("effort") or engine.compute_effort(requirements)
    statuses: Dict[str, int] = {"confirmed": 0, "unclear": 0, "missing": 0, "proposed": 0}
    for req in requirements:
        key = "proposed" if req.get("proposed") else str(req.get("status") or "unclear")
        statuses[key] = statuses.get(key, 0) + 1
    return {
        "brief": _text(project.get("brief"), 4000),
        "title": _text(project.get("title"), 200),
        "requirements": len(requirements),
        "effort": {"low": int(effort.get("low") or 0), "high": int(effort.get("high") or 0)},
        "statuses": statuses,
    }


def build_prompt(analysis: Dict[str, Any], item: Dict[str, Any], facts: Dict[str, Any]) -> str:
    data = _project_context(analysis)
    project = analysis.get("project") or {}
    requirements = _requirements(project)
    lines: List[str] = [SYSTEM_PROMPT, "", "PROJECT", "Brief: " + data["brief"]]
    lines.append(
        "Size: %d requirements, illustrative effort %d to %d hours"
        % (data["requirements"], data["effort"]["low"], data["effort"]["high"])
    )
    statuses = data["statuses"]
    lines.append(
        "Status mix: %d confirmed, %d unclear, %d missing, %d proposed"
        % (statuses.get("confirmed", 0), statuses.get("unclear", 0),
           statuses.get("missing", 0), statuses.get("proposed", 0))
    )
    lines += ["", "WHAT IS BEING REMOVED"]
    removed = facts.get("removed") or {}
    if item["kind"] == "requirement":
        target = next((req for req in requirements if str(req.get("id")) == item["requirement_id"]), {})
        lines.append('%s "%s" - category %s - status %s' % (
            item["requirement_id"], item["title"], item.get("category") or "", item.get("status") or ""))
        if removed.get("evidence"):
            lines.append('What the brief says: "%s"' % removed["evidence"])
        else:
            lines.append("What the brief says: nothing names this line directly; the rest of the brief implies it.")
        if removed.get("work_items"):
            lines.append("The work the plan gave it: " + "; ".join(
                "%s (%d h)" % (entry["label"], entry["hours"]) for entry in removed["work_items"]))
        necessity = facts.get("necessity") or {}
        if necessity.get("level"):
            lines.append("How much the plan leans on it: %s. %s" % (
                necessity["level"], " ".join(necessity.get("reasons") or [])))
        if facts.get("breaks"):
            lines.append("Removing it would leave these without their prerequisite: " + "; ".join(
                "%s \"%s\"" % (row["id"], row["title"]) for row in facts["breaks"]))
        else:
            lines.append("Nothing else in the plan depends on it.")
        if target.get("assumptions"):
            lines.append("Assumptions recorded on it: " + "; ".join(
                _text(entry, 160) for entry in (target.get("assumptions") or [])[:4]))
        if target.get("question"):
            lines.append("Open question on it: " + _text(target.get("question"), 200))
    else:
        lines.append('%s "%s" waits for %s "%s"' % (
            item["from"], item["from_title"], item["to"], item["to_title"]))
        if item.get("reason"):
            lines.append("Why the plan records the link: " + item["reason"])
        if facts.get("still_reaches"):
            lines.append("The plan can still reach it another way, so this link is not the only ordering.")
        else:
            lines.append("This is the only link between them: without it the second can be built first.")
    effort = facts.get("effort") or {}
    lines += ["", "WHAT THE REMOVAL WOULD DO"]
    lines.append("Hours: %d to %d now, %d to %d without it (saves %d to %d)" % (
        (effort.get("before") or {}).get("low", 0), (effort.get("before") or {}).get("high", 0),
        (effort.get("after") or {}).get("low", 0), (effort.get("after") or {}).get("high", 0),
        (effort.get("saved") or {}).get("low", 0), (effort.get("saved") or {}).get("high", 0)))
    risks = facts.get("risks") or []
    if risks:
        lines.append("Risks it would add: " + "; ".join(_text(risk.get("title"), 120) for risk in risks[:4]))
    else:
        lines.append("Risks it would add: none that the plan's own rules raise.")
    opened = facts.get("decisions") or []
    if opened:
        lines.append("Decisions it would open: " + "; ".join(_text(entry.get("question"), 160) for entry in opened[:4]))
    lines += ["", "Return the 2 or 3 replacements as JSON."]
    return "\n".join(lines)


def problems(payload: Any) -> List[str]:
    """Everything wrong with a response, in words a repair prompt can use."""
    if not isinstance(payload, dict):
        return ["the response was not a JSON object"]
    items = payload.get("replacements")
    if not isinstance(items, list):
        return ["'replacements' must be an array"]
    if len(items) < MIN_REPLACEMENTS:
        return ["'replacements' had %d item(s); at least %d are required"
                % (len(items), MIN_REPLACEMENTS)]
    out: List[str] = []
    for index, item in enumerate(items[:MAX_REPLACEMENTS], start=1):
        where = "replacement %d" % index
        if not isinstance(item, dict):
            out.append("%s is not an object" % where)
            continue
        if len(_text(item.get("name"), 200)) < 3:
            out.append("%s has no name" % where)
        if len(_text(item.get("implementation"), 4000)) < 25:
            out.append("%s has no usable implementation" % where)
        if len(_lines(item.get("keeps"))) < 2:
            out.append("%s has fewer than 2 lines on what it keeps" % where)
        if len(_lines(item.get("gives_up"))) < 2:
            out.append("%s has fewer than 2 lines on what it gives up" % where)
        effort = item.get("effort")
        if not isinstance(effort, dict):
            out.append("%s has no effort object" % where)
        else:
            low = _number(effort.get("low"), minimum=0)
            high = _number(effort.get("high"), minimum=0)
            if low is None or high is None:
                out.append("%s has effort that is not a pair of whole hours" % where)
            elif low > high:
                out.append("%s has effort low above high" % where)
    return out


def clean(payload: Dict[str, Any]) -> List[Dict[str, Any]]:
    out: List[Dict[str, Any]] = []
    seen: List[str] = []
    for index, item in enumerate((payload.get("replacements") or [])[:MAX_REPLACEMENTS], start=1):
        name = _text(item.get("name"), 90)
        if name.lower() in seen:
            continue
        seen.append(name.lower())
        low = _number((item.get("effort") or {}).get("low"), minimum=0)
        high = _number((item.get("effort") or {}).get("high"), minimum=0)
        if low is None or high is None:
            continue
        if low > high:
            low, high = high, low
        out.append({
            "id": "X%d" % index,
            "name": name,
            "implementation": _text(item.get("implementation"), 900),
            "keeps": _lines(item.get("keeps")),
            "gives_up": _lines(item.get("gives_up")),
            "effort": {"low": low, "high": high, "hours": int(round((low + high) / 2.0))},
        })
    return out


def _ask(prompt: str, temperature: float) -> Dict[str, Any]:
    try:
        return providers.ask(prompt, REPLACEMENT_SCHEMA, temperature=temperature, max_output_tokens=2400)
    except Exception as error:  # noqa: BLE001 - every provider failure reads the same to a person
        raise ValueError(
            "What could take its place could not be worked out just now. Try again in a moment."
        ) from error


def _strip_fence(text: str) -> str:
    cleaned = text.strip()
    if cleaned.startswith("```"):
        cleaned = cleaned.split("\n", 1)[1] if "\n" in cleaned else cleaned
        if cleaned.rstrip().endswith("```"):
            cleaned = cleaned.rstrip()[:-3]
    return cleaned.strip()


def replacements(analysis: Dict[str, Any], item: Any, facts: Optional[Dict[str, Any]] = None) -> Dict[str, Any]:
    """Ask what could cover what this item covered. Nothing changes here."""
    project = analysis.get("project") or {}
    if not _requirements(project):
        raise ValueError("Analyse a brief before taking anything out of it.")
    resolved = _resolve(project, item)
    if not isinstance(facts, dict) or not facts:
        facts = impact(analysis, item)["impact"]
    prompt = build_prompt(analysis, resolved, facts)
    answer = _ask(prompt, temperature=0.25)
    try:
        parsed = json.loads(_strip_fence(str(answer.get("text") or "")))
    except Exception:  # noqa: BLE001 - a broken answer gets one repair, not a crash
        parsed = None
    found = problems(parsed)
    if found:
        repair = prompt + (
            "\n\nYour previous answer did not match the contract. Fix exactly these problems and"
            " return the corrected JSON only:\n- " + "\n- ".join(found[:8])
        )
        answer = _ask(repair, temperature=0.2)
        try:
            parsed = json.loads(_strip_fence(str(answer.get("text") or "")))
        except Exception as error:  # noqa: BLE001
            raise ValueError(
                "The model answered, but not with replacements this screen could read. Try again."
            ) from error
        found = problems(parsed)
        if found:
            raise ValueError(
                "The model answered, but the replacements did not hold up: %s. Try again."
                % found[0].rstrip(".")
            )
    cleaned = clean(parsed)
    if len(cleaned) < MIN_REPLACEMENTS:
        raise ValueError("The model returned too few usable replacements. Try again.")
    return {
        "item": resolved,
        "replacements": cleaned,
        "context_used": {
            "brief": bool(_text(project.get("brief"), 4000)),
            "requirements": len(_requirements(project)),
            "breaks": len(facts.get("breaks") or []),
        },
        "provider": answer.get("provider"),
        "model": answer.get("model"),
    }


# ---------------------------------------------------------------------------
# Keeping it: the scenario the comparison already understands
# ---------------------------------------------------------------------------

def _default_name(item: Dict[str, Any], replacement: Optional[Dict[str, Any]]) -> str:
    if item["kind"] == "requirement":
        base = 'Without "%s"' % _text(item.get("title"), 80)
    else:
        base = "Without %s waiting for %s" % (_text(item.get("from_title"), 40), _text(item.get("to_title"), 40))
    if replacement:
        return "%s, with %s" % (base, _text(replacement.get("name"), 60))
    return base


def apply(analysis: Dict[str, Any], item: Any, replacement: Any = None, rate: Any = None,
          name: Any = None) -> Dict[str, Any]:
    """Write the removal (and a replacement) into the project and keep it as a scenario."""
    project = analysis.get("project") or {}
    if not _requirements(project):
        raise ValueError("Analyse a brief before taking anything out of it.")
    preview = impact(analysis, item, rate, replacement)
    resolved = preview["item"]
    after_project = preview["project"]
    report = preview["impact"]
    result = engine.rebuild(after_project)
    result["engine"] = analysis.get("engine") or {"name": after_project.get("engine", "rules")}

    removed = report.get("removed") or {}
    replacement_line = None
    for requirement in _requirements(after_project):
        if requirement.get("replacement"):
            replacement_line = requirement
            break

    saved = report["effort"]["saved"]
    lines: List[str] = []
    if resolved["kind"] == "requirement":
        lines.append('Removed "%s" from the scope.' % resolved["title"])
    else:
        lines.append(
            '"%s" no longer waits for "%s".' % (resolved["from_title"], resolved["to_title"])
        )
    if not saved["low"] and not saved["high"]:
        lines.append(
            "The plan stays at %d\u2013%d h: no hours move, because a link is an ordering rule and not work of its own."
            % (report["effort"]["before"]["low"], report["effort"]["before"]["high"])
        )
    else:
        if saved["low"] >= 0:
            movement = "%d\u2013%d h saved" % (saved["low"], saved["high"])
        else:
            movement = "%d\u2013%d h added" % (-saved["high"], -saved["low"])
        lines.append(
            "The plan moves from %d\u2013%d h to %d\u2013%d h: %s." % (
                report["effort"]["before"]["low"], report["effort"]["before"]["high"],
                report["effort"]["after"]["low"], report["effort"]["after"]["high"],
                movement,
            )
        )
    if report["links"]["lost"]:
        lines.append("%d link%s removed." % (report["links"]["lost"], "" if report["links"]["lost"] == 1 else "s"))
    if report.get("breaks"):
        lines.append("Left without their prerequisite: %s." % ", ".join(_titles(report["breaks"])))
    if replacement_line:
        lines.append(
            '"%s" added in its place as a proposed line (%d\u2013%d h).' % (
                _text(replacement_line.get("title"), 120),
                replacement_line["effort"]["low"], replacement_line["effort"]["high"],
            )
        )

    change = {
        "action": "removed",
        "kind": resolved["kind"],
        "removed": removed,
        "replacement": replacement_line.get("replacement") if replacement_line else None,
        "effort": report["effort"],
        "cost": report["cost"],
        "links": report["links"],
        "lines": lines,
        "at": _now(),
    }
    scenario_name = _text(name, 120) or _default_name(resolved, change["replacement"])
    # The comparison prints this under the scenario's name, so it says what was
    # edited rather than repeating the name it was saved under.
    if resolved["kind"] == "requirement":
        change_text = 'Removed "%s"' % resolved["title"]
    else:
        change_text = "%s no longer waits for %s" % (resolved["from_title"], resolved["to_title"])
    if replacement_line:
        change_text += '; added "%s"' % _text(replacement_line.get("title"), 90)
    result["change"] = change
    result["removal"] = report
    result["scenario"] = {
        "name": scenario_name,
        "change_text": change_text,
        "snapshot": after_project,
        "impact": report,
        "baseline_fingerprint": str(analysis.get("fingerprint") or ""),
    }
    return result


def _now() -> str:
    import datetime
    return datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
