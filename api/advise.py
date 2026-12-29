"""The requirement advisor: is this needed, what happens without it, and what
to cut first if the scope has to shrink.

Everything here is computed from the project the app already holds, through the
same engine the Scope Twin uses. Removing a requirement re-runs the engine on
the project without it, so the effort saved and the links lost are differences
between two real runs, not a hand-written estimate.

Alternative approaches are not here. A list of options kept in the repository
is a list of options for the category, not for this project: it cannot know
that this client's search is the one they want to decide later. That half lives
in altways.py, which asks the model with the project in front of it and says so
when it cannot answer.
"""
from __future__ import annotations

from typing import Any, Dict, List, Optional

import engine

CORE_CATEGORIES = ("Authentication", "Checkout", "Payments", "Shopping Cart", "Subscriptions & Billing")

BUSINESS_WEIGHT = {
    "Authentication": "high",
    "Checkout": "high",
    "Payments": "high",
    "Shopping Cart": "high",
    "Subscriptions & Billing": "high",
    "Product Catalog": "medium",
    "Search": "medium",
    "Admin & Back Office": "medium",
    "Notifications": "medium",
    "Content & Pages": "medium",
    "Data & Integration": "medium",
    "Infrastructure": "medium",
    "Reviews": "low",
    "Reporting & Analytics": "low",
    "Other": "low",
}

LEVEL_ORDER = {"essential": 3, "useful": 2, "optional": 1, "undecided": 0}
BUSINESS_ORDER = {"high": 3, "medium": 2, "low": 1}


def _requirements(project: Dict[str, Any]) -> List[Dict[str, Any]]:
    return project.get("requirements") or []


def _dependents(project: Dict[str, Any], requirement_id: str) -> List[Dict[str, Any]]:
    return [req for req in _requirements(project) if requirement_id in (req.get("depends_on") or [])]


def necessity(project: Dict[str, Any], requirement: Dict[str, Any]) -> Dict[str, Any]:
    """How much the plan leans on this requirement, with the reason in words."""
    dependents = _dependents(project, requirement.get("id"))
    count = len(dependents)
    status = str(requirement.get("status") or "missing")
    category = str(requirement.get("category") or "Other")
    reasons: List[str] = []

    if count:
        names = ", ".join(req.get("title", "") for req in dependents[:3])
        reasons.append("%d other requirement%s need%s it first: %s." % (
            count, "" if count == 1 else "s", "s" if count == 1 else "", names))
    if status == "confirmed":
        reasons.append("The brief states it under %s." % category)
    elif status == "unclear":
        reasons.append("The brief mentions it under %s but leaves the detail open." % category)
    else:
        reasons.append("The brief never mentions it.")

    if status == "unclear":
        level = "undecided"
    elif count >= 2:
        level = "essential"
    elif count == 1:
        level = "useful"
    elif status == "confirmed" and category in CORE_CATEGORIES:
        level = "essential"
        reasons.append("It is one of the things this kind of product exists to do.")
    elif status == "confirmed":
        level = "useful"
    else:
        level = "optional"
        reasons.append("Nothing in the plan depends on it yet.")

    return {"level": level, "reasons": reasons, "dependents": [req.get("id") for req in dependents]}


def criticality(project: Dict[str, Any], requirement: Dict[str, Any]) -> Dict[str, Any]:
    """Two axes, because a business-critical line can be technically cheap."""
    dependents = _dependents(project, requirement.get("id"))
    count = len(dependents)
    if count >= 2:
        technical = {"label": "high",
                     "reason": "%d requirements stop working without it." % count}
    elif count == 1:
        technical = {"label": "medium",
                     "reason": "%s stops working without it." % dependents[0].get("title", "One requirement")}
    else:
        technical = {"label": "low", "reason": "Nothing else in the plan depends on it."}

    category = str(requirement.get("category") or "Other")
    weight = BUSINESS_WEIGHT.get(category, "medium")
    status = str(requirement.get("status") or "missing")
    if status == "confirmed" and weight == "high":
        business = {"label": "high", "reason": "The brief names it, and %s is core to this build." % category.lower()}
    elif status == "missing" and weight == "high":
        business = {"label": "medium",
                    "reason": "Not in the brief, but a %s build is hard to sell without it." % category.lower()}
    elif weight == "high":
        business = {"label": "high", "reason": "%s is on the money path." % category}
    elif weight == "medium":
        business = {"label": "medium", "reason": "%s matters to the product but does not stop a sale." % category}
    else:
        business = {"label": "low", "reason": "%s is a nice-to-have at this stage." % category}
    return {"technical": technical, "business": business}


def removal(analysis: Dict[str, Any], requirement_id: str) -> Dict[str, Any]:
    """What the plan loses when this requirement is taken out, by re-running it."""
    project = analysis.get("project") or {}
    requirements = _requirements(project)
    target = next((req for req in requirements if req.get("id") == requirement_id), None)
    if target is None:
        raise ValueError("No requirement with that id.")
    remaining = [req for req in requirements if req.get("id") != requirement_id]
    if not remaining:
        return {
            "breaks": [], "effort_saved": {"low": 0, "high": 0}, "links_lost": 0,
            "risks_introduced": [], "requirements_after": 0,
            "note": "It is the only requirement, so removing it leaves nothing to estimate.",
        }

    after = engine.analyse(project.get("brief") or "", remaining, project.get("engine") or "rules")
    before_effort = analysis.get("effort") or {}
    after_effort = after.get("effort") or {}
    saved_low = int(before_effort.get("low") or 0) - int(after_effort.get("low") or 0)
    saved_high = int(before_effort.get("high") or 0) - int(after_effort.get("high") or 0)
    links_before = int((analysis.get("metrics") or {}).get("dependencies") or 0)
    links_after = int((after.get("metrics") or {}).get("dependencies") or 0)

    breaks = [{"id": req.get("id"), "title": req.get("title")} for req in _dependents(project, requirement_id)]
    existing_risks = {risk.get("title") for risk in analysis.get("risks") or []}
    fresh = [risk for risk in after.get("risks") or [] if risk.get("title") not in existing_risks]
    # A risk belongs to this removal only if it is about this requirement or
    # about something the removal actually breaks. The engine re-reads the whole
    # remaining plan, so its list also holds risks that were always true of the
    # project; those are not consequences of taking one line out.
    removed_title = str(target.get("title") or "").strip().lower()
    removed_category = str(target.get("category") or "").strip().lower()
    broken = [str(item.get("title") or "").strip().lower() for item in breaks]
    broken = [title for title in broken if title]

    def belongs_to_this_removal(risk: Dict[str, Any]) -> bool:
        # Only a risk that names the thing being taken out is a consequence of
        # taking it out. What breaks is already listed as breaks; a risk that
        # merely mentions a broken requirement is still a risk of the project.
        text = ("%s %s" % (risk.get("title") or "", risk.get("reason") or "")).lower()
        if removed_title and removed_title in text:
            return True
        if removed_category and removed_category in text:
            return True
        return False

    introduced = [risk for risk in fresh if belongs_to_this_removal(risk)]

    return {
        "breaks": breaks,
        "effort_saved": {"low": max(0, saved_low), "high": max(0, saved_high)},
        "links_lost": max(0, links_before - links_after),
        "risks_introduced": introduced[:4],
        "requirements_after": len(remaining),
    }


def modification(project: Dict[str, Any], requirement: Dict[str, Any]) -> Dict[str, Any]:
    """What to cut first if the scope has to shrink without losing the outcome."""
    work = requirement.get("work_items") or []
    if len(work) > 1:
        core, rest = work[0], work[1]
        return {"note": "Keep %s and defer %s: the outcome still ships, the rest can follow." % (
            str(core.get("label") or "the core work").lower(),
            str(rest.get("label") or "the rest").lower())}
    return {"note": "It has no separable parts, so cutting it means cutting the outcome it delivers."}


def _cost_from_items(items: List[Dict[str, Any]]) -> Dict[str, Any]:
    """The estimator's own band: the work items, give or take a sixth.

    This is the same arithmetic the engine applies to a requirement's work
    items, so a cost taken from an alternative's item list and a cost taken from
    the plan are comparable without a second estimate.
    """
    total = sum(int(item.get("hours") or 0) for item in items)
    return {"low": int(round(total * 0.833)), "high": int(round(total * 1.167)), "hours": total}


def _cost(project: Dict[str, Any], requirement: Dict[str, Any]) -> Dict[str, Any]:
    """What one requirement costs on its own, from the engine's work items."""
    effort = requirement.get("effort") or {}
    if effort.get("high"):
        return {"low": int(effort.get("low") or 0), "high": int(effort.get("high") or 0),
                "hours": sum(int(item.get("hours") or 0) for item in requirement.get("work_items") or [])}
    return _cost_from_items(requirement.get("work_items") or [])


def shared_note(project: Dict[str, Any], requirement: Dict[str, Any]) -> str:
    """Say so when this line's hours are a share of work another line also uses."""
    keys = {item.get("key") for item in requirement.get("work_items") or []}
    others = [req.get("id") for req in _requirements(project)
              if req.get("id") != requirement.get("id")
              and keys & {item.get("key") for item in req.get("work_items") or []}]
    if not others:
        return ""
    return "Some of this work is shared with %s, so the hours above are this line's share of it." % ", ".join(others[:3])


def advise(analysis: Dict[str, Any], requirement_id: str) -> Dict[str, Any]:
    project = analysis.get("project") or {}
    requirement = next((req for req in _requirements(project) if req.get("id") == requirement_id), None)
    if requirement is None:
        raise ValueError("No requirement with that id.")
    category = str(requirement.get("category") or "Other")
    return {
        "requirement": {
            "id": requirement.get("id"),
            "title": requirement.get("title"),
            "category": category,
            "status": requirement.get("status"),
            "effort": _cost(project, requirement),
        },
        "necessity": necessity(project, requirement),
        "criticality": criticality(project, requirement),
        "consequences": {
            "remove": removal(analysis, requirement_id),
            "modify": modification(project, requirement),
        },
        "shared_note": shared_note(project, requirement),
    }
