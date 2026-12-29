"""Alternative approaches for one requirement: proposed by the model from this
project's own context, then applied by the deterministic engine.

Two jobs, deliberately separate.

`propose()` asks the model what else would deliver the same outcome *here*. The
prompt carries the client's brief, the requirement's own words and evidence,
the work items the plan already gives it, what it depends on, what depends on
it, the other requirements in its category and the status of the rest of the
plan. Nothing is invented locally: when the model cannot answer, the caller
gets an error, not a canned list of options dressed up as analysis.

`apply()` writes a chosen approach into the project. The requirement's work
items become the approach's hours, the dependencies are recomputed from the
category rules, the project's effort range is recomputed from the work items,
and the approach that was there before is kept on the requirement, so the
change can be read back and undone. The apply half never calls a model: it is
arithmetic, so every number on the screen traces back to a work item.
"""
from __future__ import annotations

import copy
import datetime
import sys
import os
from typing import Any, Dict, List, Optional

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import engine  # noqa: E402
import providers  # noqa: E402

MIN_ALTERNATIVES = 2
MAX_ALTERNATIVES = 3
MAX_HOURS = 2000

ALTERNATIVE_SCHEMA: Dict[str, Any] = {
    "type": "object",
    "properties": {
        "alternatives": {
            "type": "array",
            "items": {
                "type": "object",
                "properties": {
                    "name": {"type": "string"},
                    "implementation": {"type": "string"},
                    "advantages": {"type": "array", "items": {"type": "string"}},
                    "tradeoffs": {"type": "array", "items": {"type": "string"}},
                    "privacy": {"type": "array", "items": {"type": "string"}},
                    "effort": {
                        "type": "object",
                        "properties": {
                            "low": {"type": "integer"},
                            "high": {"type": "integer"},
                        },
                        "required": ["low", "high"],
                    },
                    "impact": {
                        "type": "object",
                        "properties": {
                            "dependencies": {"type": "string"},
                            "scope": {"type": "string"},
                            "cost": {"type": "string"},
                            "timeline": {"type": "string"},
                        },
                        "required": ["dependencies", "scope", "cost", "timeline"],
                    },
                },
                "required": ["name", "implementation", "advantages", "tradeoffs", "privacy", "effort", "impact"],
            },
        }
    },
    "required": ["alternatives"],
}

SYSTEM_PROMPT = """You are a senior engineer reviewing one requirement of a client project before the work starts. Your job is to say what else would deliver the same outcome, and what each choice costs.

Return 2 or 3 alternatives. Each one is a different way to reach the same outcome for this project, not a list of technologies.

For each alternative:
- "name": 2 to 6 words, specific to this project ("Database-backed search on the product table"), never a category label ("Modern search") and never the current approach.
- "implementation": 2 to 4 sentences on how it would work here: what the team builds, what it runs on, what the customer sees, and which pieces of this plan it touches.
- "advantages": 2 to 4 short sentences, each a real benefit for this project.
- "tradeoffs": 2 to 4 short sentences on the limits, the added complexity, what gets worse or what is deferred. Never leave this empty: an option with no trade-off is not a real option.
- "privacy": 1 to 3 short sentences on what this approach does with people's data: what it collects or stores, where it lives, who can see it, and what the client has to tell their users. Never leave it empty: every approach has a data consequence, including the ones that collect nothing.
- "effort": {"low": hours, "high": hours}, whole hours for the whole requirement under this approach, including the work of switching. Treat the current estimate in the project context as a reference point, not a target.
- "impact": four short sentences, "dependencies" (what it would need from other requirements), "scope" (what else in the brief moves), "cost" (the hours and what they imply), "timeline" (when it can ship).

Rules:
- Stay inside this project. Use the brief's own words and this requirement's own evidence. Do not invent client facts, prices, vendors or deadlines.
- Do not describe the same approach three times at three sizes. If two options differ only in effort, keep one.
- If the requirement is vague, the alternatives are the ways to settle it, and the implementation says what each one assumes.
- Plain English, British spelling, no marketing language, no emoji, no headings, no numbering inside the strings.
- Return JSON only."""


# ---------------------------------------------------------------------------
# The project context the model is given
# ---------------------------------------------------------------------------

def _requirements(project: Dict[str, Any]) -> List[Dict[str, Any]]:
    items = project.get("requirements")
    return [item for item in items if isinstance(item, dict)] if isinstance(items, list) else []


def _find(project: Dict[str, Any], requirement_id: str) -> Dict[str, Any]:
    for requirement in _requirements(project):
        if requirement.get("id") == requirement_id:
            return requirement
    raise ValueError("No requirement with that id.")


def _hours(items: List[Dict[str, Any]]) -> int:
    return sum(int(item.get("hours") or 0) for item in items)


def current_approach(requirement: Dict[str, Any]) -> Dict[str, Any]:
    """What the plan does for this line today, in the same shape an alternative has."""
    applied = requirement.get("approach") or {}
    items = [item for item in (requirement.get("work_items") or []) if isinstance(item, dict)]
    effort = requirement.get("effort") or engine.requirement_effort(items)
    name = str(applied.get("name") or "").strip()
    if not name:
        labels = [str(item.get("label") or "").strip() for item in items if item.get("label")]
        name = "Build it as planned: " + ", ".join(labels) if labels else "Build it as planned"
    implementation = str(applied.get("implementation") or "").strip()
    if not implementation:
        implementation = (
            "The plan's own work items: " + ", ".join(
                "%s (%s h)" % (item.get("label"), item.get("hours")) for item in items
            ) if items else "No work items are recorded for this line yet."
        )
    return {
        "name": name,
        "implementation": implementation,
        "work_items": [{"label": item.get("label"), "hours": item.get("hours")} for item in items],
        "effort": {"low": int(effort.get("low") or 0), "high": int(effort.get("high") or 0),
                   "hours": _hours(items)},
        "applied": bool(applied),
    }


def _named(project: Dict[str, Any], ids: List[str]) -> List[Dict[str, str]]:
    by_id = {req.get("id"): req for req in _requirements(project)}
    out: List[Dict[str, str]] = []
    for rid in ids:
        found = by_id.get(rid)
        if found:
            out.append({"id": str(found.get("id")), "title": str(found.get("title") or ""),
                        "category": str(found.get("category") or "")})
    return out


def context(analysis: Dict[str, Any], requirement: Dict[str, Any]) -> Dict[str, Any]:
    """Everything the model is allowed to reason from, gathered in one place."""
    project = analysis.get("project") or {}
    requirements = _requirements(project)
    rid = requirement.get("id")
    dependents = [req.get("id") for req in requirements if rid in (req.get("depends_on") or [])]
    siblings = [req.get("id") for req in requirements
                if req.get("id") != rid and req.get("category") == requirement.get("category")]
    keys = {item.get("key") for item in (requirement.get("work_items") or []) if isinstance(item, dict)}
    sharing = [req.get("id") for req in requirements
               if req.get("id") != rid and keys & {item.get("key") for item in (req.get("work_items") or [])
                                                   if isinstance(item, dict)}]
    effort = analysis.get("effort") or engine.compute_effort(requirements)
    statuses: Dict[str, int] = {"confirmed": 0, "unclear": 0, "missing": 0, "proposed": 0}
    for req in requirements:
        key = "proposed" if req.get("proposed") else str(req.get("status") or "unclear")
        statuses[key] = statuses.get(key, 0) + 1
    return {
        "brief": str(project.get("brief") or ""),
        "title": str(project.get("title") or ""),
        "requirements": len(requirements),
        "effort": {"low": int(effort.get("low") or 0), "high": int(effort.get("high") or 0)},
        "statuses": statuses,
        "requirement": {
            "id": rid,
            "title": str(requirement.get("title") or ""),
            "category": str(requirement.get("category") or ""),
            "status": str(requirement.get("status") or "unclear"),
            "confidence": requirement.get("confidence"),
            "evidence": str(requirement.get("evidence") or ""),
            "assumptions": [str(item) for item in (requirement.get("assumptions") or [])],
            "question": str(requirement.get("question") or ""),
        },
        "current": current_approach(requirement),
        "depends_on": _named(project, list(requirement.get("depends_on") or [])),
        "needed_by": _named(project, [str(item) for item in dependents if item]),
        "siblings": _named(project, [str(item) for item in siblings if item]),
        "shares_work_with": _named(project, [str(item) for item in sharing if item]),
    }


def build_prompt(data: Dict[str, Any]) -> str:
    req = data["requirement"]
    current = data["current"]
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
    lines += ["", "THE REQUIREMENT UNDER REVIEW"]
    lines.append('%s "%s" - category %s - status %s' % (req["id"], req["title"], req["category"], req["status"]))
    if req["evidence"]:
        lines.append('What the brief says: "%s"' % req["evidence"])
    else:
        lines.append("What the brief says: nothing names this line directly; it is implied by the rest.")
    if req["assumptions"]:
        lines.append("Assumptions recorded: " + "; ".join(req["assumptions"][:4]))
    if req["question"]:
        lines.append("Open question: " + req["question"])
    lines += ["", "CURRENT APPROACH IN THE PLAN"]
    lines.append(current["name"])
    lines.append(current["implementation"])
    lines.append(
        "Estimate: %d to %d hours (%d hours of work items)"
        % (current["effort"]["low"], current["effort"]["high"], current["effort"]["hours"])
    )
    for group, label in (("depends_on", "Depends on"), ("needed_by", "Needed by"),
                         ("siblings", "Other requirements in the same category"),
                         ("shares_work_with", "Requirements sharing this line's work")):
        items = data.get(group) or []
        if not items:
            lines.append("%s: none" % label)
            continue
        lines.append("%s: %s" % (label, "; ".join('%s "%s" (%s)' % (i["id"], i["title"], i["category"])
                                                  for i in items[:8])))
    lines += ["", "Return the 2 or 3 alternatives as JSON."]
    return "\n".join(lines)


# ---------------------------------------------------------------------------
# Holding the answer to the contract
# ---------------------------------------------------------------------------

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


def _number(value: Any) -> Optional[int]:
    try:
        number = int(round(float(value)))
    except (TypeError, ValueError):
        return None
    if number <= 0 or number > MAX_HOURS:
        return None
    return number


def problems(payload: Any) -> List[str]:
    """Everything wrong with a response, in words a repair prompt can use."""
    if not isinstance(payload, dict):
        return ["the response was not a JSON object"]
    items = payload.get("alternatives")
    if not isinstance(items, list):
        return ["'alternatives' must be an array"]
    if len(items) < MIN_ALTERNATIVES:
        return ["'alternatives' had %d item(s); at least %d are required" % (len(items), MIN_ALTERNATIVES)]
    out: List[str] = []
    for index, item in enumerate(items[:MAX_ALTERNATIVES], start=1):
        where = "alternative %d" % index
        if not isinstance(item, dict):
            out.append("%s is not an object" % where)
            continue
        if len(_text(item.get("name"), 200)) < 3:
            out.append("%s has no name" % where)
        if len(_text(item.get("implementation"), 4000)) < 25:
            out.append("%s has no usable implementation" % where)
        if len(_lines(item.get("advantages"))) < 2:
            out.append("%s has fewer than 2 advantages" % where)
        if len(_lines(item.get("tradeoffs"))) < 2:
            out.append("%s has fewer than 2 trade-offs" % where)
        effort = item.get("effort")
        if not isinstance(effort, dict):
            out.append("%s has no effort object" % where)
        else:
            low, high = _number(effort.get("low")), _number(effort.get("high"))
            if low is None or high is None:
                out.append("%s has effort that is not a pair of positive whole hours" % where)
            elif low > high:
                out.append("%s has effort low above high" % where)
        impact = item.get("impact")
        if not isinstance(impact, dict):
            out.append("%s has no impact object" % where)
        else:
            for field in ("dependencies", "scope", "cost", "timeline"):
                if len(_text(impact.get(field), 600)) < 3:
                    out.append("%s has no impact.%s sentence" % (where, field))
    return out


def clean(payload: Dict[str, Any]) -> List[Dict[str, Any]]:
    """The alternatives, in the shape the screen and the apply step both read."""
    out: List[Dict[str, Any]] = []
    seen: List[str] = []
    for index, item in enumerate((payload.get("alternatives") or [])[:MAX_ALTERNATIVES], start=1):
        name = _text(item.get("name"), 90)
        if name.lower() in seen:
            continue
        seen.append(name.lower())
        low = _number((item.get("effort") or {}).get("low"))
        high = _number((item.get("effort") or {}).get("high"))
        impact = item.get("impact") or {}
        out.append({
            "id": "A%d" % index,
            "name": name,
            "implementation": _text(item.get("implementation"), 900),
            "advantages": _lines(item.get("advantages")),
            "tradeoffs": _lines(item.get("tradeoffs")),
            "privacy": _lines(item.get("privacy")),
            "effort": {"low": low, "high": high, "hours": int(round((low + high) / 2.0))},
            "impact": {
                "dependencies": _text(impact.get("dependencies"), 400),
                "scope": _text(impact.get("scope"), 400),
                "cost": _text(impact.get("cost"), 400),
                "timeline": _text(impact.get("timeline"), 400),
            },
        })
    return out


# ---------------------------------------------------------------------------
# Asking, then asking once more if the answer broke the contract
# ---------------------------------------------------------------------------

def _ask(prompt: str, temperature: float) -> Dict[str, Any]:
    """One trip through the provider chain, with the failure said in plain words.

    The chain's own message names models and HTTP codes, which belongs in the
    log and never on the screen. A person gets one sentence and a Try again.
    """
    try:
        return providers.ask(prompt, ALTERNATIVE_SCHEMA, temperature=temperature, max_output_tokens=2400)
    except Exception as error:  # noqa: BLE001 - every provider failure reads the same to a person
        raise ValueError(
            "The alternative analysis could not run for this requirement just now. Try again in a moment."
        ) from error


def propose(analysis: Dict[str, Any], requirement: Dict[str, Any]) -> Dict[str, Any]:
    """Call the model, hold the answer to the contract, and return it cleaned.

    One repair attempt, exactly like the extractor: the same model is told what
    was wrong and asked again. A second failure is a failure, with a sentence a
    person can read, because a made-up list of options is worse than an error.
    """
    prompt = build_prompt(context(analysis, requirement))
    answer = _ask(prompt, temperature=0.25)
    text = str(answer.get("text") or "")
    import json

    try:
        parsed = json.loads(_strip_fence(text))
    except Exception:  # noqa: BLE001 - a broken answer gets one repair, not a crash
        parsed = None

    found = problems(parsed)
    if found:
        repair = prompt + "\n\nYour previous answer did not match the contract. Fix exactly these problems and return the corrected JSON only:\n- " + "\n- ".join(found[:8])
        answer = _ask(repair, temperature=0.2)
        try:
            parsed = json.loads(_strip_fence(str(answer.get("text") or "")))
        except Exception as error:  # noqa: BLE001
            raise ValueError(
                "The model answered, but not with alternatives this screen could read. Try again."
            ) from error
        found = problems(parsed)
        if found:
            raise ValueError(
                "The model answered, but the alternatives did not hold up: %s. Try again."
                % found[0].rstrip(".")
            )

    alternatives = clean(parsed)
    if len(alternatives) < MIN_ALTERNATIVES:
        raise ValueError("The model returned too few usable alternatives. Try again.")
    return {"alternatives": alternatives, "provider": answer.get("provider"), "model": answer.get("model")}


def _strip_fence(text: str) -> str:
    cleaned = text.strip()
    if cleaned.startswith("```"):
        cleaned = cleaned.split("\n", 1)[1] if "\n" in cleaned else cleaned
        if cleaned.rstrip().endswith("```"):
            cleaned = cleaned.rstrip()[:-3]
    return cleaned.strip()


# ---------------------------------------------------------------------------
# The answer the screen reads
# ---------------------------------------------------------------------------

def _project_facts(analysis: Dict[str, Any]) -> Dict[str, Any]:
    project = analysis.get("project") or {}
    requirements = _requirements(project)
    effort = analysis.get("effort") or engine.compute_effort(requirements)
    statuses: Dict[str, int] = {"confirmed": 0, "unclear": 0, "missing": 0, "proposed": 0}
    for req in requirements:
        key = "proposed" if req.get("proposed") else str(req.get("status") or "unclear")
        statuses[key] = statuses.get(key, 0) + 1
    return {
        "requirements": len(requirements),
        "effort": {"low": int(effort.get("low") or 0), "high": int(effort.get("high") or 0)},
        "statuses": statuses,
        "dependencies": int((analysis.get("metrics") or {}).get("dependencies") or 0),
        "fingerprint": analysis.get("fingerprint"),
    }


def _delta(alternative: Dict[str, Any], current: Dict[str, Any]) -> Dict[str, int]:
    return {
        "low": int(alternative["effort"]["low"]) - int(current["effort"]["low"]),
        "high": int(alternative["effort"]["high"]) - int(current["effort"]["high"]),
    }


def analyse(analysis: Dict[str, Any], requirement_id: str) -> Dict[str, Any]:
    project = analysis.get("project") or {}
    requirement = _find(project, requirement_id)
    current = current_approach(requirement)
    result = propose(analysis, requirement)
    alternatives = []
    for alternative in result["alternatives"]:
        item = dict(alternative)
        item["delta"] = _delta(alternative, current)
        item["applied"] = str((requirement.get("approach") or {}).get("name") or "") == alternative["name"]
        alternatives.append(item)
    return {
        "requirement": {
            "id": requirement.get("id"),
            "title": requirement.get("title"),
            "category": requirement.get("category"),
            "status": requirement.get("status"),
            "effort": current["effort"],
        },
        "current": current,
        "alternatives": alternatives,
        "project": _project_facts(analysis),
        "history": list(requirement.get("approach_history") or []),
        "context_used": {
            "brief": bool(str(project.get("brief") or "").strip()),
            "dependencies": len(requirement.get("depends_on") or []),
            "related": len(context(analysis, requirement)["siblings"]) + len(context(analysis, requirement)["needed_by"]),
        },
    }


# ---------------------------------------------------------------------------
# Applying one, and undoing it
# ---------------------------------------------------------------------------

def _now() -> str:
    return datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def _snapshot(requirement: Dict[str, Any]) -> Dict[str, Any]:
    current = current_approach(requirement)
    return {
        "name": current["name"],
        "implementation": current["implementation"],
        "work_items": copy.deepcopy(requirement.get("work_items") or []),
        "effort": copy.deepcopy(requirement.get("effort") or current["effort"]),
        "depends_on": list(requirement.get("depends_on") or []),
        "approach": copy.deepcopy(requirement.get("approach")) if requirement.get("approach") else None,
    }


def _dependency_map(requirements: List[Dict[str, Any]]) -> Dict[str, List[str]]:
    return {str(req.get("id")): sorted(req.get("depends_on") or []) for req in requirements}


def _dependency_changes(before: Dict[str, List[str]], after: Dict[str, List[str]]) -> Dict[str, List[Dict[str, str]]]:
    added: List[Dict[str, str]] = []
    removed: List[Dict[str, str]] = []
    for rid, deps in after.items():
        for dep in deps:
            if dep not in before.get(rid, []):
                added.append({"from": rid, "to": dep})
    for rid, deps in before.items():
        for dep in deps:
            if dep not in after.get(rid, []):
                removed.append({"from": rid, "to": dep})
    return {"added": added, "removed": removed}


def _envelope(analysis: Dict[str, Any], project: Dict[str, Any], requirement_id: str,
              change: Dict[str, Any]) -> Dict[str, Any]:
    result = engine.rebuild(project)
    result["engine"] = analysis.get("engine") or {"name": project.get("engine", "rules")}
    result["change"] = change
    result["requirement_id"] = requirement_id
    return result


def _signed(value: int) -> str:
    if value > 0:
        return "+%d" % value
    return "%d" % value


def apply(analysis: Dict[str, Any], requirement_id: str, alternative: Dict[str, Any]) -> Dict[str, Any]:
    """Write one approach into the project. The original is kept on the line."""
    project = copy.deepcopy(analysis.get("project") or {})
    requirements = _requirements(project)
    requirement = _find(project, requirement_id)

    name = _text(alternative.get("name"), 90)
    implementation = _text(alternative.get("implementation"), 900)
    effort = alternative.get("effort") or {}
    low = _number(effort.get("low"))
    high = _number(effort.get("high"))
    if not name or not implementation:
        raise ValueError("That approach is missing its name or its implementation.")
    if low is None or high is None:
        raise ValueError("That approach has no usable effort estimate.")
    if low > high:
        low, high = high, low

    before_effort = copy.deepcopy(requirement.get("effort") or {})
    before = _snapshot(requirement)
    project_before = analysis.get("effort") or engine.compute_effort(requirements)
    deps_before = _dependency_map(requirements)

    history = list(requirement.get("approach_history") or [])
    history.append(dict(before, replaced_at=_now()))
    hours = int(round((low + high) / 2.0))
    requirement["approach"] = {
        "name": name,
        "implementation": implementation,
        "advantages": _lines(alternative.get("advantages")),
        "tradeoffs": _lines(alternative.get("tradeoffs")),
        "privacy": _lines(alternative.get("privacy")),
        "impact": {key: _text((alternative.get("impact") or {}).get(key), 400)
                   for key in ("dependencies", "scope", "cost", "timeline")},
        "effort": {"low": low, "high": high},
        "applied_at": _now(),
    }
    requirement["work_items"] = [{
        "key": "alt_%s_%d" % (str(requirement_id).lower(), len(history)),
        "label": name,
        "hours": hours,
        "requirement_id": requirement_id,
    }]
    requirement["effort"] = engine.requirement_effort(requirement["work_items"])
    requirement["approach_history"] = history

    # Re-evaluate the links from the category rules the whole plan is built on,
    # so a requirement that changed its approach cannot keep a stale edge.
    engine.apply_dependencies(requirements)
    deps_after = _dependency_map(requirements)
    project["requirements"] = requirements
    result = engine.rebuild(project)

    change = {
        "action": "applied",
        "requirement_id": requirement_id,
        "from": before["name"],
        "to": name,
        "effort": {
            "before": before_effort or before["effort"],
            "after": requirement["effort"],
            "delta": {
                "low": int(requirement["effort"]["low"]) - int((before_effort or before["effort"]).get("low") or 0),
                "high": int(requirement["effort"]["high"]) - int((before_effort or before["effort"]).get("high") or 0),
            },
        },
        "project_effort": {
            "before": {"low": int(project_before.get("low") or 0), "high": int(project_before.get("high") or 0)},
            "after": {"low": result["effort"]["low"], "high": result["effort"]["high"]},
            "delta": {
                "low": result["effort"]["low"] - int(project_before.get("low") or 0),
                "high": result["effort"]["high"] - int(project_before.get("high") or 0),
            },
        },
        "dependencies": _dependency_changes(deps_before, deps_after),
        "at": requirement["approach"]["applied_at"],
        "original_kept": True,
    }
    change["lines"] = [
        'Approach changed from "%s" to "%s".' % (before["name"], name),
        "This requirement moves from %d\u2013%d h to %d\u2013%d h (%s h)." % (
            int((before_effort or before["effort"]).get("low") or 0),
            int((before_effort or before["effort"]).get("high") or 0),
            requirement["effort"]["low"], requirement["effort"]["high"],
            _signed(change["effort"]["delta"]["low"]),
        ),
        "The project moves from %d\u2013%d h to %d\u2013%d h (%s h)." % (
            change["project_effort"]["before"]["low"], change["project_effort"]["before"]["high"],
            change["project_effort"]["after"]["low"], change["project_effort"]["after"]["high"],
            _signed(change["project_effort"]["delta"]["low"]),
        ),
        ("%d link(s) added and %d removed." % (len(change["dependencies"]["added"]),
                                               len(change["dependencies"]["removed"])))
        if (change["dependencies"]["added"] or change["dependencies"]["removed"])
        else "No dependency changed: the approach stays inside the same category rules.",
    ]
    return _envelope(analysis, project, requirement_id, change)


def undo(analysis: Dict[str, Any], requirement_id: str) -> Dict[str, Any]:
    """Put the approach that was there before back. One step at a time."""
    project = copy.deepcopy(analysis.get("project") or {})
    requirements = _requirements(project)
    requirement = _find(project, requirement_id)
    history = list(requirement.get("approach_history") or [])
    if not history:
        raise ValueError("There is no earlier approach on this requirement to go back to.")

    project_before = analysis.get("effort") or engine.compute_effort(requirements)
    deps_before = _dependency_map(requirements)
    current = _snapshot(requirement)
    restored = history.pop()
    requirement["work_items"] = copy.deepcopy(restored.get("work_items") or [])
    requirement["effort"] = copy.deepcopy(restored.get("effort") or engine.requirement_effort(requirement["work_items"]))
    if restored.get("approach"):
        requirement["approach"] = copy.deepcopy(restored["approach"])
    else:
        requirement.pop("approach", None)
    if history:
        requirement["approach_history"] = history
    else:
        requirement.pop("approach_history", None)

    engine.apply_dependencies(requirements)
    deps_after = _dependency_map(requirements)
    project["requirements"] = requirements
    result = engine.rebuild(project)

    change = {
        "action": "undone",
        "requirement_id": requirement_id,
        "from": current["name"],
        "to": restored["name"],
        "effort": {
            "before": current["effort"],
            "after": requirement["effort"],
            "delta": {
                "low": int(requirement["effort"]["low"]) - int(current["effort"].get("low") or 0),
                "high": int(requirement["effort"]["high"]) - int(current["effort"].get("high") or 0),
            },
        },
        "project_effort": {
            "before": {"low": int(project_before.get("low") or 0), "high": int(project_before.get("high") or 0)},
            "after": {"low": result["effort"]["low"], "high": result["effort"]["high"]},
            "delta": {
                "low": result["effort"]["low"] - int(project_before.get("low") or 0),
                "high": result["effort"]["high"] - int(project_before.get("high") or 0),
            },
        },
        "dependencies": _dependency_changes(deps_before, deps_after),
        "at": _now(),
        "original_kept": bool(history),
    }
    change["lines"] = [
        'Approach put back to "%s".' % restored["name"],
        "This requirement is %d\u2013%d h again." % (requirement["effort"]["low"], requirement["effort"]["high"]),
        "The project is %d\u2013%d h again." % (result["effort"]["low"], result["effort"]["high"]),
    ]
    return _envelope(analysis, project, requirement_id, change)
