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


# ---------------------------------------------------------------------------
# Scope baseline: what a project of this kind always needs.
#
# A one-line brief is normal. It says what the client wants, not everything the
# project needs, so the baseline names the rest and leaves each one Missing with
# the question that settles it. Nothing here is ever Confirmed: only the brief
# itself can confirm a requirement.
# ---------------------------------------------------------------------------

SCOPE_TYPES: List[Dict[str, Any]] = [
    {
        "key": "agency",
        "detect": [
            r"\b(web (development|design) (agency|company)|digital agency|design agency|agency|design studio|creative studio|studio|consultancy|consultant|freelanc(e|er|ing))\b",
        ],
        "items": [
            {"title": "Home page", "category": "Content & Pages", "match": [r"home ?page", r"landing page", r"front page"],
             "question": "What should the home page lead with: your work, your services, or a reason to get in touch?"},
            {"title": "Services page", "category": "Content & Pages", "match": [r"services?", r"what we do", r"offerings?"],
             "question": "Which services should be listed, and how many?"},
            {"title": "Portfolio or work page", "category": "Content & Pages", "match": [r"portfolio", r"case stud", r"our work", r"projects?", r"showcase"],
             "question": "How many projects should be shown at launch, and who writes each one up?"},
            {"title": "About page", "category": "Content & Pages", "match": [r"about", r"team", r"who we are"],
             "question": "What belongs on the about page: the team, the story, credentials?"},
            {"title": "Contact page", "category": "Content & Pages", "match": [r"contact"],
             "question": "What contact details should be published, and where is the business based?"},
            {"title": "Enquiry form", "category": "Content & Pages", "match": [r"enquir", r"inquir", r"contact form", r"get in touch"],
             "question": "Where should enquiries land, and which fields are required?"},
            {"title": "Mobile layout", "category": "Content & Pages", "match": [r"mobile", r"responsive", r"phone"],
             "question": "Which phones and browsers must the site work on?"},
            {"title": "SEO basics", "category": "Content & Pages", "match": [r"seo", r"search engine", r"meta", r"ranking"],
             "question": "Which pages must rank in search, and for what terms?"},
            {"title": "Copy and images", "category": "Other", "match": [r"copy", r"content", r"images?", r"photos?"],
             "question": "Who writes the copy and supplies the images?"},
            {"title": "Hosting and domain", "category": "Infrastructure", "match": [r"hosting", r"domain", r"deploy"],
             "question": "Who owns the domain, and where should the site be hosted?"},
            {"title": "Analytics", "category": "Reporting & Analytics", "match": [r"analytics", r"reporting", r"stats"],
             "question": "Which numbers do you want to see each month?"},
        ],
    },
    {
        "key": "portfolio",
        "detect": [r"\b(portfolio|personal (site|website)|my work|freelanc(e|er))\b"],
        "items": [
            {"title": "Home page", "category": "Content & Pages", "match": [r"home ?page", r"landing page"],
             "question": "What should the home page say first about you?"},
            {"title": "Work samples", "category": "Content & Pages", "match": [r"portfolio", r"work", r"projects?", r"samples?"],
             "question": "How many pieces of work should be shown, and who writes the descriptions?"},
            {"title": "Case study pages", "category": "Content & Pages", "match": [r"case stud", r"project page"],
             "question": "Does each project need its own page, or one page with everything?"},
            {"title": "About page", "category": "Content & Pages", "match": [r"about", r"bio"],
             "question": "What should the about page cover: background, skills, availability?"},
            {"title": "Contact page", "category": "Content & Pages", "match": [r"contact", r"get in touch"],
             "question": "How should people reach you, and should the email be public?"},
            {"title": "Mobile layout", "category": "Content & Pages", "match": [r"mobile", r"responsive", r"phone"],
             "question": "Which phones and browsers must the site work on?"},
            {"title": "SEO basics", "category": "Content & Pages", "match": [r"seo", r"search engine", r"meta"],
             "question": "Which pages must rank in search, and for what terms?"},
        ],
    },
    {
        "key": "food",
        "detect": [r"\b(bakery|bakehouse|cafe|caf|restaurant|food|menu|cakes?|pastr(y|ies)|kitchen)\b"],
        "items": [
            {"title": "Menu or product page", "category": "Content & Pages", "match": [r"menu", r"products?", r"cakes?", r"items?"],
             "question": "How many items are on the menu at launch, and how often does it change?"},
            {"title": "Opening hours and location", "category": "Content & Pages", "match": [r"hours", r"location", r"address", r"find us"],
             "question": "What are the opening hours and the address customers should see?"},
            {"title": "Product photos", "category": "Content & Pages", "match": [r"photos?", r"images?", r"pictures?"],
             "question": "Who supplies and shoots the product photos?"},
            {"title": "Order handling", "category": "Other", "match": [r"order", r"pickup", r"delivery", r"pre-?order"],
             "question": "How are orders taken and confirmed: form, phone, WhatsApp or a payment flow?"},
            {"title": "Contact page", "category": "Content & Pages", "match": [r"contact"],
             "question": "What contact details should be published?"},
            {"title": "Mobile layout", "category": "Content & Pages", "match": [r"mobile", r"responsive", r"phone"],
             "question": "Most customers arrive on a phone: which ones must work?"},
            {"title": "Local search listing", "category": "Content & Pages", "match": [r"seo", r"google (maps|business)", r"local search"],
             "question": "Should the shop appear on Google Maps and local search?"},
        ],
    },
    {
        "key": "shop",
        "detect": [r"\b(e-?commerce|online (shop|store)|shop|store|sell (online|products)|checkout|cart|retail)\b"],
        "items": [
            {"title": "Product catalogue", "category": "Product Catalog", "match": [r"products?", r"catalog", r"listings?"],
             "question": "How many products at launch, and who maintains them?"},
            {"title": "Product detail page", "category": "Product Catalog", "match": [r"product page", r"detail page"],
             "question": "What must each product page show: photos, sizes, stock, delivery time?"},
            {"title": "Shopping cart", "category": "Shopping Cart", "match": [r"cart", r"basket", r"bag"],
             "question": "Should the cart survive a closed browser, and can guests buy without an account?"},
            {"title": "Checkout", "category": "Checkout", "match": [r"checkout", r"place (an )?order"],
             "question": "Which delivery addresses and taxes apply at checkout?"},
            {"title": "Payments", "category": "Payments", "match": [r"payments?", r"pay", r"gateway", r"upi", r"card"],
             "question": "Which payment methods and provider, and who absorbs the fees?"},
            {"title": "Delivery and returns", "category": "Other", "match": [r"delivery", r"shipping", r"returns?"],
             "question": "What are the delivery charges, areas and return rules?"},
            {"title": "Order confirmation email", "category": "Notifications", "match": [r"confirmation", r"receipt", r"emails?"],
             "question": "What does the customer receive after ordering, and from which address?"},
            {"title": "Product admin", "category": "Admin & Back Office", "match": [r"admin", r"back ?office", r"manage products"],
             "question": "Who adds and edits products, and do they need a login?"},
            {"title": "Mobile layout", "category": "Content & Pages", "match": [r"mobile", r"responsive", r"phone"],
             "question": "Which phones and browsers must the shop work on?"},
            {"title": "SEO basics", "category": "Content & Pages", "match": [r"seo", r"search engine", r"meta"],
             "question": "Which product or category pages must rank in search?"},
        ],
    },
    {
        "key": "app",
        "detect": [r"\b(app|platform|saas|dashboard|tool|portal|system|software)\b"],
        "items": [
            {"title": "Sign-up and sign-in", "category": "Authentication", "match": [r"auth", r"log ?in", r"sign ?in", r"sign ?up", r"account"],
             "question": "Who creates an account, and with which sign-in method?"},
            {"title": "Main screens", "category": "Other", "match": [r"screen", r"dashboard", r"main"],
             "question": "What are the two or three screens a user lives in?"},
            {"title": "Notifications", "category": "Notifications", "match": [r"notif", r"email", r"alert"],
             "question": "Which events should notify the user, and over which channel?"},
            {"title": "Admin access", "category": "Admin & Back Office", "match": [r"admin", r"back ?office"],
             "question": "Who needs admin access, and what can they change?"},
            {"title": "Mobile layout", "category": "Content & Pages", "match": [r"mobile", r"responsive", r"phone"],
             "question": "Does it have to work on a phone, or is desktop enough?"},
            {"title": "Support and help", "category": "Other", "match": [r"support", r"help", r"faq"],
             "question": "How does a stuck user get help?"},
        ],
    },
    {
        "key": "website",
        "detect": [r"\b(website|web site|site|webpage|web page|landing page)\b"],
        "items": [
            {"title": "Home page", "category": "Content & Pages", "match": [r"home ?page", r"landing page"],
             "question": "What should the home page lead with?"},
            {"title": "About page", "category": "Content & Pages", "match": [r"about"],
             "question": "What belongs on the about page?"},
            {"title": "Services or offer page", "category": "Content & Pages", "match": [r"services?", r"offerings?", r"what we do"],
             "question": "What is being offered, and how many offers are there?"},
            {"title": "Contact page", "category": "Content & Pages", "match": [r"contact"],
             "question": "What contact details should be published?"},
            {"title": "Enquiry form", "category": "Content & Pages", "match": [r"enquir", r"inquir", r"contact form", r"form"],
             "question": "Where should enquiries land, and which fields are required?"},
            {"title": "Mobile layout", "category": "Content & Pages", "match": [r"mobile", r"responsive", r"phone"],
             "question": "Which phones and browsers must the site work on?"},
            {"title": "SEO basics", "category": "Content & Pages", "match": [r"seo", r"search engine", r"meta"],
             "question": "Which pages must rank in search, and for what terms?"},
            {"title": "Hosting and domain", "category": "Infrastructure", "match": [r"hosting", r"domain", r"deploy"],
             "question": "Who owns the domain, and where should the site be hosted?"},
            {"title": "Analytics", "category": "Reporting & Analytics", "match": [r"analytics", r"reporting", r"stats"],
             "question": "Which numbers do you want to see each month?"},
        ],
    },
]


def _covered(item: Dict[str, Any], requirements: List[Dict[str, Any]]) -> bool:
    for req in requirements:
        haystack = " ".join(
            str(req.get(key, "")) for key in ("title", "evidence", "category")
        ).lower()
        for pattern in item.get("match", []):
            if re.search(pattern, haystack):
                return True
    return False


def scope_gaps(requirements: List[Dict[str, Any]], brief: str = "") -> List[Dict[str, Any]]:
    """What a project of this kind always needs, that the brief never said.

    Returns Missing requirements only: each carries the question that would
    settle it, and evidence pointing at the line that implies it.
    """
    text = " ".join(str(brief or "").split()).lower()
    if not text:
        return []
    best: Optional[Dict[str, Any]] = None
    best_score = 0
    for kind in SCOPE_TYPES:
        score = sum(1 for pattern in kind["detect"] if re.search(pattern, text))
        if score > best_score:
            best, best_score = kind, score
    if best is None:
        return []
    sentences = _sentences(brief)
    evidence = "Implied by: %s" % (sentences[0] if sentences else str(brief).strip()[:120])
    gaps: List[Dict[str, Any]] = []
    for item in best["items"]:
        if _covered(item, requirements):
            continue
        gaps.append(
            {
                "title": item["title"],
                "category": item["category"],
                "status": "missing",
                "confidence": 0.45,
                "evidence": evidence,
                "assumptions": [item["question"]],
                "question": item["question"],
                "source": "implied",
            }
        )
    return gaps[:12]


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
    # The client asked for something in their own words. Where those words are
    # specific enough to name the thing (three or more of them, and not a vague
    # phrase), the requirement carries them, so a scenario kept under "reviews
    # and star ratings" is recognisable later instead of reading "Product
    # listings" - the category it happens to sit in.
    title = best["title"]
    spoken = _title_from_text(text)
    spoken = re.sub(r"^(add|let customers|let users|allow customers|allow users)\s+", "", spoken, flags=re.IGNORECASE)
    if spoken:
        spoken = spoken[:1].upper() + spoken[1:]
    if not vague and len(spoken.split()) >= 3:
        title = spoken
    return [
        {
            "title": title,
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
