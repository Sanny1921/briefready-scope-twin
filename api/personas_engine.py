"""Five lenses over one analysed project, then a debate between them.

Each persona reads the same analysis and writes its own findings, each finding
citing a requirement id with a severity and what it wants changed. Nothing here
calls a model: the lenses are rules over what the engine already computed, so the
same brief produces the same review twice, and a model can fill the same shapes
later without the interface changing.

The debate is a second pass, not five lists side by side: where two personas land
on the same requirement with different wants, the second answers the first's
finding by its id.
"""
from typing import Any, Dict, List, Optional

PERSONAS = ("client", "developer", "user", "security", "investor")

PERSONA_LABEL = {
    "client": "Client",
    "developer": "Developer",
    "user": "User",
    "security": "Security",
    "investor": "Investor",
}

SEVERITY_ORDER = {"high": 0, "medium": 1, "low": 2}

SECURITY_CATEGORIES = {"Authentication", "Payments", "Data & Privacy", "Admin & Back Office"}
COMMERCIAL_CATEGORIES = {"Payments", "Reporting & Analytics", "Admin & Back Office"}


def _finding(persona: str, req: Dict[str, Any], severity: str, claim: str, wants: str) -> Dict[str, Any]:
    return {
        "id": "%s:%s:%d" % (persona, req.get("id", "?"), abs(hash(claim)) % 100000),
        "persona": persona,
        "persona_label": PERSONA_LABEL[persona],
        "requirement_id": req.get("id"),
        "requirement_title": req.get("title"),
        "severity": severity,
        "claim": claim,
        "wants": wants,
    }


def _requirements(analysis: Dict[str, Any]) -> List[Dict[str, Any]]:
    project = analysis.get("project") or {}
    return [r for r in (project.get("requirements") or []) if isinstance(r, dict)]


def _by_category(requirements: List[Dict[str, Any]], categories: set) -> List[Dict[str, Any]]:
    return [r for r in requirements if r.get("category") in categories]


def _effort_share(analysis: Dict[str, Any], req: Dict[str, Any]) -> float:
    effort = analysis.get("effort") or {}
    total = float(effort.get("high") or 0) or 1.0
    own = float((req.get("effort") or {}).get("high") or 0)
    return own / total


def _hours(req: Dict[str, Any]) -> str:
    effort = req.get("effort") or {}
    low, high = effort.get("low"), effort.get("high")
    if low and high:
        return "%s-%s h" % (low, high)
    return "%s h" % (high or low or "?")


def _heaviest(req: Dict[str, Any]) -> Optional[Dict[str, Any]]:
    """The work item this requirement actually spends its hours on."""
    items = [item for item in (req.get("work_items") or []) if item.get("hours")]
    if not items:
        return None
    return max(items, key=lambda item: int(item.get("hours") or 0))


def _spend(req: Dict[str, Any], others: Optional[List[Dict[str, Any]]] = None) -> str:
    """Where the hours go, in the requirement's own words.

    Work items are shared across requirements, so a line can carry hours that
    another line also uses. Saying so keeps two findings on two different
    requirements from reading as the same sentence with the name swapped.
    """
    heavy = _heaviest(req)
    if not heavy:
        return "no work breakdown behind it"
    label = str(heavy.get("label") or heavy.get("key") or "the main piece")
    key = heavy.get("key")
    shared = 0
    if others:
        shared = sum(1 for other in others
                     if other.get("id") != req.get("id")
                     and key in {item.get("key") for item in (other.get("work_items") or [])})
    if not shared:
        return "%s (%s h)" % (label[0].lower() + label[1:], heavy.get("hours"))
    own = sum(int(item.get("hours") or 0) for item in (req.get("work_items") or [])
              if not any(item.get("key") in {other_item.get("key") for other_item in (other.get("work_items") or [])}
                         for other in (others or []) if other.get("id") != req.get("id")))
    tail = ("%s h of it is %s's own" % (own, req.get("title")) if own
            else "%s adds no hours of its own beyond that block" % req.get("title"))
    return "%s (%s h, shared with %d other requirement%s; %s)" % (
        label[0].lower() + label[1:], heavy.get("hours"), shared, "" if shared == 1 else "s", tail)


# What a missing requirement would mean for the client, by what it is.
CLIENT_ASK = {
    "Authentication": "Ask whether customers want accounts at all, or whether guest checkout would do instead of %s.",
    "Payments": "Ask whether they take money online at all before pricing %s.",
    "Content & Pages": "Ask what %s has to say, or leave it out of the first quote.",
    "Search": "Ask whether customers have said they cannot find things, or drop %s.",
    "Notifications": "Ask whether anyone has asked to be emailed or texted by %s.",
    "Admin & Back Office": "Ask who would sit in %s and how often.",
    "Reporting & Analytics": "Ask which decision %s would change.",
    "Shopping Cart": "Ask whether people buy one thing at a time or a basketful in %s.",
}

INVESTOR_ASK = {
    "Authentication": "Ask what %s buys: repeat orders, or only a login screen to maintain.",
    "Payments": "Ask what share of orders would be paid through %s before paying to build it.",
    "Content & Pages": "Ask whether %s brings visitors in or only fills space.",
    "Search": "Ask how often customers fail to find something today, and what %s would change.",
    "Notifications": "Ask what %s earns back per message it sends.",
    "Admin & Back Office": "Ask how many hours a week %s saves the person using it.",
    "Reporting & Analytics": "Ask which decision changes once %s exists.",
}


def client_lens(analysis: Dict[str, Any]) -> List[Dict[str, Any]]:
    """Challenges requirements and business expectations."""
    out = []
    for req in _requirements(analysis):
        status = req.get("status")
        if status == "missing":
            out.append(_finding(
                "client", req, "high",
                "The brief never asks for %s. At %s it is work we would be putting in front of the "
                "client unasked, and most of it sits in %s." % (
                    req.get("title"), _hours(req), _spend(req, _requirements(analysis))),
                (CLIENT_ASK.get(req.get("category"),
                                "Confirm the client wants %s before it is planned or priced.") % req.get("title")),
            ))
        elif status == "unclear":
            evidence = (req.get("evidence") or "").strip().strip('"')
            said = ('The brief says "%s", but not what %s has to do' % (evidence, req.get("title"))
                    if evidence else "The brief names %s without saying what it has to do" % req.get("title"))
            out.append(_finding(
                "client", req, "medium",
                "%s, so nobody has agreed what done means. It is %s of work." % (said, _hours(req)),
                "Ask what %s must do before it is quoted." % req.get("title"),
            ))
        elif req.get("proposed"):
            out.append(_finding(
                "client", req, "medium",
                "%s came from us, not from the brief, and it adds %s to the plan." % (
                    req.get("title"), _hours(req)),
                "Put %s to the client as a proposal, not as part of the plan." % req.get("title"),
            ))
    return out


def developer_lens(analysis: Dict[str, Any]) -> List[Dict[str, Any]]:
    """Identifies implementation difficulty."""
    out = []
    order = (analysis.get("metrics") or {}).get("order") or []
    cycles = (analysis.get("metrics") or {}).get("cycles") or []
    for req in _requirements(analysis):
        needs = req.get("depends_on") or []
        if len(needs) >= 2:
            out.append(_finding(
                "developer", req, "high",
                "This waits on %d other requirements (%s), so it cannot start until they are done." % (len(needs), ", ".join(needs)),
                "Build %s first, or split this so part of it can ship earlier." % ", ".join(needs),
            ))
        elif len(needs) == 1:
            out.append(_finding(
                "developer", req, "low",
                "One dependency (%s) has to land before this one." % needs[0],
                "Keep the order in the build sequence.",
            ))
        if not (req.get("work_items") or []):
            out.append(_finding(
                "developer", req, "medium",
                "There is no work breakdown behind this requirement, so the estimate is a guess.",
                "Break it into work items before committing to a date.",
            ))
    for cycle in cycles:
        first = next((r for r in _requirements(analysis) if r.get("id") in cycle), None)
        if first:
            out.append(_finding(
                "developer", first, "high",
                "These requirements depend on each other in a loop (%s), which cannot be built as written." % " -> ".join(cycle),
                "Break the cycle by agreeing which one comes first.",
            ))
    if order:
        out.append({
            "id": "developer:order:build-sequence",
            "persona": "developer",
            "persona_label": PERSONA_LABEL["developer"],
            "requirement_id": order[0] if order else None,
            "requirement_title": None,
            "severity": "low",
            "claim": "The build order is %s." % " -> ".join(order[:8]),
            "wants": "Work the sequence, not the list.",
        })
    return out


def user_lens(analysis: Dict[str, Any]) -> List[Dict[str, Any]]:
    """Simulates user expectations and usability problems."""
    out = []
    for req in _requirements(analysis):
        question = (req.get("question") or "").strip()
        if question:
            out.append(_finding(
                "user", req, "medium",
                "Someone using %s hits an unanswered question: %s" % (req.get("title"), question),
                "Answer that before %s is built, or the screen will be built on a guess." % req.get("title"),
            ))
        if req.get("category") in {"Content & Pages", "Search", "Product Catalog"} and req.get("status") == "missing":
            out.append(_finding(
                "user", req, "low",
                "%s is the first thing a visitor meets, and the brief never says what it should show." % req.get("title"),
                "Write what %s shows before it is built, including the empty case." % req.get("title"),
            ))
    return out


def security_lens(analysis: Dict[str, Any]) -> List[Dict[str, Any]]:
    """Identifies security and privacy weaknesses."""
    out = []
    for req in _by_category(_requirements(analysis), SECURITY_CATEGORIES):
        assumptions = " ".join(req.get("assumptions") or [])
        if req.get("category") == "Authentication":
            out.append(_finding(
                "security", req, "high",
                "%s is where a build leaks: session handling, password storage and reset flows all live here." % req.get("title"),
                "State how %s keeps a session and how a reset link is limited, in writing." % req.get("title"),
            ))
        elif req.get("category") == "Payments":
            out.append(_finding(
                "security", req, "high",
                "%s decides who holds card data and who is liable when it fails." % req.get("title"),
                "Use a hosted provider for %s and never store card numbers." % req.get("title"),
            ))
        elif req.get("category") == "Data & Privacy":
            out.append(_finding(
                "security", req, "medium",
                "%s collects personal data, and the brief does not say for how long or who can see it." % req.get("title"),
                "Agree a retention rule and who can read it.",
            ))
        elif req.get("category") == "Admin & Back Office":
            out.append(_finding(
                "security", req, "medium",
                "%s is the highest-value target in the build: one session there reaches every order." % req.get("title"),
                "Require a role check on every admin action, not just on the page.",
            ))
        if assumptions and "assum" in assumptions.lower():
            out.append(_finding(
                "security", req, "low",
                "This rests on an assumption (%s) rather than a stated rule." % assumptions[:120],
                "Turn the assumption into a written rule before build.",
            ))
    return out


def investor_lens(analysis: Dict[str, Any]) -> List[Dict[str, Any]]:
    """Questions business viability and unnecessary expenditure."""
    out = []
    effort = analysis.get("effort") or {}
    for req in _requirements(analysis):
        share = _effort_share(analysis, req)
        if share >= 0.2:
            out.append(_finding(
                "investor", req, "high",
                "%s carries %d%% of the high-end effort (%s), and most of that is %s." % (
                    req.get("title"), round(share * 100), _hours(req), _spend(req, _requirements(analysis))),
                (INVESTOR_ASK.get(req.get("category"),
                                  "Ask what %s buys before paying for it.") % req.get("title")),
            ))
        if req.get("status") == "missing" and req.get("category") in COMMERCIAL_CATEGORIES:
            out.append(_finding(
                "investor", req, "medium",
                "%s is commercial scope the client never asked for, at %s." % (
                    req.get("title"), _hours(req)),
                "Leave %s out of the first quote and price it separately if they ask." % req.get("title"),
            ))
    high = effort.get("high")
    if high:
        out.append({
            "id": "investor:total:effort",
            "persona": "investor",
            "persona_label": PERSONA_LABEL["investor"],
            "requirement_id": None,
            "requirement_title": None,
            "severity": "medium",
            "claim": "The whole plan is %s-%s hours at the high end." % (effort.get("low"), high),
            "wants": "Decide the budget before the scope grows further.",
        })
    return out


LENSES = {
    "client": client_lens,
    "developer": developer_lens,
    "user": user_lens,
    "security": security_lens,
    "investor": investor_lens,
}


def _conflicts(findings: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    """Two personas, one requirement, different wants."""
    by_req: Dict[str, List[Dict[str, Any]]] = {}
    for finding in findings:
        rid = finding.get("requirement_id")
        if not rid:
            continue
        by_req.setdefault(rid, []).append(finding)
    out = []
    for rid, items in by_req.items():
        personas = {item["persona"] for item in items}
        if len(personas) < 2:
            continue
        ordered = sorted(items, key=lambda f: SEVERITY_ORDER.get(f["severity"], 3))
        first, second = ordered[0], ordered[1]
        if first["persona"] == second["persona"]:
            continue
        out.append({
            "id": "conflict:%s" % rid,
            "requirement_id": rid,
            "requirement_title": first.get("requirement_title"),
            "subject": "Two reviewers want different things from %s" % (first.get("requirement_title") or rid),
            "sides": [
                {"persona": first["persona"], "persona_label": first["persona_label"], "claim": first["claim"], "wants": first["wants"], "finding_id": first["id"]},
                {"persona": second["persona"], "persona_label": second["persona_label"], "claim": second["claim"], "wants": second["wants"], "finding_id": second["id"]},
            ],
        })
    return out


def _debate(conflicts: List[Dict[str, Any]], findings: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    """The second pass: one persona answers the other's finding by its id."""
    index = {f["id"]: f for f in findings}
    out = []
    for conflict in conflicts:
        left, right = conflict["sides"][0], conflict["sides"][1]
        answering = index.get(right["finding_id"])
        answering_to = index.get(left["finding_id"])
        if not answering or not answering_to:
            continue
        agrees = answering["persona"] in ("user", "security") and answering_to["persona"] == "client"
        # The answer is the responder's own position in its own words, without
        # the scaffolding: the screen already says who is speaking and what the
        # two of them disagree about, so repeating it here read as filler.
        response = str(answering["wants"]).strip()
        out.append({
            "id": "debate:%s" % conflict["id"],
            "answers_finding_id": left["finding_id"],
            "responder_finding_id": right["finding_id"],
            "responder": answering["persona"],
            "responder_label": answering["persona_label"],
            "to_persona": answering_to["persona"],
            "to_persona_label": answering_to["persona_label"],
            "requirement_id": conflict["requirement_id"],
            "response": response,
            "outcome": "unresolved" if not agrees else "narrows",
            "needs_decision_from": "client" if not agrees else None,
        })
    return out


def _missing(analysis: Dict[str, Any]) -> List[Dict[str, Any]]:
    """Requirements the brief never mentioned, kept separate from conflicts."""
    out = []
    for req in _requirements(analysis):
        if req.get("status") != "missing":
            continue
        out.append({
            "id": "missing:%s" % req.get("id"),
            "requirement_id": req.get("id"),
            "title": req.get("title"),
            "category": req.get("category"),
            "why": "The brief never mentions it; it was proposed by the tool.",
            "raised_by": ["client", "investor"],
        })
    return out


def _questions(analysis: Dict[str, Any], findings: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    """A list a person could send to a client before build starts."""
    out = []
    seen = set()
    for req in _requirements(analysis):
        question = (req.get("question") or "").strip()
        if question and question not in seen:
            seen.add(question)
            out.append({"question": question, "requirement_id": req.get("id"),
                        "raised_by": ["user", "client"], "status": "open"})
    for finding in findings:
        if finding["severity"] != "high":
            continue
        asked = "%s: %s" % (finding.get("requirement_title") or "the plan", finding["wants"])
        if asked in seen:
            continue
        seen.add(asked)
        out.append({"question": asked, "requirement_id": finding.get("requirement_id"),
                    "raised_by": [finding["persona"]], "status": "open"})
    return out


def _consolidated(findings: List[Dict[str, Any]], conflicts: List[Dict[str, Any]],
                  missing: List[Dict[str, Any]], questions: List[Dict[str, Any]],
                  debate: List[Dict[str, Any]]) -> Dict[str, Any]:
    high = [f for f in findings if f["severity"] == "high"]
    counts = {persona: len([f for f in findings if f["persona"] == persona]) for persona in PERSONAS}
    return {
        "headline": "%d findings across five reviews: %d high, %d conflicts, %d missing requirements, %d questions." % (
            len(findings), len(high), len(conflicts), len(missing), len(questions)),
        "counts": counts,
        "must_fix_before_build": [
            {"requirement_id": f["requirement_id"], "title": f.get("requirement_title"),
             "persona": f["persona"], "wants": f["wants"]}
            for f in sorted(high, key=lambda f: SEVERITY_ORDER.get(f["severity"], 3))[:8]
        ],
        "needs_a_client_decision": [d["answers_finding_id"] for d in debate if d["outcome"] == "unresolved"],
        "verdict": "Do not quote until the high findings and the unresolved debates are answered.",
    }


def assess(analysis: Dict[str, Any], persona: Optional[str] = None) -> Dict[str, Any]:
    """The whole review, or one persona's findings if a persona is named."""
    if not isinstance(analysis, dict) or not (analysis.get("project") or {}).get("requirements"):
        raise ValueError("Analyse a brief before asking for the review.")

    wanted = [persona] if persona else list(PERSONAS)
    for name in wanted:
        if name not in LENSES:
            raise ValueError("Unknown persona: %s" % name)

    findings: List[Dict[str, Any]] = []
    per_persona: Dict[str, List[Dict[str, Any]]] = {}
    for name in wanted:
        items = LENSES[name](analysis)
        per_persona[name] = items
        findings.extend(items)

    conflicts = _conflicts(findings) if len(wanted) > 1 else []
    debate = _debate(conflicts, findings) if conflicts else []
    missing = _missing(analysis) if len(wanted) > 1 else []
    questions = _questions(analysis, findings) if len(wanted) > 1 else []
    consolidated = _consolidated(findings, conflicts, missing, questions, debate) if len(wanted) > 1 else None

    return {
        "personas": [{"id": name, "label": PERSONA_LABEL[name], "findings": per_persona[name]} for name in wanted],
        "findings": findings,
        "conflicts": conflicts,
        "debate": debate,
        "missing": missing,
        "questions": questions,
        "consolidated": consolidated,
        "engine": "rules",
    }
