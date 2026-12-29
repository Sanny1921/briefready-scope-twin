"""BriefReady service layer: orchestrates extraction, simulation and apply."""
from __future__ import annotations

import base64
import hashlib
import os
import re
import sys
import time
from typing import Any, Dict, List, Optional

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import advise
import altways
import briefdoc
import engine  # noqa: E402
import maintenance  # noqa: E402
import render  # noqa: E402
import personas_engine  # noqa: E402
import extract_rules  # noqa: E402
import gemini  # noqa: E402
import leash  # noqa: E402
import providers  # noqa: E402
import removal  # noqa: E402
import store  # noqa: E402
import teamplan  # noqa: E402

EXAMPLE_BRIEF = "E-commerce website with user authentication, product listings, shopping cart and checkout."
EXAMPLE_CHANGE = "Include subscription payments with recurring billing."

MAX_BRIEF_CHARS = 6000
MAX_CHANGE_CHARS = 400


def _short(text: str, limit: int = 160) -> str:
    text = " ".join(str(text).split())
    return text if len(text) <= limit else text[: limit - 1] + "\u2026"


def _engine_info(name: str, detail: str, model: Optional[str] = None, provider: Optional[str] = None) -> Dict[str, Any]:
    # Provider and model stay on the object for /api/health and the logs, but
    # never reach the interface: Sunny does not want model names shown to users.
    label = "Rule-based extraction"
    if name == "ai":
        label = "AI extraction"
    return {
        "name": name,
        "ai": name == "ai",
        "provider": provider,
        "model": model,
        "label": label,
        "detail": detail,
    }


def _extract(brief: str, allow_llm: bool = True):
    """Return (requirements, engine_info). Falls back to rules, never raises."""
    if allow_llm and providers.providers():
        started = time.time()
        try:
            result = providers.extract(brief)
            served = result["provider"]
            # Improvement 1: the confidence floor is applied per line. A line
            # the model is not sure about is not presented as the model's
            # work; it is dropped here and the deterministic pass fills the
            # scope instead, so the reader never sees a guess dressed as an
            # answer.
            kept, low = leash.split_by_floor(result["requirements"])
            if not kept:
                raise RuntimeError(
                    "every line the model returned fell below the confidence floor (%.2f)" % leash.confidence_floor()
                )
            detail = (
                "The AI read the brief and marked each requirement Confirmed, Unclear or Missing. "
                "Dependencies, effort and risk were computed by the Python engine."
            )
            if result.get("shifted"):
                detail += " The first provider in the chain was unavailable, so the next one answered."
            if low:
                detail += " %d line%s fell below the confidence floor and the rules pass answered %s instead." % (
                    len(low),
                    "" if len(low) == 1 else "s",
                    "it" if len(low) == 1 else "them",
                )
            info = _engine_info("ai", detail, result["model"], served)
            info["shifted"] = bool(result.get("shifted"))
            info["low_confidence"] = len(low)
            info["repaired"] = any(item.get("repaired") for item in kept)
            leash.record(
                "repaired" if info["repaired"] else "ok",
                provider=served,
                model=result["model"],
                latency_ms=int((time.time() - started) * 1000),
                requirements_out=len(kept),
                low_confidence=len(low),
                repaired=info["repaired"],
            )
            return kept, info
        except Exception as error:  # noqa: BLE001 - fall back, never break the demo
            leash.record("refused", latency_ms=int((time.time() - started) * 1000), detail=_short(str(error), 120))
            return extract_rules.detect_requirements(brief), _engine_info(
                "rules",
                "No AI provider could answer (%s), so the deterministic rule-based extractor was used."
                % _short(error),
            )
    detail = (
        "Rules pass: the deterministic extractor read the brief in milliseconds. Asking the AI to re-read it now."
        if allow_llm
        else "Rules pass: the deterministic extractor read the brief in milliseconds. The model pass follows."
    )
    info = _engine_info("rules", detail)
    info["fast"] = not allow_llm
    return extract_rules.detect_requirements(brief), info


def _with_gaps(requirements: List[Dict[str, Any]], brief: str) -> List[Dict[str, Any]]:
    """Add the deterministic gaps: implied essentials, then the scope baseline.

    Both are Missing by construction, so a short brief still shows the whole
    expected scope with a question on everything the brief never said.
    """
    merged = list(requirements)
    merged.extend(extract_rules.implied_gaps(merged, brief))
    merged.extend(extract_rules.scope_gaps(merged, brief))
    return merged


def _norm(text: str) -> str:
    return " ".join(str(text or "").lower().split())


def _quote_is_in_brief(evidence: str, brief_norm: str) -> bool:
    """True only when the quote really is a phrase from the brief."""
    quote = _norm(evidence)
    for prefix in ("implied by:", "evidence:", "required by:"):
        if quote.startswith(prefix):
            quote = quote[len(prefix):].strip()
    quote = quote.strip(' "\'\u201c\u201d\u2018\u2019')
    return len(quote) >= 8 and quote in brief_norm


# Words a project brief uses when it asks for something. A text with none of
# them is not a brief: it is filler, a greeting or a fragment, and a model that
# "finds" requirements in it is inventing them.
_BRIEF_WORDS = re.compile(
    r"\b(need|needs|needed|must|should|shall|want|wants|require|requires|required|"
    r"allow|allows|let|lets|add|adds|include|includes|support|supports|build|builds|"
    r"create|creates|make|makes|design|develop|provide|provides|offer|offers|enable|"
    r"page|pages|site|website|app|application|platform|portal|dashboard|form|forms|"
    r"login|signup|sign|register|account|accounts|payment|payments|pay|checkout|cart|"
    r"order|orders|booking|bookings|menu|search|filter|upload|download|notification|"
    r"notifications|email|emails|sms|integration|api|mobile|responsive|blog|gallery|"
    r"catalog|catalogue|inventory|report|reports|admin|user|users|customer|customers|"
    r"client|clients|feature|features|functionality|flow|screen|screens|section|"
    r"sections|content|seo|analytics|chat|review|reviews|profile|subscription)\b",
    re.IGNORECASE,
)


def reads_as_brief(brief: str) -> bool:
    """Does this text ask for anything at all?"""
    return bool(_BRIEF_WORDS.search(str(brief or "")))


def _ground(requirements: List[Dict[str, Any]], brief: str):
    """Never show a sentence as the client's words unless it is in the brief.

    A quote that is not in the brief is dropped, and a line that claimed to be
    in the brief on the strength of that quote is not confirmed any more. When
    nothing can be read out of the text at all, the remaining lines are marked
    as proposals, and the result says so in one plain sentence.
    """
    brief_norm = _norm(brief)
    # A text that never asks for anything cannot confirm anything, whatever a
    # model returns for it: every line it produced is a proposal.
    asks = reads_as_brief(brief)
    grounded: List[Dict[str, Any]] = []
    readable = 0
    for req in requirements:
        item = dict(req)
        evidence = str(item.get("evidence") or "").strip()
        if evidence and not _quote_is_in_brief(evidence, brief_norm):
            item["evidence"] = ""
            if str(item.get("status", "")).lower() in ("confirmed", "unclear"):
                item["status"] = "missing"
        if asks and str(item.get("status", "")).lower() in ("confirmed", "unclear"):
            readable += 1
        elif not asks and str(item.get("status", "")).lower() in ("confirmed", "unclear"):
            item["status"] = "missing"
            item["proposal"] = True
        grounded.append(item)
    if readable == 0:
        for item in grounded:
            item["proposal"] = True
    return grounded, readable, asks


def _read_flags(result: Dict[str, Any], readable: int, asks: bool = True) -> Dict[str, Any]:
    result["readable_count"] = readable
    # The plain empty read is for a text that asks for nothing at all, not for
    # a short brief whose scope came out as gaps: that one still has a scope.
    result["no_readable_requirements"] = not asks
    if not asks:
        result["read_note"] = (
            "Nothing in this text can be read as a requirement. The items below are proposals "
            "for a project of this kind: none of them is quoted from the brief, and the brief "
            "never asked for them."
        )
    return result


def _clean_brief(brief: Any) -> str:
    brief = " ".join(str(brief or "").split())
    if len(brief) < 12:
        raise ValueError("The brief is too short to analyse. Paste at least one sentence.")
    return brief[:MAX_BRIEF_CHARS]


def analyse_stage(brief: str, mode: str, requirements: Optional[List[Dict[str, Any]]] = None,
                  engine_info: Optional[Dict[str, Any]] = None) -> Dict[str, Any]:
    """One real step of the pipeline, so the UI can narrate what actually runs.

    mode="rules"  -> the deterministic extractor only
    mode="ai"     -> the provider chain only (no graph, no effort)
    mode="engine" -> dependency graph, effort, risks and questions over given requirements
    """
    brief = _clean_brief(brief)
    if mode == "rules":
        requirements, info = _extract(brief, allow_llm=False)
        requirements, readable, asks = _ground(_with_gaps(requirements, brief), brief)
        result = engine.analyse(brief, requirements, info["name"])
        result["engine"] = info
        return _read_flags(result, readable, asks)
    if mode == "ai":
        requirements, info = _extract(brief, allow_llm=True)
        requirements, readable, asks = _ground(requirements, brief)
        return {"requirements": requirements, "engine": info, "readable_count": readable,
                "no_readable_requirements": not asks}
    if mode == "engine":
        if not isinstance(requirements, list):
            raise ValueError("No requirements were supplied for the engine step.")
        # An empty list is a real answer: the text held nothing readable. The
        # engine still runs, so the result can say that plainly instead of the
        # screen failing.
        requirements = list(requirements)
        info = dict(engine_info or {})
        name = "ai" if info.get("ai") else "rules"
        info.setdefault("name", name)
        info.setdefault("ai", name == "ai")
        info.setdefault("label", "AI extraction" if name == "ai" else "Rule-based extraction")
        info.setdefault("detail", "Dependencies, effort and risk were computed by the Python engine.")
        # Deterministic safety net: essentials the brief never names are still gaps,
        # whichever extractor produced the list.
        requirements, readable, asks = _ground(_with_gaps(requirements, brief), brief)
        result = engine.analyse(brief, requirements, name)
        result["engine"] = info
        return _read_flags(result, readable, asks)
    return analyse_brief(brief)


def analyse_brief(brief: str, allow_llm: bool = True) -> Dict[str, Any]:
    brief = " ".join(str(brief or "").split())
    if len(brief) < 12:
        raise ValueError("The brief is too short to analyse. Paste at least one sentence.")
    if len(brief) > MAX_BRIEF_CHARS:
        brief = brief[:MAX_BRIEF_CHARS]

    requirements, info = _extract(brief, allow_llm=allow_llm)
    requirements, readable, asks = _ground(_with_gaps(requirements, brief), brief)
    result = engine.analyse(brief, requirements, info["name"])
    result["engine"] = info
    return _read_flags(result, readable, asks)


def simulate_change(project: Dict[str, Any], change_text: str) -> Dict[str, Any]:
    change_text = " ".join(str(change_text or "").split())
    if len(change_text) < 4:
        raise ValueError("Describe the requirement you want to add.")
    if len(change_text) > MAX_CHANGE_CHARS:
        change_text = change_text[:MAX_CHANGE_CHARS]
    if not isinstance(project, dict) or not project.get("requirements"):
        raise ValueError("Analyse a brief before simulating a change.")

    # The change is one sentence, so it is classified deterministically. The
    # LLM is used for the brief itself; downstream proposals come from the
    # deterministic proposal library.
    extracted = extract_rules.detect_change(change_text)
    if not extracted:
        raise ValueError("Describe the requirement you want to add.")
    requested = extracted[0]
    requested["source"] = "requested"
    info = _engine_info(
        project.get("engine", "rules"),
        "Change classified by the deterministic classifier; dependencies, effort and risk computed by the Python engine.",
        None,
    )
    proposals = extract_rules.propose_downstream(requested["category"])
    for proposal in proposals:
        proposal["source"] = "proposed"

    result = engine.simulate(project, change_text, [requested] + proposals, info["name"])
    result["engine"] = info
    return result


def apply_scenario(twin: Dict[str, Any]) -> Dict[str, Any]:
    if not isinstance(twin, dict) or not twin.get("requirements"):
        raise ValueError("Nothing to apply.")
    brief = engine.updated_brief(twin)
    project = {
        "title": twin.get("title", "Project"),
        "brief": twin.get("brief", ""),
        "requirements": twin["requirements"],
        "engine": twin.get("engine", "gemini"),
    }
    return {
        "project": project,
        "fingerprint": engine.project_fingerprint(project),
        "brief": brief,
    }


def example() -> Dict[str, Any]:
    return {"brief": EXAMPLE_BRIEF, "change": EXAMPLE_CHANGE}


def model_catalogue() -> Dict[str, Any]:
    """What each configured key can call, in the order the chain would use it."""
    catalogue = []
    for provider in providers.providers():
        entry = {"provider": provider["id"], "models": []}
        if provider["kind"] == "gemini":
            try:
                entry["models"] = providers.models_for(provider["key"])
            except Exception as error:  # noqa: BLE001
                entry["error"] = _short(error)
        else:
            entry["models"] = ["groq:" + m for m in providers.GROQ_MODELS]
        catalogue.append(entry)
    try:
        planned = ["%s/%s" % (step["provider"], step["model"]) for step in providers.plan()]
    except Exception as error:  # noqa: BLE001
        planned = ["plan unavailable: %s" % _short(error)]
    return {"providers": catalogue, "plan": planned}


def health() -> Dict[str, Any]:
    chain = providers.describe()
    return {
        "ok": True,
        "ai_providers": chain,
        "ai_provider_count": len(chain),
        "gemini_key_present": bool(gemini.api_key()) or any(p["provider"].startswith("gemini") for p in chain),
        "last_extraction": dict(providers.LAST),
        "extraction_audit": leash.summary(),
        "example": example(),
    }


# ---------------------------------------------------------------------------
# Improvement 2: projects and scenarios
# ---------------------------------------------------------------------------
# Thin wrappers over the store. The API layer stays a router; every rule about
# what a project or a scenario is lives here.

def _owner(body: Dict[str, Any]) -> str:
    token = str(body.get("owner_token") or "").strip()
    if len(token) < 8:
        raise ValueError("A browser token is required to save a project.")
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


def save_project(body: Dict[str, Any]) -> Dict[str, Any]:
    analysis = body.get("analysis")
    if not isinstance(analysis, dict) or not analysis.get("project"):
        raise ValueError("Nothing to save: analyse a brief first.")
    return store.backend().save_project(_owner(body), analysis)


def list_projects(body: Dict[str, Any]) -> Dict[str, Any]:
    owner = _owner(body)
    backend = store.backend()
    return {"projects": backend.list_projects(owner), "store": store.describe()}


def get_project(body: Dict[str, Any]) -> Dict[str, Any]:
    project_id = str(body.get("project_id") or "").strip()
    if not project_id:
        raise ValueError("A project id is required.")
    try:
        found = store.backend().get_project(project_id)
    except Exception:  # noqa: BLE001 - an id that is not one of ours is not a server fault
        found = None
    if not found:
        raise ValueError("No project with that id.")
    return found


def save_scenario(body: Dict[str, Any]) -> Dict[str, Any]:
    project_id = str(body.get("project_id") or "").strip()
    name = str(body.get("name") or "").strip()
    snapshot = body.get("snapshot")
    impact = body.get("impact")
    if not project_id or not name:
        raise ValueError("A scenario needs a project and a name.")
    if not isinstance(snapshot, dict) or not isinstance(impact, dict):
        raise ValueError("A scenario needs the simulated project and its impact report.")
    return store.backend().save_scenario(
        project_id, name, str(body.get("change_text") or ""), snapshot, impact,
        str(body.get("baseline_fingerprint") or ""),
    )


def list_scenarios(body: Dict[str, Any]) -> Dict[str, Any]:
    project_id = str(body.get("project_id") or "").strip()
    if not project_id:
        raise ValueError("A project id is required.")
    return {"scenarios": store.backend().list_scenarios(project_id)}


def delete_scenario(body: Dict[str, Any]) -> Dict[str, Any]:
    scenario_id = str(body.get("scenario_id") or "").strip()
    if not scenario_id:
        raise ValueError("A scenario id is required.")
    return {"deleted": store.backend().delete_scenario(scenario_id)}


def promote_scenario(body: Dict[str, Any]) -> Dict[str, Any]:
    scenario_id = str(body.get("scenario_id") or "").strip()
    if not scenario_id:
        raise ValueError("A scenario id is required.")
    # The promoted project must carry the fingerprint of what it now holds, not
    # the fingerprint it had before the change: that number is the only visible
    # proof in the header that the baseline moved.
    backend = store.backend()
    try:
        snapshot = backend.scenario_snapshot(scenario_id)
    except Exception:  # noqa: BLE001 - an id that is not one of ours reads as missing
        snapshot = None
    # Rebuild the whole analysis for the promoted project, not just a fingerprint:
    # the screen reads metrics, effort, risks and the graph straight off it, and a
    # promoted project with empty numbers would break the panels that show them.
    analysis = None
    if isinstance(snapshot, dict) and snapshot.get("requirements"):
        requirements = snapshot["requirements"]
        edges = engine.graph_edges(requirements)
        # The snapshot's own requirements are kept exactly as the scenario saved
        # them, so the promoted project's fingerprint is the one the simulation
        # reported for that change, not a number produced by rebuilding it.
        analysis = {
            "project": snapshot,
            "fingerprint": engine.project_fingerprint(snapshot),
            "graph": engine.build_graph(requirements, edges),
            "effort": engine.compute_effort(requirements),
            "metrics": {
                "total": len(requirements),
                "confirmed": sum(1 for r in requirements if r.get("status") == "confirmed"),
                "unclear": sum(1 for r in requirements if r.get("status") == "unclear"),
                "missing": sum(1 for r in requirements if r.get("status") == "missing"),
                "dependencies": len(edges),
                "blockers": engine.blockers(requirements),
                "cycles": engine.detect_cycles(requirements),
                "order": engine.topological_order(requirements),
            },
            "risks": engine.evaluate_risks(requirements),
            "decisions": engine.open_decisions(requirements),
            "questions": engine.clarification_questions(requirements),
            "suggestions": engine.change_suggestions(requirements),
            "engine": {"name": snapshot.get("engine", "rules")},
        }
    promoted = analysis["fingerprint"] if analysis else None
    result = backend.promote_scenario(scenario_id, promoted, analysis)
    if not result:
        raise ValueError("No scenario with that id.")
    return result


def save_decisions(body: Dict[str, Any]) -> Dict[str, Any]:
    project_id = str(body.get("project_id") or "").strip()
    fingerprint = str(body.get("fingerprint") or "").strip()
    decisions = body.get("decisions")
    if not project_id or not fingerprint or not isinstance(decisions, list):
        raise ValueError("A project, a fingerprint and a list of decisions are required.")
    return {"written": store.backend().save_decisions(project_id, fingerprint, decisions)}


# ---------------------------------------------------------------------------
# The requirement advisor
# ---------------------------------------------------------------------------

def advise_requirement(body: Dict[str, Any]) -> Dict[str, Any]:
    analysis = _analysis_with_project(body)
    requirement_id = _requirement_id(body)
    return advise.advise(analysis, requirement_id)


def _analysis_with_project(body: Dict[str, Any]) -> Dict[str, Any]:
    """The analysis, with the caller's newer project swapped in when it sent one.

    The screen holds the project after an applied change; the analysis it sends
    was built before it. The project the caller is looking at is the one the
    answer has to describe.
    """
    analysis = body.get("analysis")
    if not isinstance(analysis, dict) or not analysis.get("project"):
        raise ValueError("Analyse a brief before asking about a requirement.")
    project = body.get("project")
    if isinstance(project, dict) and project.get("requirements"):
        analysis = dict(analysis, project=project)
    return analysis


def _requirement_id(body: Dict[str, Any]) -> str:
    requirement_id = str(body.get("requirement_id") or "").strip()
    if not requirement_id:
        raise ValueError("A requirement id is required.")
    return requirement_id


def remove_scope_item(body: Dict[str, Any]) -> Dict[str, Any]:
    """What taking one item out would cause, what could replace it, and the scenario.

    The read half is arithmetic on the project the caller holds; the model is
    only asked what could take the item's place, and only when the caller asks
    for that half. Applying builds the project and the scenario and changes
    nothing else: the working project is the caller's to keep or drop.
    """
    analysis = _analysis_with_project(body)
    item = body.get("item")
    action = str(body.get("action") or "impact").strip().lower()
    if action in ("", "impact", "preview"):
        result = removal.impact(analysis, item, body.get("rate"), body.get("replacement"))
        # The read hands back the report, not the rebuilt project: the screen has
        # no use for a second copy of the plan and the caller may not have asked
        # to keep one.
        return {"item": result["item"], "impact": result["impact"]}
    if action in ("replace", "replacements", "suggest"):
        return removal.replacements(analysis, item, body.get("impact"))
    if action == "apply":
        return removal.apply(analysis, item, body.get("replacement"), body.get("rate"), body.get("name"))
    raise ValueError("Unknown action for removing something from the scope.")


def team_plan(body: Dict[str, Any]) -> Dict[str, Any]:
    """The team simulator: ready-made teams, one schedule, or teams compared.

    It rides on an existing function rather than adding a thirteenth, because
    the hosting plan allows twelve. `action` names the question:
    team-presets, team-plan (the default) or team-compare.
    """
    verb = str(body.get("action") or "plan").strip().lower().replace("team-", "")
    if verb in ("presets", "preset"):
        return teamplan.presets(body, engine)
    if verb in ("compare", "comparison"):
        return teamplan.compare(body, engine)
    return teamplan.plan(body, engine)


def alternative_approaches(body: Dict[str, Any]) -> Dict[str, Any]:
    """Alternative approaches for one requirement: propose, apply or undo.

    Proposing is the only call that reaches a model, and it changes nothing.
    Applying is arithmetic on the project the caller sent, and only runs when
    the caller asks for it with an action, which is the explicit press of
    "Apply this approach".
    """
    analysis = _analysis_with_project(body)
    requirement_id = _requirement_id(body)
    action = str(body.get("action") or "propose").strip().lower()
    if action in ("", "propose", "suggest"):
        return altways.analyse(analysis, requirement_id)
    if action == "apply":
        alternative = body.get("alternative")
        if not isinstance(alternative, dict):
            raise ValueError("No approach was sent to apply.")
        return altways.apply(analysis, requirement_id, alternative)
    if action == "undo":
        return altways.undo(analysis, requirement_id)
    raise ValueError("Unknown action for alternative approaches.")


# ---------------------------------------------------------------------------
# Improvement 3: the exported brief
# ---------------------------------------------------------------------------

def build_export(body: Dict[str, Any]) -> Dict[str, Any]:
    analysis = body.get("analysis")
    if not isinstance(analysis, dict) or not analysis.get("project"):
        raise ValueError("There is nothing to export yet: analyse a brief first.")
    baseline = body.get("baseline_requirements")
    # Two versions of one document: the full scope, and the short client brief a
    # client will actually read. Both come from the same analysis, so they can
    # never disagree; only the selection and the layout differ.
    variant = str(body.get("variant") or "full").strip().lower()
    if variant not in ("full", "short"):
        raise ValueError("That version of the brief is not available.")
    builder = briefdoc.build_short if variant == "short" else briefdoc.build
    document = builder(
        analysis,
        project=body.get("project") if isinstance(body.get("project"), dict) else None,
        baseline=baseline if isinstance(baseline, list) else None,
        change_text=str(body.get("change_text") or ""),
        prepared_for=str(body.get("prepared_for") or ""),
    )
    document["variant"] = variant
    # The date on the document is the reader's date, not the server's UTC one:
    # a brief prepared at 00:30 in India must not be dated yesterday.
    prepared_at = str(body.get("prepared_at") or "").strip()
    if re.match(r"^\d{1,2} [A-Z][a-z]+ \d{4}$", prepared_at):
        document["prepared_at"] = prepared_at
        document["markdown"] = (briefdoc.to_short_markdown(document) if variant == "short"
                                else briefdoc.to_markdown(document))
    # The page count the app shows next to each version is the real one, measured
    # on the same file the download produces, not a guess.
    document["pages"] = render.page_count(document)
    return {"document": document, "store": store.describe()}


def share_export(body: Dict[str, Any]) -> Dict[str, Any]:
    built = build_export(body)
    document = built["document"]
    saved = store.backend().save_export(
        str(body.get("project_id") or ""),
        str(body.get("fingerprint") or document.get("fingerprint") or ""),
        document.get("title") or "Project scope",
        document,
    )
    return {"share_id": saved["share_id"], "url_path": "/s/" + saved["share_id"],
            "created_at": saved["created_at"], "store": built["store"]}


def load_export(body: Dict[str, Any]) -> Dict[str, Any]:
    share_id = str(body.get("share_id") or "").strip()
    if not share_id:
        raise ValueError("A share id is required.")
    backend = store.backend()
    try:
        found = backend.get_export(share_id)
    except Exception:  # noqa: BLE001 - a malformed id is not a server fault
        found = None
    if not found:
        raise ValueError("That shared brief no longer exists.")
    try:
        found["responses"] = backend.list_share_responses(share_id)
    except Exception:  # noqa: BLE001
        found["responses"] = []
    return found


def respond_export(body: Dict[str, Any]) -> Dict[str, Any]:
    """The client's answer on a shared brief: approved, or what needs changing.

    This is the write half of the share link. The client needs no account: the
    share id is the only key, and the answer is stored against it so the person
    who sent the link reads it back inside the app. A correction without words
    is refused, because an empty correction is not an answer.
    """
    share_id = str(body.get("share_id") or "").strip()
    if not share_id:
        raise ValueError("A share id is required.")
    answer = str(body.get("answer") or "").strip().lower()
    if answer in ("approve", "approved", "yes"):
        answer = "approved"
    if answer in ("correct", "corrections", "request-corrections", "change"):
        answer = "corrections"
    if answer not in ("approved", "corrections"):
        raise ValueError("Say whether you approve the scope or are asking for corrections.")
    note = _short(str(body.get("note") or "").strip(), 2000)
    if answer == "corrections" and len(note) < 4:
        raise ValueError("Say what needs to change, in a sentence.")
    name = _short(str(body.get("name") or "").strip(), 120)
    backend = store.backend()
    try:
        found = backend.get_export(share_id)
    except Exception:  # noqa: BLE001
        found = None
    if not found:
        raise ValueError("That shared brief no longer exists.")
    saved = backend.save_share_response(share_id, answer, note, name)
    return {"response": saved, "responses": backend.list_share_responses(share_id)}


def usable_document(value: Any) -> bool:
    """Whether this is a document the renderer can typeset.

    Both versions are real documents, and they do not share a shape: the full
    scope carries `scope`, the short client brief carries `build` and a
    `variant` of "short". Testing for `scope` alone rejected the client brief
    and sent the download down the build-from-analysis path, which a client
    that already holds a document does not fill in.
    """
    if not isinstance(value, dict):
        return False
    if value.get("scope"):
        return True
    return value.get("variant") == "short" and isinstance(value.get("build"), list)


def render_export(body: Dict[str, Any]) -> Dict[str, Any]:
    """The same document as a typeset PDF or a real Word file.

    The client sends either a built document (the share page has one) or the
    analysis it would build one from, so both entry points produce the same
    file. Bytes travel base64-encoded inside the JSON reply.
    """
    fmt = str(body.get("format") or "pdf").lower()
    if fmt not in ("pdf", "docx"):
        raise ValueError("That format is not available for download.")
    document = body.get("document")
    if not usable_document(document):
        document = build_export(body)["document"]

    payload = render.pdf_bytes(document) if fmt == "pdf" else render.docx_bytes(document)
    stem = re.sub(r"[^a-z0-9]+", "-", str(document.get("title") or "scope-brief").lower()).strip("-") or "scope-brief"
    return {
        "filename": "%s.%s" % (stem[:60], fmt),
        "mime": "application/pdf" if fmt == "pdf" else
                "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        "base64": base64.b64encode(payload).decode("ascii"),
        "bytes": len(payload),
    }


def persona_review(body: Dict[str, Any]) -> Dict[str, Any]:
    """Four independent reviews of one analysed project, then their debate."""
    analysis = body.get("analysis")
    if not isinstance(analysis, dict) or not analysis.get("project"):
        raise ValueError("Analyse a brief before asking for the review.")
    persona = str(body.get("persona") or "").strip().lower() or None
    review = personas_engine.assess(analysis, persona)
    # What the plan costs to keep travels with the review: same reader, same plan,
    # and it needs no second endpoint.
    try:
        review["maintenance"] = maintenance.review(analysis)
    except ValueError:
        review["maintenance"] = None
    return review


def compare_scenarios(body: Dict[str, Any]) -> Dict[str, Any]:
    ids = [str(item).strip() for item in (body.get("scenario_ids") or []) if str(item).strip()]
    if not 2 <= len(ids) <= 4:
        raise ValueError("Pick two to four scenarios to compare.")
    backend = store.backend()
    rows = []
    for scenario_id in ids:
        try:
            rows.extend([row for row in backend.list_scenarios_by_id(scenario_id)])
        except Exception:  # noqa: BLE001 - an id that is not one of ours reads as missing
            continue
    if len(rows) != len(ids):
        raise ValueError("One of those scenarios no longer exists.")
    # Cost and complexity are computed here so the screen never multiplies or
    # divides at render time. Cost is the effort range at the rate the caller
    # passes (the rate control in the rail); complexity is link density: how many
    # dependency links each requirement carries, which is a measure of how
    # tangled the plan is rather than a guess at difficulty.
    try:
        rate = float(body.get("rate"))
    except (TypeError, ValueError):
        rate = None
    for row in rows:
        after = row.get("effort_after") or {}
        low = after.get("low")
        high = after.get("high")
        row["cost_after"] = None if (rate is None or low is None or high is None) else {
            "low": round(low * rate), "high": round(high * rate), "rate": rate}
        before = row.get("effort_before") or {}
        blow = before.get("low")
        bhigh = before.get("high")
        row["cost_before"] = None if (rate is None or blow is None or bhigh is None) else {
            "low": round(blow * rate), "high": round(bhigh * rate), "rate": rate}
        count = row.get("requirements") or 0
        links = row.get("dependency_count") or 0
        row["complexity"] = {"links_per_requirement": round(links / count, 2) if count else 0.0,
                             "links": links, "requirements": count}
    # One of them has to be named, so the app answers "which should we take"
    # instead of leaving five columns and no opinion. The rule is stated in the
    # response so the screen can say why.
    def rank_key(row):
        effort = row.get("effort_after") or {}
        high = effort.get("high")
        return (
            high if isinstance(high, (int, float)) else float("inf"),
            row.get("risks") or 0,
            row.get("open_decisions") or 0,
        )

    ordered = sorted(rows, key=rank_key)
    best = ordered[0] if ordered else None
    recommended = None
    if best is not None:
        effort = best.get("effort_after") or {}
        recommended = {
            "id": best.get("id"),
            "name": best.get("name"),
            "reason": "lowest high-end effort (%s-%s h), then the fewest new risks (%s) and open decisions (%s)"
                      % (effort.get("low"), effort.get("high"), best.get("risks") or 0, best.get("open_decisions") or 0),
            "basis": "judgement from the numbers shown, not a computed optimum",
        }
    return {"rows": rows, "recommended": recommended}
