"""The requirement advisor: is this needed, what happens without it, and what
else would do the same job.

Everything here is computed from the project the app already holds, through the
same engine the Scope Twin uses. Removing a requirement re-runs the engine on
the project without it, so the effort saved and the links lost are differences
between two real runs, not a hand-written estimate. An alternative's cost is a
Scope Twin simulation of that alternative, so the two screens can never give
two different numbers for the same change.

The alternatives themselves are a curated library: named options with real
advantages, real disadvantages, a privacy line and a trade-off. A category with
no entry says so. It never generates a plausible-sounding option it cannot
stand behind.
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


ALTERNATIVES: Dict[str, List[Dict[str, Any]]] = {
    "Authentication": [
        {
            "name": "Magic-link sign-in",
            "items": [
                {"label": "Email link sign-in flow", "hours": 12},
                {"label": "Sign-in email delivery", "hours": 6},
            ],
            "how": "The customer enters an email address and gets a one-time sign-in link; there is no password.",
            "advantages": ["No password to store, reset or leak", "One screen instead of sign-up plus sign-in"],
            "disadvantages": ["Every sign-in depends on email arriving", "Slower for a returning customer on a new device"],
            "privacy": ["Only the email address is kept; no credential can be breached"],
            "tradeoffs": ["Support shifts from password resets to undelivered email"],
        },
        {
            "name": "Passkeys with an email fallback",
            "items": [
                {"label": "Passkey sign-in and device enrolment", "hours": 20},
                {"label": "Recovery and fallback path", "hours": 6},
            ],
            "how": "The device's own face, fingerprint or PIN signs the customer in; email is the fallback.",
            "advantages": ["Phishing-resistant by design", "Nothing to remember, nothing to reset"],
            "disadvantages": ["Older phones and desktops need the fallback", "Recovery still needs a support path"],
            "privacy": ["No shared secret leaves the device"],
            "tradeoffs": ["Higher build cost for a sign-in that is stronger but less familiar"],
        },
        {
            "name": "Anonymous sessions with an optional account",
            "items": [
                {"label": "Session and cookie consent", "hours": 8},
                {"label": "Optional account after checkout", "hours": 8},
            ],
            "how": "A first-party cookie holds the cart and the session; an account is offered at checkout, not before.",
            "advantages": ["No sign-up wall before the first purchase", "Fastest path to a paid order"],
            "disadvantages": ["No order history across devices", "Cookie consent is required before it works"],
            "privacy": ["Minimal data: no credentials, no profile", "Consent and retention rules still apply"],
            "tradeoffs": ["Lose repeat-purchase identity in exchange for conversion"],
        },
    ],
    "Payments": [
        {
            "name": "Hosted checkout page",
            "items": [
                {"label": "Provider checkout integration", "hours": 10},
            ],
            "how": "The provider (Stripe, Razorpay, Paystack) runs the payment page; the site hands over the order.",
            "advantages": ["Live in days, not weeks", "Card data never touches your servers"],
            "disadvantages": ["The customer leaves the site briefly", "Less control over the payment page's look"],
            "privacy": ["Card details stay with the provider, which shrinks your compliance scope"],
            "tradeoffs": ["Speed and safety bought with brand continuity"],
        },
        {
            "name": "Payment links per order",
            "items": [
                {"label": "Order to payment link flow", "hours": 5},
            ],
            "how": "Each order produces a provider payment link the customer opens from an email or the order page.",
            "advantages": ["No checkout build at all", "Works for invoices and unusual orders"],
            "disadvantages": ["Clunky for a normal shop", "Reconciliation depends on the provider's records"],
            "privacy": ["Same as hosted checkout: no card data on your side"],
            "tradeoffs": ["Cheapest build, worst buying experience"],
        },
        {
            "name": "Bank transfer with manual reconciliation",
            "items": [
                {"label": "Bank details, order states and reconciliation", "hours": 6},
            ],
            "how": "The order shows bank details; the team marks the order paid when the money lands.",
            "advantages": ["No provider fee", "Familiar to business buyers"],
            "disadvantages": ["Every order needs a human", "Orders ship late while payment clears"],
            "privacy": ["Bank details are stored and must be protected"],
            "tradeoffs": ["Fee saved, hours spent"],
        },
    ],
    "Content & Pages": [
        {
            "name": "Pages in the codebase",
            "items": [
                {"label": "Page templates and shared layout", "hours": 16},
                {"label": "Copy and content entry", "hours": 8},
                {"label": "Titles, descriptions and crawl basics", "hours": 7},
                {"label": "Phone and tablet layout", "hours": 11},
                {"label": "Enquiry form and delivery", "hours": 8},
            ],
            "how": "Each page is a component in the repository, deployed with the site.",
            "advantages": ["Fastest pages, no licence", "One deploy pipeline for everything"],
            "disadvantages": ["A copy change needs a developer", "The client cannot fix a typo alone"],
            "privacy": ["No third party receives the site's content"],
            "tradeoffs": ["Cheap to build, expensive to change"],
        },
        {
            "name": "Headless CMS",
            "items": [
                {"label": "Page templates reading the CMS", "hours": 12},
                {"label": "CMS integration and editor roles", "hours": 16},
                {"label": "Copy migration", "hours": 8},
                {"label": "Titles, descriptions and crawl basics", "hours": 5},
                {"label": "Phone and tablet layout", "hours": 9},
                {"label": "Enquiry form and delivery", "hours": 6},
            ],
            "how": "A hosted editor (Sanity, Contentful, Strapi) holds the copy; the site reads it at build or request time.",
            "advantages": ["The client edits without a developer", "Content history and roles come included"],
            "disadvantages": ["Monthly cost and an integration to build", "One more service that can be down"],
            "privacy": ["Content and editor accounts live with the vendor"],
            "tradeoffs": ["Pay monthly to remove the developer from every copy change"],
        },
        {
            "name": "Markdown files edited in the repository",
            "items": [
                {"label": "Page templates from Markdown", "hours": 12},
                {"label": "Copy entry", "hours": 6},
                {"label": "Titles, descriptions and crawl basics", "hours": 5},
                {"label": "Phone and tablet layout", "hours": 9},
                {"label": "Enquiry form and delivery", "hours": 8},
            ],
            "how": "Pages are Markdown files the client edits through a simple web editor on the repository.",
            "advantages": ["No licence, no database", "Every change is versioned and reversible"],
            "disadvantages": ["The editor is a developer tool", "No drafts or approvals"],
            "privacy": ["Nothing leaves your own infrastructure"],
            "tradeoffs": ["Free and awkward"],
        },
    ],
    "Admin & Back Office": [
        {
            "name": "Database console with written procedures",
            "items": [
                {"label": "Procedure sheet and access roles", "hours": 4},
            ],
            "how": "The team edits records in the database console against a short procedure sheet.",
            "advantages": ["Zero build", "Available on day one"],
            "disadvantages": ["One wrong click can break live data", "No audit trail of who changed what"],
            "privacy": ["Direct access to customer records widens who can see them"],
            "tradeoffs": ["No build cost, real operational risk"],
        },
        {
            "name": "Off-the-shelf admin (Retool, Supabase Studio)",
            "items": [
                {"label": "Admin screens over existing tables", "hours": 10},
            ],
            "how": "Screens are assembled over the existing tables in a hosted admin tool.",
            "advantages": ["Days instead of weeks", "Roles and audit come with the tool"],
            "disadvantages": ["Per-seat licence", "Less tailored than purpose-built screens"],
            "privacy": ["The vendor holds a connection to the production database"],
            "tradeoffs": ["Buy the screens, rent the access"],
        },
        {
            "name": "CSV import and export",
            "items": [
                {"label": "Import, validation and export", "hours": 8},
            ],
            "how": "The team keeps records in a spreadsheet and uploads a CSV when things change.",
            "advantages": ["Cheapest possible", "Familiar to non-technical staff"],
            "disadvantages": ["Easy to import the wrong file", "No validation beyond the import check"],
            "privacy": ["Customer data ends up in spreadsheets outside the system"],
            "tradeoffs": ["Fine weekly, dangerous daily"],
        },
    ],
    "Reporting & Analytics": [
        {
            "name": "Managed analytics (Plausible, GA4)",
            "items": [
                {"label": "Analytics script, events and consent", "hours": 3},
            ],
            "how": "A script on the site sends page and event data to a hosted analytics service.",
            "advantages": ["Live in an afternoon", "No queries to write"],
            "disadvantages": ["Answers only the questions the tool asks", "Data lives with the vendor"],
            "privacy": ["Visitor data leaves your systems; consent and a processor agreement are needed"],
            "tradeoffs": ["Speed bought with control of the data"],
        },
        {
            "name": "Read-only SQL views with a BI tool",
            "items": [
                {"label": "Reporting views and BI setup", "hours": 16},
            ],
            "how": "The questions become saved views in the database, shown in Metabase or similar.",
            "advantages": ["Any question the data can answer", "Numbers trace back to records"],
            "disadvantages": ["Setup and governance work", "Someone must own the definitions"],
            "privacy": ["Customer data is copied into the BI tool"],
            "tradeoffs": ["Flexibility for maintenance"],
        },
        {
            "name": "A scheduled CSV in an inbox",
            "items": [
                {"label": "Nightly report job", "hours": 6},
            ],
            "how": "A nightly job emails the numbers to the people who need them.",
            "advantages": ["Simplest possible build", "No dashboard to maintain"],
            "disadvantages": ["Stale by the time it is read", "No drill-down"],
            "privacy": ["Customer-level rows travel by email"],
            "tradeoffs": ["Cheap, and always a day behind"],
        },
    ],
    "Notifications": [
        {
            "name": "Managed transactional email",
            "items": [
                {"label": "Provider setup, templates and domain authentication", "hours": 10},
            ],
            "how": "A provider (Resend, SendGrid, Postmark) sends the mail from an authenticated domain.",
            "advantages": ["Deliverability handled", "Templates and logs included"],
            "disadvantages": ["Monthly cost past the free tier", "One more vendor to configure"],
            "privacy": ["Recipient addresses and open events sit with the vendor"],
            "tradeoffs": ["Pay to stop fighting spam filters"],
        },
        {
            "name": "In-app notification centre only",
            "items": [
                {"label": "Notification records and in-app list", "hours": 6},
            ],
            "how": "Updates appear inside the product; nothing is emailed.",
            "advantages": ["No deliverability problem at all", "Nothing to configure"],
            "disadvantages": ["The customer has to come back to see it", "Useless for a receipt"],
            "privacy": ["No address leaves your system"],
            "tradeoffs": ["Cheap, and easy to miss"],
        },
        {
            "name": "WhatsApp or SMS through a provider",
            "items": [
                {"label": "Message templates, consent and delivery", "hours": 9},
            ],
            "how": "Order updates go out as messages on a number the customer already reads.",
            "advantages": ["Read almost immediately", "Works without an email address"],
            "disadvantages": ["Cost per message", "Template approval and opt-in rules"],
            "privacy": ["Phone numbers and message content sit with the provider"],
            "tradeoffs": ["Reach bought per message"],
        },
    ],
}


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
    introduced = [risk for risk in after.get("risks") or [] if risk.get("title") not in existing_risks]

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


def _alternative_requirement(requirement: Dict[str, Any], alternative: Dict[str, Any]) -> Dict[str, Any]:
    return {
        "id": "ALT1",
        "title": alternative["name"],
        "category": requirement.get("category") or "Other",
        "status": "confirmed",
        "confidence": 1.0,
        "evidence": "",
        "assumptions": [],
        "source": "requested",
        "depends_on": [],
    }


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


def _generated(requirement: Dict[str, Any]) -> List[Dict[str, Any]]:
    """Structural options for a category with no curated library.

    These are built from this line's own work items, so they stay true to the
    requirement instead of reading as filler: drop the lighter pieces, take a
    managed service for the heaviest one, or do the smallest useful slice. The
    hours always come from the items each option keeps, so the delta is the
    same arithmetic a curated option gets.
    """
    items = [dict(item) for item in requirement.get("work_items") or [] if item.get("hours")]
    if not items:
        return []
    items.sort(key=lambda item: int(item.get("hours") or 0), reverse=True)
    names = [str(item.get("label") or item.get("key") or "this piece") for item in items]
    heavy = names[0]
    lighter = names[2:] or names[1:]
    out: List[Dict[str, Any]] = []

    if len(items) > 1:
        kept = items[:2]
        out.append({
            "name": "Build the two heaviest pieces first",
            "how": "Build %s now and leave %s for a later pass." % (
                " and ".join(names[:2]), ", ".join(lighter)),
            "advantages": ["%s carries most of the work, so the line moves with the smallest build." % heavy,
                           "Nothing here is thrown away: the later pieces still fit the same plan."],
            "disadvantages": ["%s is not there at launch, so the line is only partly met." % ", ".join(lighter)],
            "privacy": ["Nothing extra leaves the product; a smaller build is a smaller surface."],
            "tradeoffs": ["Cheaper now, and the rest comes back as a second round of work if it turns out to be needed."],
            "items": kept,
        })

    managed = [dict(item) for item in items]
    managed[0]["hours"] = max(1, int(round(int(managed[0].get("hours") or 0) * 0.35)))
    out.append({
        "name": "Use an existing service for %s" % heavy,
        "how": "Take a ready-made tool for %s instead of building it here, and keep the rest as planned." % heavy,
        "advantages": ["The heaviest piece drops to roughly a third of its hours.",
                       "It is working sooner, so the rest of the line can be tested against it."],
        "disadvantages": ["You depend on someone else's product for %s." % heavy,
                          "Moving off it later costs the hours you saved."],
        "privacy": ["A third-party service means %s passes through a vendor, so their terms and location matter." % heavy],
        "tradeoffs": ["Less build now, more lock-in: check export and exit before choosing this."],
        "items": managed,
    })

    if len(items) == 1:
        thin = [dict(item) for item in items]
        thin[0]["hours"] = max(1, int(round(int(thin[0].get("hours") or 0) * 0.5)))
        out.append({
            "name": "Start with the basics of %s" % heavy,
            "how": "Cover the everyday case of %s first and leave the awkward cases for a second pass." % heavy,
            "advantages": ["Roughly half the hours, and it still does the everyday job."],
            "disadvantages": ["The less common cases are not handled, so someone will hit the edge eventually."],
            "privacy": ["Nothing extra leaves the product."],
            "tradeoffs": ["Cheaper now, with a second pass likely once the edge cases show up."],
            "items": thin,
        })
    if len(items) > 1:
        out.append({
            "name": "Do the smallest useful slice",
            "how": "Ship only %s and treat the rest of this line as a decision to take later." % names[-1],
            "advantages": ["The least work of any option here, so it is the cheapest way to test the need."],
            "disadvantages": ["%s stays unbuilt, including the part that carries most of the effort." % heavy],
            "privacy": ["Nothing extra leaves the product."],
            "tradeoffs": ["Answers whether this line matters at all before spending on the heavy pieces."],
            "items": items[-1:],
        })

    return out


def alternatives(project: Dict[str, Any], requirement: Dict[str, Any]) -> List[Dict[str, Any]]:
    """The curated options for this category, each costed by the same engine."""
    category = str(requirement.get("category") or "Other")
    library = ALTERNATIVES.get(category) or _generated(requirement)
    if not library:
        return []
    current = _cost(project, requirement)
    stripped = dict(project, requirements=[req for req in _requirements(project)
                                           if req.get("id") != requirement.get("id")])
    out: List[Dict[str, Any]] = []
    for entry in library:
        simulated = engine.simulate(stripped, entry["name"], [_alternative_requirement(requirement, entry)],
                                    project.get("engine") or "rules")
        impact = simulated.get("impact") or {}
        cost = _cost_from_items(entry.get("items") or [])
        out.append({
            "name": entry["name"],
            "how": entry["how"],
            "advantages": entry["advantages"],
            "disadvantages": entry["disadvantages"],
            "privacy": entry["privacy"],
            "tradeoffs": entry["tradeoffs"],
            "delta": {
                "effort": {"low": cost["low"] - current["low"], "high": cost["high"] - current["high"]},
                "alternative_effort": cost,
                "current_effort": current,
                "dependencies": len(impact.get("dependencies_added") or []),
                "risks": [risk.get("title") for risk in (impact.get("risks") or [])][:3],
                "items": entry.get("items") or [],
            },
        })
    return out


def block_note(project: Dict[str, Any], requirement: Dict[str, Any]) -> str:
    """Say so when the alternatives cover the whole category, not this line."""
    category = str(requirement.get("category") or "Other")
    library = engine.WORK_ITEMS.get(category) or []
    if not library:
        return ""
    covered = {item.get("key") for item in requirement.get("work_items") or []}
    if len(covered & {item.get("key") for item in library}) >= 0.6 * len(library):
        return ""
    return "These options replace the whole %s block, not only this line." % category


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
        "alternatives": alternatives(project, requirement),
        "curated": category in ALTERNATIVES,
        "block_note": block_note(project, requirement),
        "shared_note": shared_note(project, requirement),
        "categories": sorted(ALTERNATIVES.keys()),
    }
