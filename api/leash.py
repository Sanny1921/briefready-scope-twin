"""Improvement 1: the model on a leash, and the leash is measurable.

Three things live here, and they are the three the round-2 submission
promised:

1. A pinned model. The chain no longer asks Google what models exist and
   improvises from the answer; it uses one configured model first, then a
   fixed list of known-supported fallbacks. Same brief, same model, every
   time, so the extraction can be compared with itself.
2. A strict schema with one repair attempt. A response that does not match the
   contract is sent back to the same model once, with the exact problems
   listed, before the rule path takes over.
3. A confidence floor. A line the model is not sure about is not shown as the
   model's work: it is dropped and the deterministic reader answers instead.

Plus the audit: every call is recorded with what happened to it, so "the model
decided this" is a fact with a row behind it rather than a claim in a document.
"""
from __future__ import annotations

import json
import os
import time
from typing import Any, Dict, List, Optional, Tuple

DEFAULT_PINNED_MODEL = "gemini-3.5-flash-lite"

# Known-supported models, lightest first. This is a fixed list, not a
# discovery result: a fallback may only ever be one of these.
SUPPORTED_MODELS: Tuple[str, ...] = (
    "gemini-3.5-flash-lite",
    "gemini-3.1-flash-lite",
    "gemini-2.5-flash-lite",
    "gemini-flash-lite-latest",
    "gemini-3-flash-preview",
    "gemini-flash-latest",
    "gemini-2.5-flash",
    "gemini-2.0-flash",
)


def pinned_model() -> str:
    """The one model this deployment is configured to use."""
    chosen = (os.environ.get("GEMINI_MODEL") or "").strip()
    return chosen or DEFAULT_PINNED_MODEL


def model_order() -> List[str]:
    """The pinned model first, then the fixed fallbacks. Never discovered."""
    pinned = pinned_model()
    order = [pinned]
    for name in SUPPORTED_MODELS:
        if name != pinned:
            order.append(name)
    return order


def confidence_floor() -> float:
    raw = (os.environ.get("CONFIDENCE_FLOOR") or "").strip()
    try:
        value = float(raw) if raw else 0.55
    except ValueError:
        value = 0.55
    return max(0.0, min(0.95, value))


REQUIRED_FIELDS = ("title", "category", "status", "confidence", "evidence", "assumptions")


def structure_problems(payload: Dict[str, Any], categories: List[str]) -> List[str]:
    """Everything wrong with a response, in words a repair prompt can use.

    Empty list means the shape is acceptable. Content quality (whether the
    evidence is really quoted, whether the category is sensible) is judged
    later, by the normaliser; this function only enforces the contract.
    """
    problems: List[str] = []
    if not isinstance(payload, dict):
        return ["the response was not a JSON object"]
    items = payload.get("requirements")
    if not isinstance(items, list):
        return ["'requirements' must be an array"]
    if not items:
        return ["'requirements' was empty"]

    for index, item in enumerate(items[:20], start=1):
        where = "requirement %d" % index
        if not isinstance(item, dict):
            problems.append("%s is not an object" % where)
            continue
        for field in REQUIRED_FIELDS:
            if field not in item:
                problems.append("%s is missing '%s'" % (where, field))
        title = item.get("title")
        if "title" in item and (not isinstance(title, str) or not title.strip()):
            problems.append("%s has an empty title" % where)
        category = item.get("category")
        if "category" in item and category not in categories:
            problems.append("%s has category %r, which is not one of the allowed categories" % (where, category))
        status = item.get("status")
        if "status" in item and status not in ("confirmed", "unclear", "missing"):
            problems.append("%s has status %r, which must be confirmed, unclear or missing" % (where, status))
        confidence = item.get("confidence")
        if "confidence" in item:
            if not isinstance(confidence, (int, float)) or isinstance(confidence, bool):
                problems.append("%s has a non-numeric confidence" % where)
            elif not 0 <= float(confidence) <= 1:
                problems.append("%s has confidence %s outside 0 to 1" % (where, confidence))
        evidence = item.get("evidence")
        if "evidence" in item and not isinstance(evidence, str):
            problems.append("%s has non-string evidence" % where)
        assumptions = item.get("assumptions")
        if "assumptions" in item and not isinstance(assumptions, list):
            problems.append("%s has assumptions that are not an array" % where)
    return problems


def repair_prompt(problems: List[str]) -> str:
    """The instruction sent back to the same model, once."""
    listed = "\n".join("- " + problem for problem in problems[:12])
    return (
        "Your previous answer did not match the required JSON contract. Fix exactly these problems "
        "and return the corrected JSON only, with no commentary:\n" + listed
    )


def split_by_floor(requirements: List[Dict[str, Any]]) -> Tuple[List[Dict[str, Any]], List[Dict[str, Any]]]:
    """(kept, below_floor) — the floor applied per line, not to the batch."""
    floor = confidence_floor()
    kept: List[Dict[str, Any]] = []
    low: List[Dict[str, Any]] = []
    for item in requirements:
        try:
            value = float(item.get("confidence"))
        except (TypeError, ValueError):
            value = 0.0
        if value >= floor:
            kept.append(item)
        else:
            low.append(item)
    return kept, low


# ---------------------------------------------------------------------------
# The audit trail
# ---------------------------------------------------------------------------

_AUDIT: List[Dict[str, Any]] = []
AUDIT_LIMIT = 200


def record(outcome: str, **fields: Any) -> Dict[str, Any]:
    """Record one extraction call. Returns the row, so a test can assert on it."""
    row: Dict[str, Any] = {
        "at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
        "outcome": outcome,
    }
    for key, value in fields.items():
        if value is not None:
            row[key] = value
    _AUDIT.append(row)
    if len(_AUDIT) > AUDIT_LIMIT:
        del _AUDIT[: len(_AUDIT) - AUDIT_LIMIT]
    path = (os.environ.get("BRIEFREADY_AUDIT_PATH") or "").strip()
    if path:
        try:
            with open(path, "a", encoding="utf-8") as handle:
                handle.write(json.dumps(row) + "\n")
        except OSError:
            pass
    return row


def recent(limit: int = 20) -> List[Dict[str, Any]]:
    return list(_AUDIT[-limit:])


def summary() -> Dict[str, Any]:
    """The numbers the submission quotes, computed from the rows themselves."""
    total = len(_AUDIT)
    repaired = len([row for row in _AUDIT if row.get("outcome") == "repaired"])
    refused = len([row for row in _AUDIT if row.get("outcome") in ("invalid", "refused", "timeout")])
    served = len([row for row in _AUDIT if row.get("outcome") in ("ok", "repaired")])
    low = sum(int(row.get("low_confidence") or 0) for row in _AUDIT)
    return {
        "calls": total,
        "served": served,
        "repaired": repaired,
        "refused": refused,
        "low_confidence_lines": low,
        "floor": confidence_floor(),
        "pinned_model": pinned_model(),
    }
