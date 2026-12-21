"""AI provider chain for requirement extraction.

Order: Gemini key #1 -> Gemini key #2 -> Groq. Providers are read from the
environment so no key ever lives in the repo or the client bundle:

    GEMINI_API_KEY_1   (falls back to GEMINI_API_KEY for the first key)
    GEMINI_API_KEY_2
    GROQ_API_KEY

A provider that answers with a quota/limit error, a 5xx, or a timeout is put
on a five minute cooldown and the next provider serves the request. The
cooldown is what makes "retry the primary after ~5 minutes" automatic: the
chain is re-read on every call, so the primary comes back once its cooldown
expires.

Every request logs which provider served it, so shifts are visible in the
function logs and on /api/health.
"""
from __future__ import annotations

import json
import os
import sys
import time
import urllib.error
import urllib.request
from typing import Any, Dict, List, Optional, Tuple

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import gemini  # noqa: E402

COOLDOWN_SECONDS = int(os.environ.get("PROVIDER_COOLDOWN_SECONDS", "300") or 300)
GROQ_URL = "https://api.groq.com/openai/v1/chat/completions"
GROQ_MODELS = ["llama-3.3-70b-versatile", "llama-3.1-8b-instant"]

# provider_id -> epoch seconds until which it should be skipped
_COOLDOWN: Dict[str, float] = {}
# last request outcome, surfaced by /api/health
LAST: Dict[str, Any] = {}


def providers() -> List[Dict[str, str]]:
    """The chain, in order, skipping anything not configured."""
    chain: List[Dict[str, str]] = []
    primary = (os.environ.get("GEMINI_API_KEY_1") or os.environ.get("GEMINI_API_KEY") or "").strip()
    secondary = (os.environ.get("GEMINI_API_KEY_2") or "").strip()
    groq = (os.environ.get("GROQ_API_KEY") or "").strip()

    if primary:
        chain.append({"id": "gemini#1", "kind": "gemini", "key": primary})
    if secondary:
        chain.append({"id": "gemini#2", "kind": "gemini", "key": secondary})
    if groq:
        chain.append({"id": "groq", "kind": "groq", "key": groq})
    return chain


def failover_test_enabled() -> bool:
    return os.environ.get("FORCE_PRIMARY_FAILURE") == "1"


def describe() -> List[Dict[str, Any]]:
    """What the chain looks like right now, without any key material."""
    now = time.time()
    out: List[Dict[str, Any]] = []
    for provider in providers():
        remaining = int(max(0, _COOLDOWN.get(provider["id"], 0) - now))
        out.append({"provider": provider["id"], "cooling_down_seconds": remaining})
    return out


def _cool(provider_id: str, seconds: int = COOLDOWN_SECONDS) -> None:
    _COOLDOWN[provider_id] = time.time() + seconds


def _is_cooling(provider_id: str) -> bool:
    return _COOLDOWN.get(provider_id, 0) > time.time()


def _log(message: str) -> None:
    print("[extraction] " + message, flush=True)


# ---------------------------------------------------------------------------
# Provider calls
# ---------------------------------------------------------------------------

def _call_gemini(brief: str, key: str, timeout: float) -> Tuple[List[Dict[str, Any]], str]:
    models = gemini.discover_models(key) or list(gemini.MODEL_CANDIDATES)
    models = models[:2] + [m for m in gemini.MODEL_CANDIDATES if m not in models[:2]]
    models = models[:3]

    prompt = gemini.SYSTEM_PROMPT.format(categories=", ".join(gemini.engine.CATEGORIES)) + "\n\nBRIEF:\n" + brief.strip()
    payload = {
        "contents": [{"role": "user", "parts": [{"text": prompt}]}],
        "generationConfig": {
            "temperature": 0.15,
            "responseMimeType": "application/json",
            "responseSchema": gemini.RESPONSE_SCHEMA,
            "maxOutputTokens": 4096,
        },
    }

    errors: List[str] = []
    for model in models:
        url = "%s/%s:generateContent?key=%s" % (gemini.API_ROOT, model, key)
        try:
            body = gemini._post(url, payload, timeout)
            text = gemini._extract_text(body)
            parsed = gemini._parse_json(text)
            return gemini._validate(parsed, brief), model
        except urllib.error.HTTPError as error:
            detail = ""
            try:
                detail = error.read().decode("utf-8")[:160]
            except Exception:  # pragma: no cover - defensive
                pass
            errors.append("%s HTTP %s %s" % (model, error.code, detail))
            if error.code in (429, 500, 502, 503, 504):
                raise RuntimeError("rate limited or unavailable: %s" % errors[-1])
        except Exception as error:  # noqa: BLE001
            errors.append("%s %s" % (model, error))
    raise RuntimeError("; ".join(errors)[:300])


def _call_groq(brief: str, key: str, timeout: float) -> Tuple[List[Dict[str, Any]], str]:
    system = gemini.SYSTEM_PROMPT.format(categories=", ".join(gemini.engine.CATEGORIES))
    errors: List[str] = []
    for model in GROQ_MODELS:
        payload = {
            "model": model,
            "messages": [
                {"role": "system", "content": system},
                {"role": "user", "content": "BRIEF:\n" + brief.strip()},
            ],
            "temperature": 0.15,
            "max_tokens": 2000,
            "response_format": {"type": "json_object"},
        }
        request = urllib.request.Request(
            GROQ_URL,
            data=json.dumps(payload).encode("utf-8"),
            headers={"Content-Type": "application/json", "Authorization": "Bearer " + key},
            method="POST",
        )
        try:
            with urllib.request.urlopen(request, timeout=timeout) as response:
                body = json.loads(response.read().decode("utf-8"))
            content = body["choices"][0]["message"]["content"]
            return gemini._validate(gemini._parse_json(content), brief), model
        except urllib.error.HTTPError as error:
            detail = ""
            try:
                detail = error.read().decode("utf-8")[:160]
            except Exception:  # pragma: no cover - defensive
                pass
            errors.append("%s HTTP %s %s" % (model, error.code, detail))
            if error.code in (401, 403, 429, 500, 502, 503, 504):
                raise RuntimeError("unavailable: %s" % errors[-1])
        except Exception as error:  # noqa: BLE001
            errors.append("%s %s" % (model, error))
    raise RuntimeError("; ".join(errors)[:300])


# ---------------------------------------------------------------------------
# Public entry point
# ---------------------------------------------------------------------------

def extract(brief: str, timeout: float = 9.0, deadline_seconds: float = 11.0) -> Dict[str, Any]:
    """Try each provider in order. Raises only when every provider failed.

    Returns {"requirements": [...], "provider": "gemini#1", "model": "...",
             "attempts": ["gemini#1:ok", ...], "shifted": bool}
    """
    chain = providers()
    if not chain:
        raise RuntimeError("no AI provider is configured")

    started = time.time()
    attempts: List[str] = []
    served: Optional[Tuple[str, str, List[Dict[str, Any]]]] = None

    for index, provider in enumerate(chain):
        if time.time() - started > deadline_seconds:
            attempts.append("%s:skipped_deadline" % provider["id"])
            break
        if _is_cooling(provider["id"]) and not failover_test_enabled():
            attempts.append("%s:cooling_down" % provider["id"])
            continue

        # Dev-only failover test. Set FORCE_PRIMARY_FAILURE=1 to make the first
        # provider behave like a 429 without calling it. Production must never
        # set this variable; /api/health reports when it is on.
        if index == 0 and os.environ.get("FORCE_PRIMARY_FAILURE") == "1":
            attempts.append("%s:failed(simulated 429, failover test)" % provider["id"])
            _cool(provider["id"])
            continue

        remaining = max(3.0, deadline_seconds - (time.time() - started))
        try:
            if provider["kind"] == "gemini":
                requirements, model = _call_gemini(brief, provider["key"], min(timeout, remaining))
            else:
                requirements, model = _call_groq(brief, provider["key"], min(timeout, remaining))
            attempts.append("%s:ok" % provider["id"])
            served = (provider["id"], model, requirements)
            _COOLDOWN.pop(provider["id"], None)
            break
        except Exception as error:  # noqa: BLE001
            message = str(error)[:200]
            attempts.append("%s:failed(%s)" % (provider["id"], message))
            _cool(provider["id"])
            continue

    result: Dict[str, Any] = {
        "provider": served[0] if served else None,
        "model": served[1] if served else None,
        "attempts": attempts,
        "shifted": bool(served and served[0] != chain[0]["id"]),
        "chain": [p["id"] for p in chain],
    }
    _log(
        "served_by=%s model=%s shifted=%s attempts=%s"
        % (result["provider"] or "none", result["model"] or "-", result["shifted"], " | ".join(attempts))
    )
    LAST.clear()
    LAST.update(result)

    if not served:
        raise RuntimeError("; ".join(attempts)[:300])

    result["requirements"] = served[2]
    return result
