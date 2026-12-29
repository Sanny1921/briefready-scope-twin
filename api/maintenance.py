"""What the plan costs after it ships: maintenance, debt and vendor dependency.

Everything here is arithmetic over the plan the app already holds - hours,
categories, work items, dependency links - so the same brief produces the same
answer twice. Nothing is invented and no model is called: the numbers are a
stated rule applied to this plan, and the rule is printed beside them.

The honest limit is stated in the answer itself: real maintenance depends on the
team that keeps it and on how often the brief changes, and this panel cannot
know either.
"""
from __future__ import annotations

from typing import Any, Dict, List

# Share of the build hours that comes back every year as upkeep, by what the
# line is. Auth and payments carry the highest rate because they are the lines
# that break in ways customers notice.
UPKEEP_RATE = {
    "Authentication": 0.20,
    "Payments": 0.20,
    "Data & Privacy": 0.18,
    "Admin & Back Office": 0.18,
    "Reporting & Analytics": 0.16,
    "Notifications": 0.14,
    "Data & Integration": 0.16,
    "Subscriptions": 0.18,
    "Shopping Cart": 0.12,
    "Checkout": 0.14,
    "Search": 0.12,
    "Product Catalog": 0.10,
    "Content & Pages": 0.08,
    "Reviews": 0.10,
}
DEFAULT_RATE = 0.12

# Categories that put a third party between the client and their own product.
VENDOR_CATEGORIES = {
    "Payments": "a payment provider holds the money and the settlement schedule",
    "Authentication": "sign-in depends on a provider's uptime and pricing",
    "Notifications": "email or SMS delivery depends on a provider's reputation",
    "Reporting & Analytics": "the numbers depend on a third-party pipeline",
    "Data & Integration": "the data comes from someone else's API",
}

# Lines that grow with traffic rather than staying flat.
SCALING_CATEGORIES = {"Shopping Cart", "Checkout", "Search", "Product Catalog",
                      "Reporting & Analytics", "Data & Integration"}

DEBT_CATEGORIES = {"Payments", "Data & Integration", "Subscriptions", "Admin & Back Office"}


def _requirements(analysis: Dict[str, Any]) -> List[Dict[str, Any]]:
    return [req for req in ((analysis.get("project") or {}).get("requirements") or [])
            if isinstance(req, dict)]


def _hours(req: Dict[str, Any]) -> int:
    effort = req.get("effort") or {}
    for key in ("high", "low"):
        try:
            return int(round(float(effort.get(key))))
        except (TypeError, ValueError):
            continue
    return 0


def _band(hours: int, rate: float) -> Dict[str, int]:
    mid = hours * rate
    return {"low": int(round(mid * 0.8)), "high": int(round(mid * 1.2))}


def _debt(req: Dict[str, Any]) -> Dict[str, str]:
    """How likely this line is to become debt, and the sentence that says why."""
    category = str(req.get("category") or "")
    items = req.get("work_items") or []
    if category in DEBT_CATEGORIES and len(items) >= 3:
        return {"level": "high", "reason": "%s carries %d kinds of work, and each one ages on its own."
                % (req.get("title"), len(items))}
    if category in DEBT_CATEGORIES:
        return {"level": "medium", "reason": "%s is the kind of line that gets patched rather than finished."
                % req.get("title")}
    if len(items) >= 4:
        return {"level": "medium", "reason": "%s is five jobs in one line, so a change to one touches all of them."
                % req.get("title")}
    return {"level": "low", "reason": "Small, self-contained line; nothing here is likely to rot."}


def review(analysis: Dict[str, Any]) -> Dict[str, Any]:
    requirements = _requirements(analysis)
    if not requirements:
        raise ValueError("Analyse a brief before asking what it costs to keep.")

    build_hours = sum(_hours(req) for req in requirements)
    lines: List[Dict[str, Any]] = []
    vendor_lines: List[Dict[str, Any]] = []
    for req in requirements:
        hours = _hours(req)
        category = str(req.get("category") or "")
        rate = UPKEEP_RATE.get(category, DEFAULT_RATE)
        band = _band(hours, rate)
        vendor = VENDOR_CATEGORIES.get(category)
        debt = _debt(req)
        lines.append({
            "requirement_id": req.get("id"),
            "title": req.get("title"),
            "category": category,
            "build_hours": hours,
            "upkeep": band,
            "debt": debt,
            "vendor": vendor or "",
        })
        if vendor:
            vendor_lines.append({
                "requirement_id": req.get("id"),
                "title": req.get("title"),
                "why": vendor,
                "exit": "Replacing it means re-testing %s end to end, not swapping a key." % (req.get("title") or "this line"),
            })

    upkeep_low = sum(line["upkeep"]["low"] for line in lines)
    upkeep_high = sum(line["upkeep"]["high"] for line in lines)
    heavy = sorted(lines, key=lambda line: line["upkeep"]["high"], reverse=True)[:4]

    scaling = [line["title"] for line in lines if line["category"] in SCALING_CATEGORIES][:4]
    if scaling:
        scaling_note = ("%s grow with traffic: the more people use them, the more they cost to run and to watch."
                        % ", ".join(scaling))
    else:
        scaling_note = "Nothing here grows sharply with traffic; the cost of running it stays roughly flat."

    sustainable: List[str] = []
    if vendor_lines:
        sustainable.append("Keep each third-party provider behind one adapter in the code, so a change of vendor is one file, not a rewrite.")
    if any(line["debt"]["level"] == "high" for line in lines):
        sustainable.append("Split the highest-debt line into its own phase, so it can be finished rather than patched.")
    if scaling:
        sustainable.append("Cache the read-heavy parts (%s) before adding servers." % ", ".join(scaling[:2]))
    sustainable.append("Put the upkeep hours in the contract, not in a footnote: %d to %d hours a year is the honest line."
                       % (upkeep_low, upkeep_high))

    return {
        "headline": "%d build hours carry %d to %d hours a year of upkeep, across %d lines that depend on a third party."
                    % (build_hours, upkeep_low, upkeep_high, len(vendor_lines)),
        "rule": "Upkeep is a stated share of each line's build hours, by category (auth and payments the highest at 20 per cent, content the lowest at 8).",
        "totals": {
            "build_hours": build_hours,
            "upkeep_low": upkeep_low,
            "upkeep_high": upkeep_high,
            "vendor_lines": len(vendor_lines),
            "high_debt_lines": len([line for line in lines if line["debt"]["level"] == "high"]),
        },
        "lines": sorted(lines, key=lambda line: line["upkeep"]["high"], reverse=True),
        "heaviest": heavy,
        "vendor_dependencies": vendor_lines,
        "scaling": {"note": scaling_note, "drivers": scaling},
        "sustainable": sustainable,
        "cannot_know": [
            "How often the brief changes: every change re-opens the lines it touches.",
            "Who keeps it: the same plan costs less to maintain with one owner than with none.",
            "Real prices for third-party providers, which change with volume and negotiation.",
        ],
    }
