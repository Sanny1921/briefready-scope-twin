"""Gemini extraction client.

Gemini does exactly one job here: turn prose into structured requirements and
classify how ambiguous each one is. Dependency resolution, graph traversal,
effort and risk stay in deterministic Python (engine.py).
"""
from __future__ import annotations

import json
import os
import re
import sys
import urllib.error
import urllib.request
from typing import Any, Dict, List, Optional

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import engine  # noqa: E402

API_ROOT = "https://generativelanguage.googleapis.com/v1beta/models"
MODEL_CANDIDATES = [
    "gemini-3-flash-preview",
    "gemini-flash-latest",
    "gemini-2.5-flash-lite",
    "gemini-2.0-flash",
    "gemini-2.5-flash",
]
_PREFERRED = ("flash-lite", "lite", "flash-latest", "2.5-flash", "2.0-flash", "flash")
_SKIP = ("image", "tts", "audio", "embedding", "veo", "imagen", "thinking", "live")
_working_model: Optional[str] = None
_last_error: Optional[str] = None

RESPONSE_SCHEMA: Dict[str, Any] = {
    "type": "object",
    "properties": {
        "requirements": {
            "type": "array",
            "items": {
                "type": "object",
                "properties": {
                    "title": {"type": "string"},
                    "category": {"type": "string", "enum": engine.CATEGORIES},
                    "status": {"type": "string", "enum": ["confirmed", "unclear", "missing"]},
                    "confidence": {"type": "number"},
                    "evidence": {"type": "string"},
                    "assumptions": {"type": "array", "items": {"type": "string"}},
                },
                "required": ["title", "category", "status", "confidence", "evidence", "assumptions"],
            },
        }
    },
    "required": ["requirements"],
}

SYSTEM_PROMPT = """You are a requirements analyst. You read a raw client project brief and return the requirements it contains.

Rules:
1. Extract only requirements the brief supports. Never invent features the brief does not imply.
2. Every requirement gets exactly one category from this list: {categories}.
3. Status:
   - "confirmed": the brief states it clearly.
   - "unclear": the brief mentions it but not specifically enough to build (vague words, missing detail).
   - "missing": the brief never states it, but the stated features cannot work without it.
4. "evidence" is an exact phrase or sentence copied from the brief, character for character, that supports the requirement. Never paraphrase it, never join two parts of the brief, never write a sentence of your own. For a requirement the brief does not state, set "evidence" to the single word "not stated" - do not invent a sentence to fill it, and never put words in the client's mouth.
5. "assumptions" lists what you had to assume, as short plain sentences. Use [] when there is nothing to assume.
6. "confidence" is 0-1: how sure you are that this requirement belongs in scope.
7. Keep titles short and concrete (3-6 words), no numbering.
8. Return 3 to 12 requirements. If the text contains no requirement at all (filler text, a greeting, a fragment), return an empty list with an empty requirements array - do not manufacture a scope for it.
9. A one-line brief is normal, and it is the case this tool exists for. For a short brief, return the full scope a project of that kind needs, not only the words it happens to contain: the pages, the flow and the basics a client of that kind always needs (for an agency site that means home, services, work, about, contact, an enquiry form, mobile and search basics). Mark each of those "missing" with "not stated" evidence unless the brief actually says it, in which case quote the brief exactly. Never mark something "confirmed" that the brief does not say.
10. "assumptions" for a "missing" or "unclear" requirement is the one question that would settle it, phrased as a question the client can answer.
Return JSON only."""


def api_key() -> Optional[str]:
    key = (os.environ.get("GEMINI_API_KEY") or os.environ.get("GOOGLE_API_KEY") or "").strip()
    return key or None


def last_error() -> Optional[str]:
    return _last_error


def current_model() -> Optional[str]:
    return _working_model


def _get(url: str, timeout: float) -> Dict[str, Any]:
    request = urllib.request.Request(url, headers={"Accept": "application/json"})
    with urllib.request.urlopen(request, timeout=timeout) as response:
        return json.loads(response.read().decode("utf-8"))


def discover_models(key: str, timeout: float = 8.0) -> List[str]:
    """Ask the API which models this key can actually use, newest flash first.

    Google retires model names for new users, so a hardcoded list rots. This
    keeps the app working with whatever the key is entitled to.
    """
    try:
        body = _get("%s?key=%s&pageSize=100" % (API_ROOT, key), timeout)
    except Exception:  # noqa: BLE001 - fall back to the static list
        return []

    names: List[str] = []
    for model in body.get("models", []):
        methods = model.get("supportedGenerationMethods") or []
        if "generateContent" not in methods:
            continue
        name = str(model.get("name", "")).split("/")[-1]
        lowered = name.lower()
        if not lowered.startswith("gemini") or any(word in lowered for word in _SKIP):
            continue
        names.append(name)

    def rank(name: str) -> int:
        lowered = name.lower()
        for index, token in enumerate(_PREFERRED):
            if token in lowered:
                return index
        return len(_PREFERRED)

    return sorted(names, key=rank)


def _post(url: str, payload: Dict[str, Any], timeout: float) -> Dict[str, Any]:
    data = json.dumps(payload).encode("utf-8")
    request = urllib.request.Request(
        url,
        data=data,
        headers={"Content-Type": "application/json"},
        method="POST",
    )
    with urllib.request.urlopen(request, timeout=timeout) as response:
        return json.loads(response.read().decode("utf-8"))


def _extract_text(body: Dict[str, Any]) -> str:
    candidates = body.get("candidates") or []
    if not candidates:
        raise ValueError("Gemini returned no candidates")
    candidate = candidates[0]
    parts = candidate.get("content", {}).get("parts", [])
    text = "".join(part.get("text", "") for part in parts).strip()
    if not text:
        raise ValueError("Gemini returned an empty response")
    if candidate.get("finishReason") == "MAX_TOKENS" and not text.rstrip().endswith("}"):
        raise ValueError("Gemini response was cut off by the output limit")
    return text


def _parse_json(text: str) -> Dict[str, Any]:
    cleaned = text.strip()
    if cleaned.startswith("```"):
        cleaned = re.sub(r"^```[a-zA-Z]*\s*", "", cleaned)
        cleaned = re.sub(r"```$", "", cleaned).strip()
    try:
        return json.loads(cleaned)
    except json.JSONDecodeError:
        match = re.search(r"\{.*\}", cleaned, re.DOTALL)
        if not match:
            raise ValueError("Gemini response was not JSON")
        return json.loads(match.group(0))


def _normalise_category(value: Any) -> str:
    text = str(value or "").strip()
    for category in engine.CATEGORIES:
        if text.lower() == category.lower():
            return category
    aliases = {
        "auth": "Authentication",
        "payments": "Payments",
        "payment": "Payments",
        "billing": "Subscriptions & Billing",
        "subscription": "Subscriptions & Billing",
        "catalog": "Product Catalog",
        "cart": "Shopping Cart",
        "admin": "Admin & Back Office",
        "notification": "Notifications",
        "email": "Notifications",
        "search": "Search",
        "reviews": "Reviews",
        "reporting": "Reporting & Analytics",
        "analytics": "Reporting & Analytics",
        "integration": "Data & Integration",
        "infrastructure": "Infrastructure",
        "devops": "Infrastructure",
    }
    lowered = text.lower()
    for key, category in aliases.items():
        if key in lowered:
            return category
    return "Other"


def _normalise_status(value: Any) -> str:
    text = str(value or "").strip().lower()
    if text in ("confirmed", "clear", "stated"):
        return "confirmed"
    if text in ("missing", "absent", "not stated", "implied"):
        return "missing"
    if text in ("unclear", "ambiguous", "vague"):
        return "unclear"
    return "unclear"


def _validate(payload: Dict[str, Any], brief: str) -> List[Dict[str, Any]]:
    items = payload.get("requirements")
    if not isinstance(items, list) or not items:
        raise ValueError("Gemini response had no requirements array")

    normalised_brief = " ".join(brief.lower().split())
    results: List[Dict[str, Any]] = []
    for item in items[:20]:
        if not isinstance(item, dict):
            continue
        title = str(item.get("title") or "").strip()
        if not title:
            continue
        evidence = " ".join(str(item.get("evidence") or "").split())
        confidence = item.get("confidence")
        try:
            confidence = float(confidence)
        except (TypeError, ValueError):
            confidence = 0.6
        assumptions = item.get("assumptions")
        if not isinstance(assumptions, list):
            assumptions = []
        assumptions = [str(a).strip() for a in assumptions if str(a).strip()]

        status = _normalise_status(item.get("status"))
        if evidence and not evidence.lower().startswith("implied by"):
            if " ".join(evidence.lower().split()) not in normalised_brief:
                confidence = min(confidence, 0.5)
                assumptions.append("Evidence was paraphrased rather than quoted from the brief")
                # Confirmed is only for what the brief actually says. If the
                # quote is not in the brief, the item cannot be confirmed.
                if status == "confirmed":
                    status = "unclear"

        results.append(
            {
                "title": title,
                "category": _normalise_category(item.get("category")),
                "status": status,
                "confidence": max(0.05, min(0.99, confidence)),
                "evidence": evidence,
                "assumptions": assumptions,
                "source": "brief",
            }
        )

    if not results:
        raise ValueError("Gemini returned no usable requirements")
    return results


def extract_requirements(brief: str, timeout: float = 9.0) -> List[Dict[str, Any]]:
    """Extract requirements with Gemini. Raises on any failure."""
    global _working_model, _last_error
    key = api_key()
    if not key:
        raise RuntimeError("No Gemini API key configured")

    prompt = (
        SYSTEM_PROMPT.format(categories=", ".join(engine.CATEGORIES))
        + "\n\nBRIEF:\n"
        + brief.strip()
    )
    payload = {
        "contents": [{"role": "user", "parts": [{"text": prompt}]}],
        "generationConfig": {
            "temperature": 0.15,
            "responseMimeType": "application/json",
            "responseSchema": RESPONSE_SCHEMA,
            "maxOutputTokens": 4096,
        },
    }

    import time

    deadline = time.time() + 11.0
    models: List[str] = []
    if _working_model:
        models = [_working_model]
    else:
        discovered = discover_models(key) or list(MODEL_CANDIDATES)
        models = discovered[:2]
        for fallback in MODEL_CANDIDATES:
            if fallback not in models:
                models.append(fallback)
        models = models[:3]
    errors: List[str] = []
    for model in models:
        if time.time() > deadline:
            errors.append("stopped after %.1fs to keep the page fast" % 11.0)
            break
        url = "%s/%s:generateContent?key=%s" % (API_ROOT, model, key)
        try:
            body = _post(url, payload, timeout)
            text = _extract_text(body)
            parsed = _parse_json(text)
            requirements = _validate(parsed, brief)
            _working_model = model
            _last_error = None
            return requirements
        except urllib.error.HTTPError as error:
            detail = ""
            try:
                detail = error.read().decode("utf-8")[:200]
            except Exception:  # pragma: no cover - defensive
                pass
            errors.append("%s HTTP %s %s" % (model, error.code, detail))
        except Exception as error:  # noqa: BLE001 - any failure falls back to rules
            errors.append("%s %s" % (model, error))

    _last_error = "; ".join(errors)[:400]
    raise RuntimeError(_last_error)
