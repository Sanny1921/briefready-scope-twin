"""BriefReady deterministic scope engine.

The LLM (Gemini) is used only to extract requirements from prose and to
classify their ambiguity. Everything below - dependency resolution, graph
traversal, change detection, impact propagation, effort and risk - is plain
deterministic Python, so the same brief always produces the same result.
"""
from __future__ import annotations

import hashlib
import json
import re
from typing import Any, Dict, Iterable, List, Optional, Set, Tuple

CATEGORIES = [
    "Authentication",
    "Product Catalog",
    "Shopping Cart",
    "Checkout",
    "Payments",
    "Subscriptions & Billing",
    "Search",
    "Admin & Back Office",
    "Notifications",
    "Reviews",
    "Reporting & Analytics",
    "Data & Integration",
    "Infrastructure",
    "Content & Pages",
    "Other",
]

STATUSES = ["confirmed", "unclear", "missing"]

EFFORT_NOTE = "Illustrative estimate in engineering hours. Shared work is counted once."
# A second requirement inside the same work item is not free: it adds another
# surface to the same build, so the item grows by this share of its base hours.
EXTRA_REQUIREMENT_SHARE = 0.35

# ---------------------------------------------------------------------------
# Work items: the deterministic effort model.
# Each requirement is made of work items. Two requirements that need the same
# work item share it, so it is only ever counted once.
# ---------------------------------------------------------------------------

WORK_ITEMS: Dict[str, List[Dict[str, Any]]] = {
    "Authentication": [
        {"key": "auth_core", "label": "Account sign-up, sign-in and session handling", "hours": 18},
        {"key": "auth_recovery", "label": "Password reset and account recovery", "hours": 6},
    ],
    "Product Catalog": [
        {"key": "catalog_model", "label": "Product and category data model", "hours": 8},
        {"key": "catalog_ui", "label": "Product listing and product detail views", "hours": 12},
    ],
    "Shopping Cart": [
        {"key": "cart_ui", "label": "Cart add/update/remove flows", "hours": 9},
        {"key": "order_model", "label": "Order and line-item data model", "hours": 10},
    ],
    "Checkout": [
        {"key": "checkout_flow", "label": "Checkout flow and address capture", "hours": 12},
        {"key": "order_model", "label": "Order and line-item data model", "hours": 10},
    ],
    "Payments": [
        {"key": "payment_integration", "label": "Payment provider integration and payment state", "hours": 20},
    ],
    "Subscriptions & Billing": [
        {"key": "billing_engine", "label": "Recurring billing engine and subscription state", "hours": 14},
        {"key": "billing_ui", "label": "Subscription management screens", "hours": 6},
        {"key": "webhook_recovery", "label": "Billing webhooks and failed-payment recovery", "hours": 5},
        {"key": "payment_integration", "label": "Payment provider integration and payment state", "hours": 20},
    ],
    "Search": [
        {"key": "search_index", "label": "Search indexing and query", "hours": 12},
    ],
    "Admin & Back Office": [
        {"key": "admin_crud", "label": "Admin CRUD screens and permissions", "hours": 16},
    ],
    "Notifications": [
        {"key": "notification_channel", "label": "Transactional email and notification delivery", "hours": 10},
    ],
    "Reviews": [
        {"key": "reviews_core", "label": "Review capture, moderation and display", "hours": 12},
    ],
    "Reporting & Analytics": [
        {"key": "reporting_core", "label": "Reporting queries and dashboards", "hours": 14},
    ],
    "Data & Integration": [
        {"key": "integration_core", "label": "Third-party integration plumbing", "hours": 14},
    ],
    "Infrastructure": [
        {"key": "infra_core", "label": "Environments, deployment and monitoring", "hours": 12},
    ],
    "Content & Pages": [
        {"key": "page_templates", "label": "Page templates and shared layout", "hours": 12},
        {"key": "page_copy", "label": "Copy and content entry", "hours": 6},
        {"key": "seo_basics", "label": "Titles, descriptions and crawl basics", "hours": 5},
        {"key": "mobile_layout", "label": "Phone and tablet layout", "hours": 8},
        {"key": "enquiry_form", "label": "Enquiry form and delivery of submissions", "hours": 6},
    ],
    "Other": [
        {"key": "other_core", "label": "Requirement implementation", "hours": 10},
    ],
}

# ---------------------------------------------------------------------------
# Dependency rules: which category needs which. Deterministic, explainable.
# ---------------------------------------------------------------------------

DEPENDENCY_RULES: List[Tuple[str, str, str]] = [
    ("Shopping Cart", "Product Catalog", "Cart lines reference catalog products"),
    ("Shopping Cart", "Authentication", "Cart is tied to a signed-in user"),
    ("Checkout", "Shopping Cart", "Checkout consumes the cart"),
    ("Checkout", "Product Catalog", "Checkout prices and validates catalog items"),
    ("Checkout", "Authentication", "Checkout needs a buyer identity"),
    ("Payments", "Checkout", "Payment is collected at checkout"),
    ("Payments", "Authentication", "Payment is tied to a customer account"),
    ("Subscriptions & Billing", "Payments", "Recurring charges run through the payment provider"),
    ("Subscriptions & Billing", "Authentication", "Subscription is tied to a customer account"),
    ("Subscriptions & Billing", "Checkout", "First charge and plan selection happen in checkout"),
    ("Search", "Product Catalog", "Search indexes catalog content"),
    ("Reviews", "Product Catalog", "Reviews attach to catalog products"),
    ("Reviews", "Authentication", "Reviews are authored by signed-in users"),
    ("Admin & Back Office", "Product Catalog", "Admin maintains catalog data"),
    ("Admin & Back Office", "Authentication", "Admin access is role-gated"),
    ("Admin & Back Office", "Subscriptions & Billing", "Admin needs subscription state to support customers"),
    ("Notifications", "Checkout", "Order notifications follow checkout"),
    ("Notifications", "Subscriptions & Billing", "Billing events trigger customer notifications"),
    ("Reporting & Analytics", "Checkout", "Reports read order data"),
    ("Reporting & Analytics", "Subscriptions & Billing", "Reports read subscription and revenue data"),
    ("Data & Integration", "Payments", "Integrations read payment state"),
    ("Infrastructure", "Authentication", "Auth secrets and sessions live in the deployed environment"),
    # Universal rules. A brief whose scope sits in one or two categories - an
    # agency site, a booking flow, a content product - would otherwise draw no
    # graph at all, and a graph with no edges reads as a broken feature rather
    # than a small project. These hold for any product that has the pair.
    ("Other", "Authentication", "Anything private is reached through a signed-in identity"),
    ("Admin & Back Office", "Other", "Admin manages the product's own records"),
    ("Reporting & Analytics", "Admin & Back Office", "Reports read the data the admin screens maintain"),
    ("Reporting & Analytics", "Content & Pages", "Reports read what the product publishes"),
    ("Infrastructure", "Content & Pages", "The deployed environment serves the pages"),
    ("Bookings & Scheduling", "Authentication", "A booking is held against a person"),
    ("Admin & Back Office", "Bookings & Scheduling", "Admin sees and manages the bookings"),
]

# ---------------------------------------------------------------------------
# Risk library: rule-based, no LLM involved.
# ---------------------------------------------------------------------------

RISK_RULES: Dict[str, List[Dict[str, str]]] = {
    "Subscriptions & Billing": [
        {"title": "Failed recurring charges", "reason": "Recurring charges fail silently without dunning and retry logic.", "severity": "high"},
        {"title": "Refunds and proration", "reason": "Upgrades, downgrades and cancellations need proration rules before billing goes live.", "severity": "medium"},
        {"title": "Provider support for recurring billing", "reason": "The current payment provider may not support mandates, recurring charges or the required currencies.", "severity": "high"},
        {"title": "Tax on recurring invoices", "reason": "Each renewal is a separate taxable event in most jurisdictions.", "severity": "medium"},
    ],
    "Payments": [
        {"title": "Provider fees and settlement", "reason": "Fees and settlement timing change unit economics and payout flow.", "severity": "medium"},
        {"title": "Payment state drift", "reason": "Orders can diverge from the provider's state without webhook reconciliation.", "severity": "high"},
    ],
    "Authentication": [
        {"title": "Account recovery gaps", "reason": "Locked-out users need a recovery path that does not create a support burden.", "severity": "medium"},
    ],
    "Checkout": [
        {"title": "Checkout abandonment", "reason": "Extra steps in checkout reduce completion rates.", "severity": "low"},
    ],
    "Admin & Back Office": [
        {"title": "Privilege scope", "reason": "Admin actions on customer money need role limits and an audit trail.", "severity": "medium"},
    ],
    "Notifications": [
        {"title": "Deliverability", "reason": "Transactional email needs domain authentication to avoid spam filtering.", "severity": "low"},
    ],
    "Search": [
        {"title": "Relevance quality", "reason": "Search relevance needs tuning and test data before it feels useful.", "severity": "low"},
    ],
    "Reporting & Analytics": [
        {"title": "Metric definitions", "reason": "Reports disagree with each other when definitions are not fixed up front.", "severity": "low"},
    ],
}

# ---------------------------------------------------------------------------
# Open decisions per category. These become clarification questions.
# ---------------------------------------------------------------------------

DECISION_RULES: Dict[str, List[str]] = {
    "Subscriptions & Billing": [
        "Monthly, yearly or both billing cycles?",
        "Which payment provider supports recurring billing for this market?",
        "What happens when a recurring charge fails?",
        "Can customers pause, upgrade or cancel at any time?",
    ],
    "Payments": [
        "Which payment provider and which payment methods?",
        "Who absorbs the transaction fee?",
    ],
    "Authentication": [
        "Which sign-in methods are required (email, phone, social)?",
    ],
    "Product Catalog": [
        "How many products and categories at launch, and who maintains them?",
    ],
    "Checkout": [
        "Which shipping destinations and tax rules apply at checkout?",
    ],
    "Admin & Back Office": [
        "Who needs admin access and which actions can they take?",
    ],
    "Notifications": [
        "Which events must notify the customer, and over which channel?",
    ],
    "Content & Pages": [
        "Who writes the copy and supplies the images?",
        "How many pages are in scope at launch?",
    ],
    "Other": [
        "What does done look like for this requirement?",
    ],
}

DEFAULT_DECISIONS = ["What is the delivery timeline and who signs off on scope?"]


# ---------------------------------------------------------------------------
# Small helpers
# ---------------------------------------------------------------------------

def _clamp(value: float, low: float, high: float) -> float:
    return max(low, min(high, value))


def _clean(text: str) -> str:
    return " ".join(str(text or "").split())


def _round_hours(hours: float) -> int:
    return int(round(hours))


def project_fingerprint(project: Dict[str, Any]) -> str:
    """Stable hash of the baseline, used to prove the original is untouched.

    A chosen approach is part of it, because applying an alternative changes
    what the project is and the header's baseline number has to move with it.
    The key is only added when there is one, so a project with no approach
    applied hashes exactly as it did before this field existed.
    """
    lines: List[Dict[str, Any]] = []
    for r in project.get("requirements", []):
        line = {
            "id": r["id"],
            "title": r["title"],
            "category": r["category"],
            "status": r["status"],
            "depends_on": sorted(r.get("depends_on", [])),
        }
        approach = (r.get("approach") or {}).get("name")
        if approach:
            line["approach"] = approach
        lines.append(line)
    payload = {"brief": project.get("brief", ""), "requirements": lines}
    raw = json.dumps(payload, sort_keys=True, separators=(",", ":")).encode("utf-8")
    return hashlib.sha256(raw).hexdigest()[:12]


# ---------------------------------------------------------------------------
# Requirements
# ---------------------------------------------------------------------------

# ---------------------------------------------------------------------------
# Provenance (improvement 1)
# ---------------------------------------------------------------------------
# Every requirement says which half of the system produced it: the reader
# decided the words, the confidence and the status; the engine computed the
# dependencies, the effort, the risks and the question. The interface shows the
# two lists side by side so a reader can check the claim line by line.

READER_FIELDS = ("title", "category", "status", "confidence", "evidence", "assumptions")
ENGINE_FIELDS = ("depends_on", "effort", "risks", "question")


def make_provenance(reader: str, item: Optional[Dict[str, Any]] = None, reason: str = "") -> Dict[str, Any]:
    data: Dict[str, Any] = {
        "reader": "model" if reader == "ai" else "rules",
        "reader_fields": list(READER_FIELDS),
        "engine_fields": list(ENGINE_FIELDS),
    }
    item = item or {}
    try:
        data["confidence"] = round(float(item.get("confidence")), 2)
    except (TypeError, ValueError):
        pass
    if item.get("repaired"):
        data["repaired"] = True
    if reason:
        data["reason"] = reason
    return data


def make_requirement(
    rid: str,
    title: str,
    category: str,
    status: str,
    confidence: float,
    evidence: str,
    assumptions: Optional[List[str]] = None,
    source: str = "brief",
    depends_on: Optional[List[str]] = None,
    proposed: bool = False,
    question: Optional[str] = None,
    provenance: Optional[Dict[str, Any]] = None,
) -> Dict[str, Any]:
    category = category if category in CATEGORIES else "Other"
    status = status if status in STATUSES else "unclear"
    items = [dict(item, requirement_id=rid) for item in WORK_ITEMS.get(category, WORK_ITEMS["Other"])]
    return {
        "id": rid,
        "title": _clean(title),
        "category": category,
        "status": status,
        "confidence": round(_clamp(float(confidence), 0.05, 0.99), 2),
        "evidence": _clean(evidence),
        "assumptions": [_clean(a) for a in (assumptions or []) if _clean(a)],
        "source": source,
        "depends_on": sorted(set(depends_on or [])),
        "proposed": proposed,
        "question": _clean(question) if question else "",
        "provenance": provenance or make_provenance("rules", {"confidence": confidence}),
        "work_items": items,
        "effort": {
            "low": _round_hours(sum(i["hours"] for i in items) * 0.85),
            "high": _round_hours(sum(i["hours"] for i in items) * 1.15),
        },
    }


# ---------------------------------------------------------------------------
# Which work belongs to which requirement inside one category
# ---------------------------------------------------------------------------

# A category's work items are a bundle, but a bundle is not a requirement. Five
# page-level requirements in one brief used to each carry all five page work
# items, so every one of them showed the same hours and the same promise, and a
# client reading two rows saw the same sentence twice. These words say which
# requirement a work item belongs to; the union across a category never changes,
# so the total effort does not move - only the per-requirement line becomes its
# own.
WORK_SUBJECTS: Dict[str, Tuple[str, ...]] = {
    "page_templates": ("page", "pages", "template", "templates", "about", "site"),
    "page_copy": ("copy", "text", "texts", "words", "content", "about", "story"),
    "seo_basics": ("seo", "search", "listing", "listings", "title", "titles", "description",
                   "descriptions", "meta"),
    "mobile_layout": ("mobile", "phone", "phones", "tablet", "responsive"),
    "enquiry_form": ("contact", "enquiry", "enquiries", "form", "forms", "message", "messages"),
    "catalog_model": ("catalog", "product", "products", "photo", "photos", "category", "categories"),
    "catalog_ui": ("catalog", "product", "products", "photo", "photos", "browse", "listing"),
    "auth_core": ("account", "accounts", "login", "sign", "signin", "authentication", "auth"),
    "auth_recovery": ("password", "reset", "recovery", "forgot"),
    "cart_ui": ("cart", "basket", "quantity"),
    "order_model": ("order", "orders", "line", "items"),
    "checkout_flow": ("checkout", "address", "delivery"),
    "payment_integration": ("payment", "payments", "gateway", "pay"),
    "search_index": ("search", "index", "indexing"),
}

_WORK_STOPWORDS = {"and", "or", "the", "a", "of", "for", "with", "to", "in", "on", "at", "is",
                   "our", "we", "us", "it", "its", "your", "their", "page", "pages"}


def _subject_words(text: str) -> Set[str]:
    words = {word for word in re.split(r"[^a-z0-9]+", str(text or "").lower()) if word}
    return words - _WORK_STOPWORDS


def _requirement_effort(items: List[Dict[str, Any]]) -> Dict[str, int]:
    total = sum(int(item.get("hours") or 0) for item in items)
    return {"low": _round_hours(total * 0.85), "high": _round_hours(total * 1.15)}


def requirement_effort(items: List[Dict[str, Any]]) -> Dict[str, int]:
    """One requirement's own band, from its work items. The same arithmetic the
    plan uses, so a line and the plan can never disagree about the hours."""
    return _requirement_effort(items)


# Which requirement inside a category owns which work item, by the words its
# title uses. Curated, deterministic and explainable: it is the sentence a person
# would say about the row ("the mobile one is the phone work").
CATEGORY_WORK_OWNERS: Dict[str, List[Tuple[Tuple[str, ...], str]]] = {
    "Content & Pages": [
        (("mobile", "phone", "phones", "tablet", "responsive"), "mobile_layout"),
        (("contact", "enquiry", "enquiries", "form", "forms", "message"), "enquiry_form"),
        (("seo", "search", "listing", "listings", "google", "meta", "titles"), "seo_basics"),
        (("photos", "photo", "gallery", "images", "copy", "about", "story", "text", "words"), "page_copy"),
        (("page", "pages", "hours", "location", "home", "opening"), "page_templates"),
    ],
    "Product Catalog": [
        (("browse", "listing", "grid", "catalog", "catalogue"), "catalog_ui"),
        (("product", "products", "category", "categories", "photo", "photos"), "catalog_model"),
    ],
}


def distribute_work_items(requirements: List[Dict[str, Any]]) -> None:
    """Give each requirement the work its own title names.

    Every work item in a category still belongs to exactly one requirement, so
    the category's total effort and the shared-work accounting do not change.
    Only the per-requirement line becomes specific: "Mobile layout" carries the
    phone work, "Contact page" the enquiry form, "Product photos" the catalog.
    """
    groups: Dict[str, List[Dict[str, Any]]] = {}
    for req in requirements:
        groups.setdefault(req.get("category") or "Other", []).append(req)

    for category, group in groups.items():
        bundle = WORK_ITEMS.get(category, WORK_ITEMS["Other"])
        if len(group) < 2 or len(bundle) < 2:
            continue
        titles = {req["id"]: _subject_words(req.get("title") or "") for req in group}
        assigned: Dict[str, List[Dict[str, Any]]] = {req["id"]: [] for req in group}
        owners = CATEGORY_WORK_OWNERS.get(category, [])

        # A title that names its work keeps it. The order of the rows below is
        # the order of precedence: "Mobile layout" is the phone work before it is
        # the page template, and "Contact page" is the enquiry form.
        for keywords, key in owners:
            item = next((candidate for candidate in bundle if candidate["key"] == key), None)
            if item is None:
                continue
            holders = [req for req in group
                       if titles[req["id"]] & set(keywords) and not assigned[req["id"]]]
            if holders:
                assigned[holders[0]["id"]].append(item)

        # Everything else falls to the requirement with the least work so far,
        # so every work item is still held once and no row costs nothing.
        for item in bundle:
            if any(item["key"] == held["key"] for held in
                   [held for items in assigned.values() for held in items]):
                continue
            holder = min(group, key=lambda other: (len(assigned[other["id"]]), other["id"]))
            assigned[holder["id"]].append(item)

        for req in group:
            items = [dict(item, requirement_id=req["id"]) for item in assigned[req["id"]]]
            req["work_items"] = items

        # A requirement whose title names none of the category's work still needs
        # a line: it takes one from the requirement holding the most, so every
        # work item is still held once and the category total does not move.
        for req in group:
            if req["work_items"]:
                continue
            donor = max(group, key=lambda other: len(other["work_items"]))
            if len(donor["work_items"]) < 2:
                continue
            moved = donor["work_items"].pop()
            req["work_items"] = [dict(moved, requirement_id=req["id"])]

        for req in group:
            req["effort"] = _requirement_effort(req["work_items"])


def infer_dependencies(requirements: List[Dict[str, Any]]) -> List[Dict[str, str]]:
    """Category rules only, resolved to real requirement ids."""
    by_category: Dict[str, List[str]] = {}
    for req in requirements:
        by_category.setdefault(req["category"], []).append(req["id"])

    edges: List[Dict[str, str]] = []
    seen: Set[Tuple[str, str]] = set()
    for dependent, dependency, reason in DEPENDENCY_RULES:
        for from_id in by_category.get(dependent, []):
            for to_id in by_category.get(dependency, []):
                if from_id == to_id:
                    continue
                key = (from_id, to_id)
                if key in seen:
                    continue
                seen.add(key)
                edges.append({"from": from_id, "to": to_id, "reason": reason})
    return edges


def graph_edges(requirements: List[Dict[str, Any]]) -> List[Dict[str, str]]:
    """Edges derived from the requirements' own depends_on lists."""
    reason_for: Dict[Tuple[str, str], str] = {}
    for dependent, dependency, reason in DEPENDENCY_RULES:
        reason_for[(dependent, dependency)] = reason
    by_id = {r["id"]: r for r in requirements}
    edges: List[Dict[str, str]] = []
    for req in requirements:
        for dep in req.get("depends_on", []):
            if dep not in by_id:
                continue
            from_cat = req["category"]
            to_cat = by_id[dep]["category"]
            reason = reason_for.get((from_cat, to_cat)) or "Sub-requirement of the requested change"
            edges.append({"from": req["id"], "to": dep, "reason": reason})
    return edges


def apply_dependencies(requirements: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    edges = infer_dependencies(requirements)
    depends: Dict[str, Set[str]] = {r["id"]: set() for r in requirements}
    for edge in edges:
        depends.setdefault(edge["from"], set()).add(edge["to"])
    for req in requirements:
        req["depends_on"] = sorted(depends.get(req["id"], set()))
    return edges


# ---------------------------------------------------------------------------
# Graph traversal
# ---------------------------------------------------------------------------

def build_graph(requirements: List[Dict[str, Any]], edges: List[Dict[str, str]]) -> Dict[str, Any]:
    nodes = [
        {
            "id": r["id"],
            "title": r["title"],
            "category": r["category"],
            "status": r["status"],
            "confidence": r["confidence"],
            "proposed": r.get("proposed", False),
        }
        for r in requirements
    ]
    return {"nodes": nodes, "edges": edges}


def detect_cycles(requirements: List[Dict[str, Any]]) -> List[List[str]]:
    graph = {r["id"]: list(r.get("depends_on", [])) for r in requirements}
    color: Dict[str, int] = {}
    stack: List[str] = []
    cycles: List[List[str]] = []

    def visit(node: str) -> None:
        color[node] = 1
        stack.append(node)
        for nxt in graph.get(node, []):
            if color.get(nxt, 0) == 0:
                visit(nxt)
            elif color.get(nxt) == 1:
                if nxt in stack:
                    cycles.append(stack[stack.index(nxt):] + [nxt])
        stack.pop()
        color[node] = 2

    for node in graph:
        if color.get(node, 0) == 0:
            visit(node)
    return cycles


def topological_order(requirements: List[Dict[str, Any]]) -> List[str]:
    """Dependencies first. Falls back to input order for anything in a cycle."""
    graph = {r["id"]: [d for d in r.get("depends_on", [])] for r in requirements}
    order: List[str] = []
    state: Dict[str, int] = {}

    def visit(node: str) -> None:
        if state.get(node):
            return
        state[node] = 1
        for dep in graph.get(node, []):
            visit(dep)
        order.append(node)

    for req in requirements:
        visit(req["id"])
    return order


def downstream_closure(requirements: List[Dict[str, Any]], start_ids: Iterable[str]) -> Set[str]:
    """Everything that depends on the given requirements, transitively."""
    dependents: Dict[str, Set[str]] = {r["id"]: set() for r in requirements}
    for req in requirements:
        for dep in req.get("depends_on", []):
            dependents.setdefault(dep, set()).add(req["id"])
    seen: Set[str] = set()
    frontier = [i for i in start_ids]
    while frontier:
        current = frontier.pop()
        for nxt in dependents.get(current, set()):
            if nxt not in seen:
                seen.add(nxt)
                frontier.append(nxt)
    return seen


def blockers(requirements: List[Dict[str, Any]]) -> List[str]:
    """Requirements that other requirements depend on and that are not settled."""
    dependents: Dict[str, int] = {}
    for req in requirements:
        for dep in req.get("depends_on", []):
            dependents[dep] = dependents.get(dep, 0) + 1
    return [
        r["id"]
        for r in requirements
        if r["status"] in ("unclear", "missing") and dependents.get(r["id"], 0) > 0
    ]


# ---------------------------------------------------------------------------
# Effort
# ---------------------------------------------------------------------------

def compute_effort(requirements: List[Dict[str, Any]]) -> Dict[str, Any]:
    lines: Dict[str, Dict[str, Any]] = {}
    for req in requirements:
        for item in req.get("work_items", []):
            key = item["key"]
            line = lines.setdefault(
                key,
                {
                    "key": key,
                    "label": item["label"],
                    "hours": item["hours"],
                    "base_hours": item["hours"],
                    "requirements": [],
                },
            )
            if req["id"] not in line["requirements"]:
                line["requirements"].append(req["id"])
                # One work item is counted once, but it is not frozen: each
                # requirement that joins it adds its own share of the work
                # (another surface, another set of states to handle).
                extra = len(line["requirements"]) - 1
                if extra:
                    line["hours"] = _round_hours(line["base_hours"] * (1 + EXTRA_REQUIREMENT_SHARE * extra))

    for line in lines.values():
        line.pop("base_hours", None)

    ordered = sorted(lines.values(), key=lambda line: (-line["hours"], line["label"]))
    total = sum(line["hours"] for line in ordered)
    return {
        "lines": ordered,
        "total_hours": total,
        "low": _round_hours(total * 0.85),
        "high": _round_hours(total * 1.15),
        "note": EFFORT_NOTE,
    }


# ---------------------------------------------------------------------------
# Risks, decisions, questions
# ---------------------------------------------------------------------------

def evaluate_risks(requirements: List[Dict[str, Any]], only_ids: Optional[Iterable[str]] = None) -> List[Dict[str, str]]:
    only = set(only_ids) if only_ids is not None else None
    risks: List[Dict[str, str]] = []
    seen: Set[str] = set()
    for req in requirements:
        if only is not None and req["id"] not in only:
            continue
        for risk in RISK_RULES.get(req["category"], []):
            if risk["title"] in seen:
                continue
            seen.add(risk["title"])
            risks.append(dict(risk, source_requirement=req["id"]))
    severity_rank = {"high": 0, "medium": 1, "low": 2}
    return sorted(risks, key=lambda r: severity_rank.get(r["severity"], 3))


def open_decisions(requirements: List[Dict[str, Any]]) -> List[Dict[str, str]]:
    decisions: List[Dict[str, str]] = []
    seen: Set[str] = set()
    for req in requirements:
        for question in DECISION_RULES.get(req["category"], []):
            if question in seen:
                continue
            seen.add(question)
            decisions.append({"question": question, "source_requirement": req["id"], "category": req["category"]})
    return decisions


def clarification_questions(requirements: List[Dict[str, Any]]) -> List[Dict[str, str]]:
    questions: List[Dict[str, str]] = []
    seen: Set[str] = set()
    for req in requirements:
        if req["status"] == "confirmed":
            continue
        specific = (req.get("question") or "").strip()
        question = specific or "Confirm what \u201c%s\u201d must do: %s" % (
            req["title"],
            "it is not stated in the brief" if req["status"] == "missing" else "the brief is not specific enough",
        )
        if question in seen:
            continue
        seen.add(question)
        questions.append(
            {
                "question": question,
                "requirement": req["id"],
                "status": req["status"],
                "category": req["category"],
            }
        )
    if not any("timeline" in q["question"].lower() for q in questions):
        questions.append(
            {
                "question": "What is the delivery timeline, and who signs off on scope?",
                "requirement": "-",
                "status": "missing",
                "category": "Delivery",
            }
        )
    for decision in open_decisions(requirements):
        if decision["question"] in seen:
            continue
        seen.add(decision["question"])
        questions.append(
            {
                "question": decision["question"],
                "requirement": decision["source_requirement"],
                "status": "open decision",
                "category": decision["category"],
            }
        )
    return questions


# ---------------------------------------------------------------------------
# Analysis
# ---------------------------------------------------------------------------

# ---------------------------------------------------------------------------
# Change suggestions: derived from the categories the brief actually produced,
# so the "Try one" lines belong to this brief and not to a demo.
# ---------------------------------------------------------------------------

SUGGESTION_RULES: Dict[str, List[str]] = {
    "Payments": ["Let customers pay with UPI at checkout", "Add refunds for a cancelled payment"],
    "Notifications": ["Send a WhatsApp message when the order is ready", "Remind a customer about an unpaid balance"],
    "Checkout": ["Let customers pick a delivery slot at checkout", "Add a promo code field at checkout"],
    "Shopping Cart": ["Let customers save a cart and come back to it later"],
    "Product Catalog": ["Let customers filter the catalogue by category"],
    "Authentication": ["Let customers save their address for next time"],
    "Admin & Back Office": ["Let the owner mark an item out of stock"],
    "Reporting & Analytics": ["Show the owner a weekly summary of orders"],
    "Content & Pages": ["Add a gallery page of past work"],
    "Search": ["Add search across everything the brief lists"],
    "Data & Integration": ["Sync the data with the tool the team already uses"],
    "Infrastructure": ["Add a staging copy so changes can be tried safely"],
    "Subscriptions & Billing": ["Offer a monthly plan next to one-off payments"],
    "Reviews": ["Let customers leave a review after delivery"],
    "Other": ["Add a simple contact form with an inbox"],
}


def change_suggestions(requirements: List[Dict[str, Any]], limit: int = 3) -> List[str]:
    """Three additions that belong to this brief, chosen from its own categories."""
    picked: List[str] = []
    seen_categories = set()
    for req in requirements:
        category = req.get("category", "Other")
        if category in seen_categories:
            continue
        seen_categories.add(category)
        for option in SUGGESTION_RULES.get(category, []):
            if option not in picked:
                picked.append(option)
                break
        if len(picked) >= limit:
            break
    for option in SUGGESTION_RULES["Other"]:
        if len(picked) >= limit:
            break
        if option not in picked:
            picked.append(option)
    return picked[:limit]


def _provenance_for(item: Dict[str, Any], engine_name: str) -> Dict[str, Any]:
    """Which half produced this line, when the extractor did not say itself."""
    source = str(item.get("source") or "brief")
    if engine_name == "ai" and source == "brief":
        return make_provenance("ai", item)
    if source in ("implied", "gap"):
        return make_provenance("rules", item, "The rules pass added this line: the project needs it and the brief never said it.")
    return make_provenance("rules", item, item.get("provenance_reason") or "")


def analyse(brief: str, extracted: List[Dict[str, Any]], engine_name: str) -> Dict[str, Any]:
    """Build the analysed project from extracted requirements.

    `extracted` items carry title/category/status/confidence/evidence/assumptions
    and come from Gemini or the rule-based extractor.
    """
    requirements: List[Dict[str, Any]] = []
    for index, item in enumerate(extracted, start=1):
        requirements.append(
            make_requirement(
                rid="R%d" % index,
                title=item.get("title", "Requirement %d" % index),
                category=item.get("category", "Other"),
                status=item.get("status", "unclear"),
                confidence=item.get("confidence", 0.6),
                evidence=item.get("evidence", ""),
                assumptions=item.get("assumptions", []),
                source=item.get("source", "brief"),
                question=item.get("question"),
                proposed=bool(item.get("proposed") or item.get("proposal")),
                provenance=item.get("provenance") or _provenance_for(item, engine_name),
            )
        )

    # Each requirement carries the work its own title names, not the whole
    # bundle of its category. The union per category is unchanged, so the total
    # effort and the shared-work accounting are unchanged too.
    distribute_work_items(requirements)
    apply_dependencies(requirements)
    edges = graph_edges(requirements)
    effort = compute_effort(requirements)
    cycles = detect_cycles(requirements)

    project = {
        "title": _project_title(brief),
        "brief": _clean(brief),
        "requirements": requirements,
        "engine": engine_name,
    }
    return rebuild(project)


def rebuild(project: Dict[str, Any]) -> Dict[str, Any]:
    """The analysis envelope for a project that already has its requirements.

    The graph, the effort, the risks and the questions are all derived, so a
    project that changed after the analysis - a simulated change applied, an
    alternative approach applied - gets the same shape the analysis produces,
    recomputed from what it now holds. Nothing here is a second source of truth.
    """
    requirements = project.get("requirements") or []
    edges = graph_edges(requirements)
    cycles = detect_cycles(requirements)
    return {
        "project": project,
        "fingerprint": project_fingerprint(project),
        "graph": build_graph(requirements, edges),
        "effort": compute_effort(requirements),
        "metrics": {
            "total": len(requirements),
            "confirmed": sum(1 for r in requirements if r["status"] == "confirmed"),
            "unclear": sum(1 for r in requirements if r["status"] == "unclear"),
            "missing": sum(1 for r in requirements if r["status"] == "missing"),
            "dependencies": len(edges),
            "blockers": blockers(requirements),
            "cycles": cycles,
            "order": topological_order(requirements),
        },
        "risks": evaluate_risks(requirements),
        "decisions": open_decisions(requirements),
        "questions": clarification_questions(requirements),
        "suggestions": change_suggestions(requirements),
    }


def _project_title(brief: str) -> str:
    text = _clean(brief)
    if not text:
        return "Untitled project"
    head = text.split(".")[0].strip()
    words = head.split()
    if len(words) > 9:
        head = " ".join(words[:9]) + "\u2026"
    return head[:1].upper() + head[1:]


# ---------------------------------------------------------------------------
# Scope Twin simulation
# ---------------------------------------------------------------------------

def _norm_title(title: str) -> str:
    """A title reduced to what makes two requirements the same one."""
    cleaned = re.sub(r"[^a-z0-9 ]+", " ", (title or "").lower())
    return " ".join(cleaned.split())


def simulate(project: Dict[str, Any], change_text: str, extracted_change: List[Dict[str, Any]], engine_name: str) -> Dict[str, Any]:
    """Simulate adding a requirement. The baseline project is never modified."""
    baseline = json.loads(json.dumps(project))
    requirements: List[Dict[str, Any]] = json.loads(json.dumps(baseline["requirements"]))
    existing_ids = {r["id"] for r in requirements}
    next_index = len(requirements) + 1

    # A requirement that is already in the baseline is not added again: the
    # same change simulated twice must not double the project.
    by_title: Dict[str, Dict[str, Any]] = {_norm_title(r["title"]): r for r in requirements}
    duplicates: List[Dict[str, str]] = []

    added: List[Dict[str, Any]] = []
    requested_index = 0
    for item in extracted_change:
        title = item.get("title", "New requirement")
        key = _norm_title(title)
        if key and key in by_title:
            existing = by_title[key]
            duplicates.append(
                {
                    "title": title,
                    "existing_id": existing["id"],
                    "existing_title": existing["title"],
                }
            )
            continue
        rid = "N%d" % next_index
        next_index += 1
        req = make_requirement(
            rid=rid,
            title=title,
            category=item.get("category", "Other"),
            status=item.get("status", "unclear"),
            confidence=item.get("confidence", 0.6),
            evidence=item.get("evidence", change_text),
            assumptions=item.get("assumptions", []),
            source="requested" if requested_index == 0 else "proposed",
            proposed=requested_index > 0,
        )
        requested_index += 1
        by_title[key] = req
        added.append(req)
        requirements.append(req)

    # Deterministic dependency inference over the twin, then keep only the
    # edges that involve a new requirement. Proposed downstream requirements
    # hang off the requested requirement rather than the whole baseline.
    # With nothing added (every proposal was already in the brief) the links
    # stay exactly as the baseline has them, so a no-op apply is a no-op.
    if added:
        distribute_work_items(added)
        apply_dependencies(requirements)
        requested_id = added[0]["id"]
        for req in added[1:]:
            req["depends_on"] = [requested_id]
    edges = graph_edges(requirements)
    baseline_edges = graph_edges(baseline["requirements"])
    baseline_edge_keys = {(e["from"], e["to"]) for e in baseline_edges}
    new_ids = {r["id"] for r in added}
    new_edges = [
        e for e in edges
        if (e["from"], e["to"]) not in baseline_edge_keys and (e["from"] in new_ids or e["to"] in new_ids)
    ]

    effort_before = compute_effort(baseline["requirements"])
    effort_after = compute_effort(requirements)
    before_keys = {line["key"]: line for line in effort_before["lines"]}
    after_keys = {line["key"]: line for line in effort_after["lines"]}

    effort_lines: List[Dict[str, Any]] = []
    for key, line in after_keys.items():
        if key in before_keys:
            grew = max(0, line["hours"] - before_keys[key]["hours"])
            effort_lines.append(
                {
                    "key": key,
                    "label": line["label"],
                    "hours": grew,
                    "total_hours": line["hours"],
                    "state": "shared",
                    "note": (
                        "Existing work extended by this change"
                        if grew
                        else "Shared with the existing baseline, counted once"
                    ),
                }
            )
        else:
            effort_lines.append(
                {
                    "key": key,
                    "label": line["label"],
                    "hours": line["hours"],
                    "total_hours": line["hours"],
                    "state": "new",
                    "note": "New work introduced by this change",
                }
            )
    effort_lines.sort(key=lambda line: (-line["hours"], line["label"]))

    # Existing items directly touched by the change: dependency neighbours in
    # either direction, plus requirements that share work items with the change.
    affected: Set[str] = set()
    for edge in new_edges:
        if edge["from"] in new_ids and edge["to"] in existing_ids:
            affected.add(edge["to"])
        if edge["to"] in new_ids and edge["from"] in existing_ids:
            affected.add(edge["from"])
    new_work_keys = set()
    for req in added:
        for item in req.get("work_items", []):
            new_work_keys.add(item["key"])
    for req in baseline["requirements"]:
        keys = {item["key"] for item in req.get("work_items", [])}
        if keys & new_work_keys:
            affected.add(req["id"])

    affected_ids = sorted(affected, key=lambda rid: _id_sort_key(rid))
    transitively_affected = sorted(
        downstream_closure(requirements, new_ids) - new_ids - affected,
        key=lambda rid: _id_sort_key(rid),
    )

    risks = evaluate_risks(added, only_ids=new_ids)
    decisions = open_decisions(added)
    questions = clarification_questions(added)

    delta_low = effort_after["low"] - effort_before["low"]
    delta_high = effort_after["high"] - effort_before["high"]

    twin = {
        "title": baseline["title"],
        "brief": baseline["brief"],
        "requirements": requirements,
        "engine": engine_name,
    }

    by_id = {r["id"]: r for r in requirements}
    return {
        "change": {
            "text": _clean(change_text),
            "requested": added[0] if added else None,
            "added": added,
        },
        "impact": {
            "requested_requirement": added[0] if added else None,
            "proposed_requirements": added[1:],
            "duplicates": duplicates,
            "dependencies_added": new_edges,
            "dependency_count": len(new_edges),
            "existing_affected": [by_id[rid] for rid in affected_ids if rid in by_id],
            "transitively_affected": [by_id[rid] for rid in transitively_affected if rid in by_id],
            "effort": {
                "before": effort_before,
                "after": effort_after,
                "delta": {"low": delta_low, "high": delta_high},
                "lines": effort_lines,
                "note": EFFORT_NOTE,
            },
            "risks": risks,
            "decisions": decisions,
            "questions": questions,
        },
        "twin": twin,
        "twin_fingerprint": project_fingerprint(twin),
        "baseline_fingerprint": project_fingerprint(baseline),
        "baseline_unchanged": project_fingerprint(baseline) == project_fingerprint(project),
    }


def _id_sort_key(rid: str) -> Tuple[str, int]:
    head = rid.rstrip("0123456789")
    tail = rid[len(head):]
    return (head, int(tail) if tail.isdigit() else 0)


def updated_brief(twin: Dict[str, Any]) -> Dict[str, Any]:
    requirements = twin["requirements"]
    # Keep the links the judge just approved: the twin carries its own
    # depends_on, so the applied brief matches the report rather than
    # recomputing a different set behind their back.
    if any(r.get("depends_on") for r in requirements):
        edges = graph_edges(requirements)
    else:
        edges = infer_dependencies(requirements)
    effort = compute_effort(requirements)
    confirmed = [r for r in requirements if r["status"] == "confirmed" and not r.get("proposed")]
    unclear = [r for r in requirements if r["status"] == "unclear"]
    missing = [r for r in requirements if r["status"] == "missing"]
    proposed = [r for r in requirements if r.get("proposed")]
    return {
        "title": twin["title"],
        "requirements": requirements,
        "groups": {
            "confirmed": [r["id"] for r in confirmed],
            "unclear": [r["id"] for r in unclear],
            "missing": [r["id"] for r in missing],
            "proposed": [r["id"] for r in proposed],
        },
        "effort": effort,
        "dependencies": edges,
        "questions": clarification_questions(requirements),
        "risks": evaluate_risks(requirements),
        "fingerprint": project_fingerprint(twin),
    }
