"""Improvement 3: the brief that writes itself back to the client.

One document, built from the project the app already holds. Nothing here calls
a model and nothing is invented: the scope lines, the effort range, the open
questions and the diff all come from the analysis the engine produced. What
this module adds is the part a client needs and the app does not show: plain
acceptance criteria per requirement, one numbered question list, and a diff
that says what came from the brief and what we had to assume.

The document is the same object the screen renders, the Markdown download and
the shared page. One builder, so the three can never disagree.
"""
from __future__ import annotations

import re
import time
from typing import Any, Dict, List, Optional

# Acceptance criteria, curated per work item. The engine's work item keys are a
# fixed set, so these are written once, in the client's language, and every
# requirement inherits the criteria for the work it actually contains. A key
# with no line here falls back to a sentence naming the work, never to a guess.
ACCEPTANCE: Dict[str, List[str]] = {
    "auth_core": [
        "A new visitor can create an account with an email address and a password.",
        "A signed-in user stays signed in across visits until they sign out.",
    ],
    "auth_recovery": [
        "A user who forgets a password can reset it without contacting support.",
        "A reset link works once and expires.",
    ],
    "catalog_model": [
        "Products and categories can be created, edited and unpublished without a developer.",
        "Every product belongs to at least one category.",
    ],
    "catalog_ui": [
        "A visitor can browse a category and open a product page.",
        "A product page shows the price, availability and the images the client supplied.",
    ],
    "cart_ui": [
        "A visitor can add an item, change its quantity and remove it.",
        "The cart keeps its contents across a page reload.",
    ],
    "order_model": [
        "Every completed checkout produces one order with its line items and totals.",
        "An order can be looked up afterwards by its number.",
    ],
    "checkout_flow": [
        "A visitor can complete a purchase in one pass without leaving the site.",
        "The delivery address is captured once and reused for the order.",
    ],
    "payment_integration": [
        "A test payment succeeds end to end and the order is marked paid.",
        "A failed payment leaves the order unpaid and the customer is told why.",
    ],
    "billing_engine": [
        "A subscription renews on its cycle and the invoice is recorded.",
        "A cancelled subscription stops renewing at the end of the paid period.",
    ],
    "billing_ui": [
        "A customer can see their plan, its renewal date and their invoices.",
        "A customer can cancel without contacting support.",
    ],
    "webhook_recovery": [
        "A failed payment is retried and the customer is told what to do.",
        "A missed provider webhook is recovered without a manual fix.",
    ],
    "search_index": [
        "A search for a product name returns that product in the first results.",
        "An empty search shows the full catalogue rather than an error.",
    ],
    "admin_crud": [
        "An administrator can create, edit and remove the records the site runs on.",
        "A signed-in customer cannot reach the admin screens.",
    ],
    "notification_channel": [
        "The customer receives an order confirmation email within a minute of paying.",
        "A failed send is visible to the administrator instead of failing silently.",
    ],
    "reviews_core": [
        "A signed-in customer can leave one review per product.",
        "A review appears on the product page only after it is approved.",
    ],
    "reporting_core": [
        "The dashboard shows the numbers the client named, for a chosen date range.",
        "Every figure on the dashboard can be traced to the records behind it.",
    ],
    "integration_core": [
        "The third-party service is called with credentials the client controls.",
        "A failure from that service is shown to the user in plain words.",
    ],
    "infra_core": [
        "The site has a staging address and a live address, and both deploy from one source.",
        "An error on the live site is recorded where the team can see it.",
    ],
    "page_templates": [
        "Every page the client listed exists and shares one layout.",
        "A new page can be added without changing the layout.",
    ],
    "page_copy": [
        "Every page carries the client's own words, not placeholder text.",
        "The client can correct a page's text without a developer.",
    ],
    "seo_basics": [
        "Every page has its own title and description.",
        "The site returns a sitemap a search engine can read.",
    ],
    "mobile_layout": [
        "Every page works on a phone without sideways scrolling.",
        "The primary action on each page is reachable with a thumb.",
    ],
    "enquiry_form": [
        "A submitted enquiry reaches the address the client named.",
        "The form refuses an empty or malformed entry with a clear message.",
    ],
    "other_core": [
        "The requirement works end to end and the client has seen it working.",
    ],
}

STATUS_LABEL = {
    "confirmed": "In the brief",
    "unclear": "Needs your answer",
    "missing": "Not in the brief",
}

STATUS_ORDER = ("confirmed", "unclear", "missing")


def _clean(text: Any, limit: int = 0) -> str:
    out = " ".join(str(text or "").split())
    if limit and len(out) > limit:
        cut = out[:limit].rsplit(" ", 1)[0]
        out = cut + "."
    return out


def _norm(text: Any) -> str:
    return re.sub(r"[^a-z0-9]+", " ", str(text or "").lower()).strip()


def _dedupe(lines: List[str]) -> List[str]:
    seen, out = set(), []
    for line in lines:
        key = _norm(line)
        if key and key not in seen:
            seen.add(key)
            out.append(line)
    return out


def _ordered_work_items(requirement: Dict[str, Any]) -> List[Dict[str, Any]]:
    """The work a requirement contains, the work its own title names first.

    A broad category can carry five work items (Content & Pages does), and a
    requirement titled "Mobile layout" should lead with the phone work, not with
    whatever the engine happened to list first.
    """
    subject = set(_norm(requirement.get("title") or "").split())
    subject |= set(_norm(requirement.get("category") or "").split())
    subject -= {"and", "or", "the", "a", "of", "for", "with", "to", "in", "pages", "page"}

    def overlap(item: Dict[str, Any]) -> int:
        words = set(_norm(item.get("label") or "").split())
        words |= set(_norm(item.get("key") or "").replace("_", " ").split())
        return len(subject & words)

    items = list(requirement.get("work_items") or [])
    return sorted(items, key=overlap, reverse=True)


def acceptance_for(requirement: Dict[str, Any]) -> List[str]:
    """Two to four testable lines per requirement, from the work it contains."""
    lines: List[str] = []
    for item in _ordered_work_items(requirement)[:2]:
        key = str(item.get("key") or "")
        curated = ACCEPTANCE.get(key)
        if curated:
            lines.extend(curated)
        else:
            label = _clean(item.get("label") or "", 90).rstrip(".")
            if label:
                lower = label[0].lower() + label[1:]
                lines.append("Done when %s is working and the client has seen it." % lower)
    return _dedupe(lines)[:4]


def _why(requirement: Dict[str, Any], titles: Dict[str, str]) -> str:
    """One sentence, in the client's language, for why this line is on the page."""
    status = requirement.get("status")
    category = requirement.get("category") or "Other"
    if status == "confirmed":
        return "The brief names this under %s." % category
    if status == "unclear":
        return "The brief mentions this under %s but leaves the detail open." % category
    needs = [titles.get(dep, dep) for dep in requirement.get("depends_on") or []]
    if needs:
        return "Not in the brief. It needs %s in place first." % ", ".join(needs[:3])
    return "Not in the brief. A %s build normally needs it." % category


def _brief_phrase(requirement: Dict[str, Any]) -> str:
    """The words in the brief this requirement came from, not the whole brief.

    A client reading the document should see their own sentence, cut to the part
    that matters, with an ellipsis where the cut is. If the subject words are
    not in the evidence the whole evidence is returned, trimmed.
    """
    evidence = _clean(requirement.get("evidence") or "")
    if not evidence:
        return ""
    words = evidence.split()
    subject = set(_norm(requirement.get("title") or "").split())
    subject |= set(_norm(requirement.get("category") or "").split())
    subject -= {"and", "or", "the", "a", "of", "for", "with", "to", "in"}
    hit = None
    for index, word in enumerate(words):
        if _norm(word) in subject:
            hit = index
            break
    if hit is None:
        if len(words) <= 26:
            return evidence
        return " ".join(words[:26]) + " ..."
    start = max(0, hit - 5)
    end = min(len(words), start + 22)
    start = max(0, end - 22)
    phrase = " ".join(words[start:end])
    if start > 0:
        phrase = "... " + phrase
    if end < len(words):
        phrase = phrase + " ..."
    return phrase


def _document_title(project: Dict[str, Any]) -> str:
    """A title a client would accept on a page.

    The engine's title is cut at nine words, which is right for a chip and wrong
    for the top of a document: it ends mid-sentence. When it has been cut, the
    brief's own first sentence is the better title.
    """
    engine_title = _clean(project.get("title") or "", 0)
    brief = _clean(project.get("brief") or "", 0)
    sentence = ""
    if brief:
        match = re.match(r"(.+?[.!?])(\s|$)", brief)
        sentence = (match.group(1) if match else brief).strip()
    title = ""
    if (not engine_title or engine_title.endswith("\u2026")) and sentence:
        title = sentence
    else:
        title = engine_title
    title = title.rstrip("\u2026").strip().rstrip(".").strip()
    if not title:
        return "Project scope"
    if len(title) > 64:
        head = title[:64]
        if "," in head:
            head = head.rsplit(",", 1)[0]
        else:
            head = head.rsplit(" ", 1)[0]
        title = head.rstrip(",;: ") + "\u2026"
    return title[:1].upper() + title[1:]


def build_scope(project: Dict[str, Any]) -> Dict[str, Any]:
    requirements = project.get("requirements") or []
    titles = {req.get("id"): req.get("title", "") for req in requirements}
    groups: Dict[str, List[Dict[str, Any]]] = {key: [] for key in STATUS_ORDER}
    for req in requirements:
        status = str(req.get("status") or "missing")
        if status not in groups:
            status = "missing"
        effort = req.get("effort") or {}
        depends = [titles.get(dep, dep) for dep in req.get("depends_on") or []]
        groups[status].append({
            "id": req.get("id"),
            "title": req.get("title"),
            "category": req.get("category") or "Other",
            "status": status,
            "status_label": STATUS_LABEL[status],
            "why": _why(req, titles),
            "from_brief": _brief_phrase(req) if status == "confirmed" else "",
            "assumptions": [_clean(a).rstrip(" .?!") + "." for a in (req.get("assumptions") or [])
                            if _clean(a) and not _clean(a).endswith("?")],
            "acceptance": acceptance_for(req),
            "depends_on": depends,
            "effort": {"low": int(effort.get("low") or 0), "high": int(effort.get("high") or 0)},
        })
    return {
        "groups": [{"status": key, "label": STATUS_LABEL[key], "items": groups[key]} for key in STATUS_ORDER],
        "counts": {key: len(groups[key]) for key in STATUS_ORDER},
    }


def build_questions(analysis: Dict[str, Any]) -> List[Dict[str, Any]]:
    """One numbered list. The screen's questions and decisions, merged, deduped."""
    out: List[Dict[str, Any]] = []
    seen = set()
    for item in (analysis.get("questions") or []):
        question = _clean(item.get("question") or "")
        if question and _norm(question) not in seen:
            seen.add(_norm(question))
            out.append({
                "question": question,
                "requirement": item.get("requirement") or "",
                "category": item.get("category") or "",
                "kind": "scope",
            })
    for item in (analysis.get("decisions") or []):
        question = _clean(item.get("question") or "")
        if question and _norm(question) not in seen:
            seen.add(_norm(question))
            out.append({
                "question": question,
                "requirement": item.get("source_requirement") or "",
                "category": item.get("category") or "",
                "kind": "decision",
            })
    for index, item in enumerate(out, start=1):
        item["number"] = index
    return out


def build_diff(project: Dict[str, Any], baseline: Optional[List[Dict[str, Any]]] = None,
               change_text: str = "") -> Dict[str, Any]:
    """What the brief said, what we added, and what moved since the last baseline.

    Every row carries both sides of the change, so the document can show them
    side by side: `before` is what the earlier version said (the brief's own
    words, or a plain statement that the line was not there), `after` is what the
    plan says now, and `detail` is the reason. One row, two columns, no reading
    between the lines.
    """
    requirements = project.get("requirements") or []
    rows: List[Dict[str, Any]] = []

    if baseline:
        before = {_norm(item.get("title")): item for item in baseline if item.get("title")}
        after = {_norm(req.get("title")): req for req in requirements if req.get("title")}
        for key, req in after.items():
            if key not in before:
                rows.append({
                    "kind": "added",
                    "title": req.get("title"),
                    "before": "Not in the plan before this change.",
                    "after": "%s (%s)" % (req.get("title"),
                                          STATUS_LABEL.get(str(req.get("status") or "missing"), "").lower()),
                    "detail": _clean(change_text) or "Added after the last saved version.",
                })
            else:
                was = _clean(before[key].get("status") or "")
                now = _clean(req.get("status") or "")
                if was and now and was != now:
                    rows.append({
                        "kind": "changed",
                        "title": req.get("title"),
                        "before": "%s (was %s)" % (req.get("title"), STATUS_LABEL.get(was, was).lower()),
                        "after": "%s (now %s)" % (req.get("title"), STATUS_LABEL.get(now, now).lower()),
                        "detail": "Was %s, now %s." % (STATUS_LABEL.get(was, was).lower(),
                                                       STATUS_LABEL.get(now, now).lower()),
                    })
        for key, item in before.items():
            if key not in after:
                rows.append({
                    "kind": "removed",
                    "title": item.get("title"),
                    "before": "%s (%s)" % (item.get("title"),
                                          STATUS_LABEL.get(str(item.get("status") or ""), "").lower()),
                    "after": "Taken out of the plan.",
                    "detail": "No longer in the plan after the change.",
                })
        label = "the plan before the change"
    else:
        for req in requirements:
            status = str(req.get("status") or "missing")
            if status == "confirmed":
                rows.append({
                    "kind": "from_brief",
                    "title": req.get("title"),
                    "before": _brief_phrase(req) or "Named in the brief.",
                    "after": req.get("title"),
                    "detail": _brief_phrase(req) or "Named in the brief.",
                })
            elif status == "missing":
                rows.append({
                    "kind": "added",
                    "title": req.get("title"),
                    "before": "Not in the brief.",
                    "after": "%s (proposed)" % req.get("title"),
                    "detail": _clean(req.get("question") or "") or "Not in the brief. Added as a proposal.",
                })
            else:
                rows.append({
                    "kind": "changed",
                    "title": req.get("title"),
                    "before": _brief_phrase(req) or "Mentioned in the brief, detail open.",
                    "after": "%s (needs an answer)" % req.get("title"),
                    "detail": _clean(req.get("question") or "") or "Mentioned, detail open.",
                })
        label = "the brief as received"

    counts = {"from_brief": 0, "added": 0, "changed": 0, "removed": 0}
    for row in rows:
        counts[row["kind"]] = counts.get(row["kind"], 0) + 1
    return {"against": label, "rows": rows, "counts": counts}


def build(analysis: Dict[str, Any], project: Optional[Dict[str, Any]] = None,
          baseline: Optional[List[Dict[str, Any]]] = None, change_text: str = "",
          prepared_for: str = "") -> Dict[str, Any]:
    """The whole document, from an analysis the engine already produced."""
    project = project or analysis.get("project") or {}
    requirements = project.get("requirements") or []
    if not requirements:
        raise ValueError("There is nothing to export yet: analyse a brief first.")

    scope = build_scope(project)
    effort = analysis.get("effort") or {}
    metrics = analysis.get("metrics") or {}
    questions = build_questions(analysis)
    diff = build_diff(project, baseline, change_text)
    risks = [{
        "title": _clean(risk.get("title") or ""),
        "reason": _clean(risk.get("reason") or ""),
        "severity": _clean(risk.get("severity") or "medium"),
    } for risk in (analysis.get("risks") or []) if risk.get("title")]

    low = int(effort.get("low") or 0)
    high = int(effort.get("high") or 0)
    total = len(requirements)
    confirmed = scope["counts"]["confirmed"]
    open_count = total - confirmed

    document = {
        "version": 1,
        "title": _document_title(project),
        "fingerprint": _clean(analysis.get("fingerprint") or project.get("fingerprint") or ""),
        "prepared_at": time.strftime("%d %B %Y", time.gmtime()),
        "prepared_for": _clean(prepared_for, 120),
        "headline": "%d requirements, %d stated in the brief, %d to answer, %d to %d hours" % (
            total, confirmed, open_count, low, high),
        "summary": {
            "requirements": total,
            "confirmed": confirmed,
            "open": open_count,
            "effort_low": low,
            "effort_high": high,
            "dependencies": int(metrics.get("dependencies") or 0),
            "risks": len(risks),
            "questions": len(questions),
        },
        "scope": scope,
        "questions": questions,
        "risks": risks,
        "diff": diff,
        "effort_note": _clean(effort.get("note") or ""),
        "engine": _clean((analysis.get("engine") or {}).get("name") or project.get("engine") or "rules"),
    }
    document["markdown"] = to_markdown(document)
    return document


def to_markdown(doc: Dict[str, Any]) -> str:
    """The same document as text: same title block, same blocks, same order.

    Markdown has no page margins, so the structure carries the hierarchy: one
    H1 for the document, a metadata line under it, an H2 per section and an H3
    per requirement, each with its own metadata line.
    """
    lines: List[str] = []
    add = lines.append

    summary = doc.get("summary") or {}
    meta = ["Prepared %s" % (doc.get("prepared_at") or "")]
    if doc.get("prepared_for"):
        meta.append("for %s" % doc["prepared_for"])
    meta.append("Baseline %s" % (doc.get("fingerprint") or "-"))
    meta.append("%d requirements" % int(summary.get("requirements") or 0))

    add("# %s" % doc["title"])
    add("")
    add("_%s_" % "   ·   ".join(meta))
    add("")
    add(doc["headline"] + ".")
    add("")
    add("This is the scope we read from your brief. Requirements marked **In the brief** "
        "come from your own words. Anything under **Not in the brief** is a proposal: "
        "answer the question beside it and it becomes part of the plan, or strike it out.")
    add("")

    for group in doc["scope"]["groups"]:
        if not group["items"]:
            continue
        add("## %s (%d)" % (group["label"], len(group["items"])))
        add("")
        for item in group["items"]:
            effort = item["effort"]
            hours = "%d to %d h" % (effort["low"], effort["high"]) if effort["high"] else "effort not estimated"
            add("### %s" % item["title"])
            add("")
            add("_%s_" % "   ·   ".join(part for part in (
                item.get("id"), item.get("status_label"), item.get("category"), hours) if part))
            add("")
            add(item["why"])
            add("")
            if item.get("from_brief"):
                add("> %s" % item["from_brief"])
                add("")
            if item["acceptance"]:
                add("**Done when**")
                add("")
                for line in item["acceptance"]:
                    add("- %s" % line)
                add("")
            if item.get("assumptions"):
                add("Assumed: %s" % "; ".join(item["assumptions"]))
                add("")
            if item.get("depends_on"):
                add("Needs first: %s" % ", ".join(item["depends_on"]))
                add("")

    if doc["questions"]:
        add("## Questions to answer (%d)" % len(doc["questions"]))
        add("")
        for question in doc["questions"]:
            add("%d. %s" % (question["number"], question["question"]))
        add("")

    if doc["risks"]:
        add("## What can go wrong (%d)" % len(doc["risks"]))
        add("")
        for risk in doc["risks"]:
            add("- **%s** (%s): %s" % (risk["title"], risk["severity"], risk["reason"]))
        add("")

    add("## What changed, against %s" % doc["diff"]["against"])
    add("")
    counts = doc["diff"]["counts"]
    add("%d from the brief, %d added, %d changed, %d removed." % (
        counts.get("from_brief", 0), counts.get("added", 0), counts.get("changed", 0), counts.get("removed", 0)))
    add("")
    add("| The brief as received | The updated brief | Why |")
    add("| --- | --- | --- |")
    for row in doc["diff"]["rows"]:
        add("| %s | %s | %s |" % (
            str(row.get("before") or "").replace("|", "/"),
            str(row.get("after") or row.get("title") or "").replace("|", "/"),
            str(row.get("detail") or "").replace("|", "/"),
        ))
    add("")

    add("## Effort")
    add("")
    add("%d to %d engineering hours." % (doc["summary"]["effort_low"], doc["summary"]["effort_high"]))
    if doc.get("effort_note"):
        add(doc["effort_note"])
    add("")
    add("_Baseline %s · generated by BriefReady from the brief and the engine's reading of it._" % (
        doc.get("fingerprint") or "-"))
    add("")
    return "\n".join(lines).strip() + "\n"



# ---------------------------------------------------------------------------
# The client brief: the short version of the same document
# ---------------------------------------------------------------------------

# A client reads one page, maybe two. These caps are what keeps the short
# document inside that: the full document keeps every line, this one keeps the
# lines a client acts on, and says where the rest is.
SHORT_BUILD_LIMIT = 9
SHORT_QUESTION_LIMIT = 6
SHORT_RISK_LIMIT = 3
SHORT_DONE_WHEN = 118

SEVERITY_RANK = {"high": 0, "medium": 1, "low": 2}


def _one_line(text: Any, limit: int) -> str:
    """A sentence that fits one line of a short brief, cut on a word."""
    out = _clean(text)
    if len(out) <= limit:
        return out
    cut = out[:limit].rsplit(" ", 1)[0].rstrip(",;:.-")
    return cut + "\u2026"


_DONE_STOP = {"and", "or", "the", "a", "of", "for", "with", "to", "in", "on", "at", "is",
              "its", "it", "this", "that"}


def _words(text: Any) -> set:
    return {word for word in _norm(text).split() if word and word not in _DONE_STOP}


def _names_its_work(requirement: Dict[str, Any]) -> bool:
    """Does the work this requirement carries actually name it?

    A row whose work was handed to it because nothing else claimed it ("Product
    photos" taking content entry) must not promise the content-entry line: a
    client reading it would see a promise about the wrong thing. That row gets a
    sentence built from its own title instead.
    """
    title = _words(requirement.get("title"))
    items = requirement.get("work_items") or []
    if not items:
        return False
    for item in items:
        words = _words(item.get("label")) | _words(str(item.get("key") or "").replace("_", " "))
        if title & words:
            return True
    return False


def _short_done_when(requirement: Dict[str, Any], used: set) -> str:
    """One line, this requirement's own, never the same line twice on the page."""
    lines = acceptance_for(requirement)
    title_words = _words(requirement.get("title"))
    for line in lines:
        if _norm(line) not in used and (_words(line) & title_words):
            used.add(_norm(line))
            return line
    for line in lines:
        if _norm(line) not in used:
            used.add(_norm(line))
            return line
    title = _clean(requirement.get("title") or "")
    # No "Done when" prefix here: every renderer already puts one in front of
    # this line, and two of them read as a mistake.
    line = "%s is in place and the client has seen it." % (
        title[:1].lower() + title[1:] if title else "it")
    used.add(_norm(line))
    return line


def _short_rows(scope: Dict[str, Any],
                requirements: Optional[List[Dict[str, Any]]] = None) -> Tuple[List[Dict[str, Any]], str]:
    """The rows a client reads under "What we will build", and the heading.

    Settled requirements come first because they are the part the client can
    approve as it stands. A brief that settles nothing yet still gets a page:
    the proposal is what there is to answer.
    """
    settled = [item for item in scope["groups"][0]["items"]]
    by_id = {req.get("id"): req for req in (requirements or [])}
    # How many requirements share each category. A category with one requirement
    # was never split, so its work is its own and its line stands as written.
    category_counts: Dict[str, int] = {}
    for req in requirements or []:
        category = req.get("category") or "Other"
        category_counts[category] = category_counts.get(category, 0) + 1
    used: set = set()
    rows: List[Dict[str, Any]] = []
    for item in settled[:SHORT_BUILD_LIMIT]:
        req = by_id.get(item.get("id")) or item
        shared = category_counts.get(req.get("category") or "Other", 1) > 1
        if req.get("work_items") and shared and not _names_its_work(req):
            title = _clean(item.get("title") or "")
            done = "%s is in place and the client has seen it." % (
                title[:1].lower() + title[1:] if title else "it")
            used.add(_norm(done))
        else:
            done = _one_line(_short_done_when(req, used), SHORT_DONE_WHEN)
        rows.append({
            "id": item.get("id"),
            "title": item.get("title"),
            "hours": item.get("effort") or {"low": 0, "high": 0},
            "done_when": done,
            "settled": True,
        })
    if rows:
        return rows, "What we will build"

    proposed: List[Dict[str, Any]] = []
    for group in scope["groups"][1:]:
        for item in group["items"]:
            if len(proposed) >= SHORT_BUILD_LIMIT:
                break
            proposed.append({
                "id": item.get("id"),
                "title": item.get("title"),
                "hours": item.get("effort") or {"low": 0, "high": 0},
                "done_when": _one_line(item["acceptance"][0], SHORT_DONE_WHEN) if item["acceptance"] else "",
                "settled": False,
            })
    return proposed, "What we propose to build"


def build_short(analysis: Dict[str, Any], project: Optional[Dict[str, Any]] = None,
                baseline: Optional[List[Dict[str, Any]]] = None, change_text: str = "",
                prepared_for: str = "") -> Dict[str, Any]:
    """The same analysis as a page a client will actually read.

    Not a cut-down copy of the full document's text: the same facts, chosen and
    ordered for someone who will read one page and reply to it. Every line here
    comes from `build()`, so the short brief and the full one cannot disagree.
    """
    full = build(analysis, project=project, baseline=baseline, change_text=change_text,
                 prepared_for=prepared_for)
    scope = full["scope"]
    counts = scope["counts"]
    summary = full["summary"]
    rows, heading = _short_rows(scope, (project or analysis.get("project") or {}).get("requirements"))

    questions = [{
        "number": index,
        "question": _one_line(item["question"], 190),
        "requirement": item.get("requirement") or "",
    } for index, item in enumerate(full["questions"][:SHORT_QUESTION_LIMIT], start=1)]

    risks = sorted(full["risks"], key=lambda risk: SEVERITY_RANK.get(risk.get("severity"), 1))
    risks = [{
        "title": _one_line(risk["title"], 90),
        "severity": risk.get("severity") or "medium",
        "reason": _one_line(risk.get("reason") or "", 150),
    } for risk in risks[:SHORT_RISK_LIMIT]]

    low, high = summary["effort_low"], summary["effort_high"]
    total = summary["requirements"]
    settled = counts["confirmed"]

    document: Dict[str, Any] = {
        "version": 1,
        "variant": "short",
        "title": full["title"],
        "fingerprint": full["fingerprint"],
        "prepared_at": full["prepared_at"],
        "prepared_for": full["prepared_for"],
        "headline": "%d of %d requirements settled from your brief, %d need one answer, %d to %d hours." % (
            settled, total, counts["unclear"] + counts["missing"], low, high),
        "lead": "One page to read, one list to answer. Nothing here needs a call.",
        "build_label": heading,
        "build": rows,
        "build_note": "" if settled else
        "Nothing in the brief is settled yet, so these lines are our proposal: tick them or strike them out.",
        "questions": questions,
        "more_questions": max(0, len(full["questions"]) - len(questions)),
        "risks": risks,
        "effort": {"low": low, "high": high, "note": _one_line(full.get("effort_note") or "", 220)},
        "next": "Reply with the number of any question you can answer, and the plan follows your answer.",
        "summary": summary,
        "counts": counts,
        "questions_total": len(full["questions"]),
        "full_headline": full["headline"],
    }
    document["markdown"] = to_short_markdown(document)
    return document


def to_short_markdown(doc: Dict[str, Any]) -> str:
    """The short brief as text, in the same order as the page and the PDF."""
    lines: List[str] = []
    add = lines.append

    meta = ["Prepared %s" % (doc.get("prepared_at") or "")]
    if doc.get("prepared_for"):
        meta.append("for %s" % doc["prepared_for"])
    meta.append("Baseline %s" % (doc.get("fingerprint") or "-"))

    add("# %s" % doc["title"])
    add("")
    add("_%s_" % "   ·   ".join(meta))
    add("")
    add(doc["headline"])
    add("")
    add(doc["lead"])
    add("")

    if doc["build"]:
        add("## %s" % doc["build_label"])
        add("")
        for row in doc["build"]:
            hours = row["hours"]
            effort = "%d to %d h" % (hours["low"], hours["high"]) if hours.get("high") else "not estimated"
            add("- **%s** (%s)" % (row["title"], effort))
            if row.get("done_when"):
                add("  Done when %s" % row["done_when"])
        add("")
        if doc.get("build_note"):
            add(doc["build_note"])
            add("")

    if doc["questions"]:
        add("## What we need from you (%d)" % doc["questions_total"])
        add("")
        for question in doc["questions"]:
            add("%d. %s" % (question["number"], question["question"]))
        if doc["more_questions"]:
            add("")
            add("%d more questions in the full brief." % doc["more_questions"])
        add("")

    if doc["risks"]:
        add("## What can go wrong")
        add("")
        for risk in doc["risks"]:
            add("- **%s** (%s): %s" % (risk["title"], risk["severity"], risk["reason"]))
        add("")

    effort = doc["effort"]
    add("## Effort")
    add("")
    add("%d to %d engineering hours, illustrative: a range built from work items, with shared work counted once."
        % (effort["low"], effort["high"]))
    if effort.get("note"):
        add(effort["note"])
    add("")
    add(doc["next"])
    add("")
    return "\n".join(lines).strip() + "\n"
