"""Deterministic rule-based requirement extractor.

This is the fallback used when the Gemini key is missing, the call fails or
the response does not validate. It is also the safety net for the live demo:
the product still works end to end without any LLM.
"""
from __future__ import annotations

import re
from typing import Any, Dict, List, Optional

VAGUE_MARKERS = [
    "etc", "etc.", "and so on", "and more", "some", "various", "several",
    "proper", "properly", "modern", "good", "nice", "better", "improve",
    "manage", "management", "dashboard", "as needed", "as required", "tbd",
    "maybe", "probably", "roughly", "around", "approximately", "flexible",
    "user-friendly", "fast", "scalable", "robust", "best practices",
    "including but not limited", "similar", "related",
]

# category, title, patterns, assumptions, confidence
FEATURE_RULES: List[Dict[str, Any]] = [
    {
        "category": "Authentication",
        "title": "User authentication",
        "patterns": [r"\b(auth|authentication|log ?in|sign ?in|sign ?up|register|registration|user accounts?|accounts?)\b"],
        "assumptions": ["Email and password sign-in is assumed; social or phone sign-in is not stated"],
        "confidence": 0.86,
    },
    {
        "category": "Product Catalog",
        "title": "Product listings",
        "patterns": [r"\b(product listings?|products?|catalog(ue)?|categories|items? for sale|store front|storefront)\b"],
        "assumptions": ["Catalog size and category structure are not stated"],
        "confidence": 0.82,
    },
    {
        "category": "Shopping Cart",
        "title": "Shopping cart",
        "patterns": [r"\b(cart|basket|add to bag)\b"],
        "assumptions": ["Cart persists for signed-in users; guest cart is not stated"],
        "confidence": 0.84,
    },
    {
        "category": "Checkout",
        "title": "Checkout",
        "patterns": [r"\b(checkout|check out|place (an )?order|order placement|payment page)\b"],
        "assumptions": ["Shipping address and order confirmation are implied by checkout"],
        "confidence": 0.84,
    },
    {
        "category": "Payments",
        "title": "Payments",
        "patterns": [r"\b(payment|payments|pay|gateway|razorpay|stripe|upi|card payment|online payment)\b"],
        "assumptions": [],
        "confidence": 0.8,
    },
    {
        "category": "Subscriptions & Billing",
        "title": "Subscription payments",
        "patterns": [r"\b(subscription|subscriptions|recurring billing|recurring payment|membership plan|monthly plan|annual plan|billing cycle)\b"],
        "assumptions": ["Billing cadence, provider and cancellation rules are not stated"],
        "confidence": 0.6,
    },
    {
        "category": "Search",
        "title": "Search",
        "patterns": [r"\b(search|filter|filtering|sort(ing)?)\b"],
        "assumptions": ["Search scope and relevance expectations are not stated"],
        "confidence": 0.72,
    },
    {
        "category": "Admin & Back Office",
        "title": "Admin panel",
        "patterns": [r"\b(admin|back ?office|back ?end dashboard|management panel|manage products|manage orders)\b"],
        "assumptions": ["Which roles get admin access is not stated"],
        "confidence": 0.7,
    },
    {
        "category": "Notifications",
        "title": "Notifications",
        "patterns": [r"\b(notifications?|emails?|sms|whatsapp|alerts?|notify)\b"],
        "assumptions": ["Which events trigger a notification is not stated"],
        "confidence": 0.66,
    },
    {
        "category": "Reviews",
        "title": "Reviews and ratings",
        "patterns": [r"\b(reviews?|ratings?|feedback|testimonials?)\b"],
        "assumptions": ["Moderation rules are not stated"],
        "confidence": 0.66,
    },
    {
        "category": "Reporting & Analytics",
        "title": "Reporting and analytics",
        "patterns": [r"\b(reports?|reporting|analytics|insights|sales data)\b"],
        "assumptions": ["Which metrics matter is not stated"],
        "confidence": 0.6,
    },
    {
        "category": "Infrastructure",
        "title": "Hosting and deployment",
        "patterns": [r"\b(deploy|deployment|hosting|hosted|domain|ssl|cloud)\b"],
        "assumptions": ["Hosting provider and region are not stated"],
        "confidence": 0.62,
    },
    {
        "category": "Data & Integration",
        "title": "Third-party integrations",
        "patterns": [r"\b(integrat(e|ion|ions)|api|webhook|crm|erp|third[- ]party)\b"],
        "assumptions": ["Which third-party systems are in scope is not stated"],
        "confidence": 0.6,
    },
]

# Requirements that a stated feature makes necessary but the brief never names.
IMPLIED_RULES: List[Dict[str, Any]] = [
    {
        "when_any": ["Checkout", "Shopping Cart"],
        "unless": ["Payments"],
        "category": "Payments",
        "title": "Payment gateway",
        "assumption": "Money has to be collected, but no payment provider is named in the brief",
        "confidence": 0.35,
    },
    {
        "when_any": ["Subscriptions & Billing"],
        "unless": ["Notifications"],
        "category": "Notifications",
        "title": "Billing notifications",
        "assumption": "Renewals, receipts and failed charges normally notify the customer",
        "confidence": 0.3,
    },
]

# Deterministic downstream proposals per new category. These are what a new
# requirement drags in, and they stay PROPOSED until a human confirms them.
PROPOSAL_RULES: Dict[str, List[Dict[str, Any]]] = {
    "Subscriptions & Billing": [
        {
            "title": "Billing frequency",
            "category": "Subscriptions & Billing",
            "assumption": "Monthly, yearly or both is not stated",
            "confidence": 0.45,
        },
        {
            "title": "Recurring payment handling",
            "category": "Subscriptions & Billing",
            "assumption": "Provider mandates and retry policy are not stated",
            "confidence": 0.5,
        },
        {
            "title": "Failed payment recovery",
            "category": "Subscriptions & Billing",
            "assumption": "Dunning emails and grace periods are not stated",
            "confidence": 0.45,
        },
        {
            "title": "Subscription dashboard",
            "category": "Subscriptions & Billing",
            "assumption": "Customers need a place to see and change their plan",
            "confidence": 0.4,
        },
        {
            "title": "Cancellation rules",
            "category": "Subscriptions & Billing",
            "assumption": "Pause, refund and end-of-period rules are not stated",
            "confidence": 0.4,
        },
    ],
    "Payments": [
        {
            "title": "Payment failure handling",
            "category": "Payments",
            "assumption": "Retry and user messaging on a declined payment are not stated",
            "confidence": 0.4,
        },
        {
            "title": "Refund flow",
            "category": "Payments",
            "assumption": "Refund policy and who can issue refunds are not stated",
            "confidence": 0.4,
        },
    ],
    "Search": [
        {
            "title": "Search result ranking",
            "category": "Search",
            "assumption": "Relevance rules are not stated",
            "confidence": 0.35,
        },
    ],
    "Notifications": [
        {
            "title": "Notification templates",
            "category": "Notifications",
            "assumption": "Copy and branding for each notification are not stated",
            "confidence": 0.35,
        },
    ],
    "Admin & Back Office": [
        {
            "title": "Admin roles and permissions",
            "category": "Admin & Back Office",
            "assumption": "Who can do what in the admin is not stated",
            "confidence": 0.4,
        },
    ],
    "Reviews": [
        {
            "title": "Review moderation",
            "category": "Reviews",
            "assumption": "Approval and abuse rules are not stated",
            "confidence": 0.35,
        },
    ],
    "Reporting & Analytics": [
        {
            "title": "Metric definitions",
            "category": "Reporting & Analytics",
            "assumption": "Which numbers are reported and how they are defined is not stated",
            "confidence": 0.35,
        },
    ],
}


def _sentences(brief: str) -> List[str]:
    text = " ".join(str(brief or "").split())
    if not text:
        return []
    parts = re.split(r"(?<=[.!?;])\s+|\n+", text)
    return [part.strip() for part in parts if part.strip()]


def _is_vague(sentence: str) -> Optional[str]:
    lowered = sentence.lower()
    for marker in VAGUE_MARKERS:
        stem = marker.rstrip(".")
        if re.search(r"\b%s\b" % re.escape(stem), lowered):
            return marker
    return None


def detect_requirements(brief: str) -> List[Dict[str, Any]]:
    sentences = _sentences(brief)
    found: List[Dict[str, Any]] = []
    used_categories = set()

    for rule in FEATURE_RULES:
        matched_sentence = None
        for sentence in sentences:
            for pattern in rule["patterns"]:
                if re.search(pattern, sentence, re.IGNORECASE):
                    matched_sentence = sentence
                    break
            if matched_sentence:
                break
        if not matched_sentence:
            continue

        vague = _is_vague(matched_sentence)
        status = "unclear" if vague else "confirmed"
        confidence = rule["confidence"] - (0.3 if vague else 0.0)
        assumptions = list(rule["assumptions"])
        if vague:
            assumptions.append("The brief says \u201c%s\u201d without measurable detail" % vague)
        found.append(
            {
                "title": rule["title"],
                "category": rule["category"],
                "status": status,
                "confidence": round(confidence, 2),
                "evidence": matched_sentence,
                "assumptions": assumptions,
                "source": "brief",
            }
        )
        used_categories.add(rule["category"])

    # Implied requirements the brief never names.
    for rule in IMPLIED_RULES:
        if not any(cat in used_categories for cat in rule["when_any"]):
            continue
        if any(cat in used_categories for cat in rule["unless"]):
            continue
        evidence = "Implied by: %s" % (sentences[0] if sentences else brief.strip())
        found.append(
            {
                "title": rule["title"],
                "category": rule["category"],
                "status": "missing",
                "confidence": rule["confidence"],
                "evidence": evidence,
                "assumptions": [rule["assumption"]],
                "source": "implied",
            }
        )
        used_categories.add(rule["category"])

    return found


def implied_gaps(requirements: List[Dict[str, Any]], brief: str = "") -> List[Dict[str, Any]]:
    """Essentials a brief leaves unnamed, from the deterministic rule set.

    Used as a safety net: whether or not a model flags gaps, a brief that needs
    money collected and never names a payment provider always shows that gap.
    """
    categories = {str(r.get("category", "")) for r in requirements}
    titles = {str(r.get("title", "")).strip().lower() for r in requirements}
    sentences = _sentences(brief)
    evidence = "Implied by: %s" % (sentences[0] if sentences else str(brief).strip()[:120])
    gaps: List[Dict[str, Any]] = []
    for rule in IMPLIED_RULES:
        if not any(cat in categories for cat in rule["when_any"]):
            continue
        if any(cat in categories for cat in rule["unless"]):
            continue
        if rule["title"].strip().lower() in titles:
            continue
        gaps.append(
            {
                "title": rule["title"],
                "category": rule["category"],
                "status": "missing",
                "confidence": rule["confidence"],
                "evidence": evidence,
                "assumptions": [rule["assumption"]],
                "source": "implied",
            }
        )
    return gaps


def detect_change(change_text: str) -> List[Dict[str, Any]]:
    """Extract the requested requirement from a single change sentence."""
    text = " ".join(str(change_text or "").split())
    if not text:
        return []

    best = None
    best_score = 0
    for rule in FEATURE_RULES:
        # Longer matched patterns are more specific, so they win ties such as
        # "subscription payments" over a bare "payments".
        score = 0
        for pattern in rule["patterns"]:
            if re.search(pattern, text, re.IGNORECASE):
                score += len(pattern.replace("\\b", ""))
        if score > best_score:
            best = rule
            best_score = score

    vague = _is_vague(text)
    if best is None:
        return [
            {
                "title": _title_from_text(text),
                "category": "Other",
                "status": "unclear",
                "confidence": 0.35,
                "evidence": text,
                "assumptions": ["The change does not map to a known capability, so scope is unclear"],
                "source": "requested",
            }
        ]

    status = "unclear" if vague else "confirmed"
    confidence = best["confidence"] - (0.25 if vague else 0.0)
    assumptions = list(best["assumptions"])
    if vague:
        assumptions.append("The change says \u201c%s\u201d without measurable detail" % vague)
    return [
        {
            "title": best["title"] if not vague else best["title"],
            "category": best["category"],
            "status": status,
            "confidence": round(confidence, 2),
            "evidence": text,
            "assumptions": assumptions,
            "source": "requested",
        }
    ]


def propose_downstream(category: str) -> List[Dict[str, Any]]:
    proposals = []
    for item in PROPOSAL_RULES.get(category, []):
        proposals.append(
            {
                "title": item["title"],
                "category": item["category"],
                "status": "missing",
                "confidence": item["confidence"],
                "evidence": "Proposed by BriefReady from the requested change",
                "assumptions": [item["assumption"]],
                "source": "proposed",
            }
        )
    return proposals


def _title_from_text(text: str) -> str:
    words = text.rstrip(".").split()
    if len(words) > 8:
        words = words[:8]
    title = " ".join(words)
    return title[:1].upper() + title[1:]
