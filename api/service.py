"""BriefReady service layer: orchestrates extraction, simulation and apply."""
from __future__ import annotations

import os
import sys
from typing import Any, Dict, List, Optional

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import engine  # noqa: E402
import extract_rules  # noqa: E402
import gemini  # noqa: E402

EXAMPLE_BRIEF = "E-commerce website with user authentication, product listings, shopping cart and checkout."
EXAMPLE_CHANGE = "Include subscription payments with recurring billing."

MAX_BRIEF_CHARS = 6000
MAX_CHANGE_CHARS = 400


def _short(text: str, limit: int = 160) -> str:
    text = " ".join(str(text).split())
    return text if len(text) <= limit else text[: limit - 1] + "\u2026"


def _engine_info(name: str, detail: str, model: Optional[str] = None) -> Dict[str, Any]:
    return {
        "name": name,
        "model": model,
        "label": "Gemini extraction" if name == "gemini" else "Rule-based extraction",
        "detail": detail,
    }


def _extract(brief: str, allow_llm: bool = True):
    """Return (requirements, engine_info). Falls back to rules, never raises."""
    if allow_llm and gemini.api_key():
        try:
            requirements = gemini.extract_requirements(brief)
            return requirements, _engine_info(
                "gemini",
                "Requirements and ambiguity were extracted by Gemini. Dependencies, effort and risk were computed by the Python engine.",
                gemini.current_model(),
            )
        except Exception as error:  # noqa: BLE001 - fall back, never break the demo
            return extract_rules.detect_requirements(brief), _engine_info(
                "rules",
                "Gemini extraction was unavailable (%s), so the deterministic rule-based extractor was used."
                % _short(error),
            )
    return extract_rules.detect_requirements(brief), _engine_info(
        "rules",
        "No Gemini key is configured, so the deterministic rule-based extractor was used."
        if not gemini.api_key()
        else "Rule-based extraction used.",
    )


def analyse_brief(brief: str, allow_llm: bool = True) -> Dict[str, Any]:
    brief = " ".join(str(brief or "").split())
    if len(brief) < 12:
        raise ValueError("The brief is too short to analyse. Paste at least one sentence.")
    if len(brief) > MAX_BRIEF_CHARS:
        brief = brief[:MAX_BRIEF_CHARS]

    requirements, info = _extract(brief, allow_llm=allow_llm)
    result = engine.analyse(brief, requirements, info["name"])
    result["engine"] = info
    return result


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


def health() -> Dict[str, Any]:
    return {
        "ok": True,
        "gemini_key_present": bool(gemini.api_key()),
        "gemini_model": gemini.current_model(),
        "gemini_last_error": gemini.last_error(),
        "example": example(),
    }
