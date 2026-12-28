"""AI provider chain for requirement extraction.

Two Gemini keys, then Groq, then the deterministic engine. Keys are read from
the environment so no key ever lives in the repo or the client bundle:

    GEMINI_API_KEY_1   (falls back to GEMINI_API_KEY for the first key)
    GEMINI_API_KEY_2
    GROQ_API_KEY

Google's free tier meters each model separately, and the light models get a far
bigger daily allowance than the big flash models. So the chain walks tiers
first, keys second: every light model on key #1, then every light model on key
#2, then the big flash models, then Gemma, then Groq. One exhausted model costs
the next model in that order, not the whole key.

A model that answers with a quota error, a 5xx, or a timeout is put on a short
cooldown and the next step in the chain serves the request. The chain is
rebuilt on every call, so a model comes back once its cooldown expires.

Every request logs which provider and model served it, plus Google's own quota
figure when a 429 carried one, so the wall we hit is visible instead of guessed.
"""
from __future__ import annotations

import json
import os
import re
import sys
import time
import urllib.error
import urllib.request
from typing import Any, Dict, List, Optional, Tuple

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import gemini  # noqa: E402
import leash  # noqa: E402

# A dead or unentitled model is parked for five minutes. A quota blip is parked
# briefly, so one rate-limited request does not cost the demo its AI step.
COOLDOWN_SECONDS = int(os.environ.get("PROVIDER_COOLDOWN_SECONDS", "300") or 300)
COOLDOWN_QUOTA_SECONDS = 45
GROQ_URL = "https://api.groq.com/openai/v1/chat/completions"
GROQ_MODELS = ["llama-3.3-70b-versatile", "llama-3.1-8b-instant"]

# One model attempt may take this long; the whole chain is bounded so the page
# still answers when every provider is unhealthy.
ATTEMPT_TIMEOUT = float(os.environ.get("PROVIDER_ATTEMPT_TIMEOUT_SECONDS", "13") or 13)
REQUEST_DEADLINE = float(os.environ.get("PROVIDER_DEADLINE_SECONDS", "30") or 30)

# Which models a key can call changes rarely; cache the discovery call so the
# chain does not spend two round trips per request working it out again.
MODEL_CACHE_SECONDS = 1800

# step id ("gemini#1:gemini-3.5-flash-lite") -> epoch seconds until cooldown end
_COOLDOWN: Dict[str, float] = {}
_MODEL_CACHE: Dict[int, Tuple[float, List[str]]] = {}
# last request outcome, surfaced by /api/health
LAST: Dict[str, Any] = {}

LITE_MODELS = [
    "gemini-3.5-flash-lite",
    "gemini-3.1-flash-lite",
    "gemini-2.5-flash-lite",
    "gemini-flash-lite-latest",
]
BIG_MODELS = [
    "gemini-3-flash-preview",
    "gemini-flash-latest",
    "gemini-2.5-flash",
    "gemini-2.0-flash",
]
# Tiers in the order the chain walks them.
TIER_ORDER = ("lite", "flash", "gemma")


def providers() -> List[Dict[str, str]]:
    """The keys, in order, skipping anything not configured."""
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


def describe() -> List[Dict[str, Any]]:
    """What the chain looks like right now, without any key material."""
    now = time.time()
    out: List[Dict[str, Any]] = []
    for provider in providers():
        prefix = provider["id"] + ":"
        remaining = 0
        for step_id, until in _COOLDOWN.items():
            if step_id == provider["id"] or step_id.startswith(prefix):
                remaining = max(remaining, int(max(0, until - now)))
        out.append({"provider": provider["id"], "cooling_down_seconds": remaining})
    return out


def _cool(step_id: str, seconds: int = COOLDOWN_SECONDS) -> None:
    _COOLDOWN[step_id] = time.time() + seconds


def _log(message: str) -> None:
    print("[extraction] " + message, flush=True)


# ---------------------------------------------------------------------------
# Model lists
# ---------------------------------------------------------------------------

def _version_key(name: str):
    match = re.search(r"gemini-(\d+)(?:\.(\d+))?", name)
    if not match:
        return (0, 0)
    return (int(match.group(1)), int(match.group(2) or 0))


def tier_of(name: str) -> str:
    lowered = name.lower()
    if "gemma" in lowered:
        return "gemma"
    if "lite" in lowered:
        return "lite"
    return "flash"


def order_models(names: List[str]) -> List[str]:
    """Lightest tier first, newest version first inside a tier.

    Each model has its own free allowance, so the chain spends the cheap
    buckets (the lite models) before touching the big flash models, which are
    the ones with the small daily cap.
    """
    buckets: Dict[str, List[str]] = {tier: [] for tier in TIER_ORDER}
    for name in names:
        buckets[tier_of(name)].append(name)
    ordered: List[str] = []
    for tier in TIER_ORDER:
        ordered.extend(sorted(buckets[tier], key=_version_key, reverse=True))
    return ordered


def models_for(key: str) -> List[str]:
    """The models this key may call, in the order the chain would use.

    Improvement 1: this list is fixed at build time - the pinned model first,
    then known-supported fallbacks - instead of asking Google what exists and
    improvising from the answer. The same brief therefore meets the same model
    on every run, which is what makes the extraction comparable with itself.
    """
    return leash.model_order()


def plan(chain: Optional[List[Dict[str, str]]] = None) -> List[Dict[str, Any]]:
    """Every step the chain would try, in order: tier first, then key."""
    chain = providers() if chain is None else chain
    gemini_slots = [p for p in chain if p["kind"] == "gemini"]
    by_key: Dict[str, List[str]] = {p["id"]: order_models(models_for(p["key"])) for p in gemini_slots}

    steps: List[Dict[str, Any]] = []
    for tier in TIER_ORDER:
        for slot in gemini_slots:
            for model in [m for m in by_key[slot["id"]] if tier_of(m) == tier]:
                steps.append({"provider": slot["id"], "kind": "gemini", "key": slot["key"], "model": model, "tier": tier})
    for slot in chain:
        if slot["kind"] == "groq":
            for model in GROQ_MODELS:
                steps.append({"provider": slot["id"], "kind": "groq", "key": slot["key"], "model": model, "tier": "groq"})
    return steps


# ---------------------------------------------------------------------------
# Provider calls
# ---------------------------------------------------------------------------

def _quota_note(body: str) -> str:
    """Google's own limit out of a 429 body: quotaId=quotaValue."""
    try:
        parsed = json.loads(body)
    except Exception:  # noqa: BLE001 - a non-JSON error body is not fatal
        return ""
    notes: List[str] = []
    for item in ((parsed.get("error") or {}).get("details") or []):
        if "QuotaFailure" not in str(item.get("@type", "")):
            continue
        for violation in item.get("violations") or []:
            quota_id = violation.get("quotaId") or ""
            if quota_id:
                notes.append("%s=%s" % (quota_id, violation.get("quotaValue")))
    return ",".join(notes[:2])


def _gemini_payload(prompt: str, schema: Optional[Dict[str, Any]] = None,
                    temperature: float = 0.15, max_output_tokens: int = 4096) -> Dict[str, Any]:
    return {
        "contents": [{"role": "user", "parts": [{"text": prompt}]}],
        "generationConfig": {
            "temperature": temperature,
            "responseMimeType": "application/json",
            "responseSchema": schema or gemini.RESPONSE_SCHEMA,
            "maxOutputTokens": max_output_tokens,
        },
    }


def _gemini_once(prompt: str, key: str, model: str, timeout: float,
                 schema: Optional[Dict[str, Any]] = None, temperature: float = 0.15,
                 max_output_tokens: int = 4096) -> str:
    """One call, returning the raw text. HTTP failures raise with Google's reason."""
    url = "%s/%s:generateContent?key=%s" % (gemini.API_ROOT, model, key)
    try:
        body = gemini._post(url, _gemini_payload(prompt, schema, temperature, max_output_tokens), timeout)
    except urllib.error.HTTPError as error:
        detail = ""
        try:
            detail = error.read().decode("utf-8", "replace")[:2000]
        except Exception:  # pragma: no cover - defensive
            pass
        note = _quota_note(detail)
        raise RuntimeError(
            "HTTP %s %s%s" % (error.code, detail[:120].replace("\n", " "), (" quota=" + note) if note else "")
        )
    return gemini._extract_text(body)


def _call_gemini_model(brief: str, key: str, model: str, timeout: float) -> List[Dict[str, Any]]:
    """Read the brief, then hold the answer to the contract.

    A response that breaks the schema is sent back to the same model exactly
    once, with the problems listed. A second failure is a failure: the chain
    moves on, and eventually the rule path answers. Nothing half-valid is ever
    returned as if the model had produced it.
    """
    categories = list(gemini.engine.CATEGORIES)
    prompt = gemini.SYSTEM_PROMPT.format(categories=", ".join(categories)) + "\n\nBRIEF:\n" + brief.strip()
    text = _gemini_once(prompt, key, model, timeout)
    parsed = gemini._parse_json(text)
    problems = leash.structure_problems(parsed, categories)

    repaired = False
    if problems:
        repair = prompt + "\n\n" + leash.repair_prompt(problems)
        text = _gemini_once(repair, key, model, timeout)
        parsed = gemini._parse_json(text)
        problems = leash.structure_problems(parsed, categories)
        repaired = True
        if problems:
            raise RuntimeError("schema: " + "; ".join(problems[:4]))

    requirements = gemini._validate(parsed, brief)
    if repaired:
        for item in requirements:
            item["repaired"] = True
    return requirements


def _call_groq_model(brief: str, key: str, model: str, timeout: float) -> List[Dict[str, Any]]:
    system = gemini.SYSTEM_PROMPT.format(categories=", ".join(gemini.engine.CATEGORIES))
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
    except urllib.error.HTTPError as error:
        detail = ""
        try:
            detail = error.read().decode("utf-8", "replace")[:200]
        except Exception:  # pragma: no cover - defensive
            pass
        raise RuntimeError("HTTP %s %s" % (error.code, detail[:120].replace("\n", " ")))
    content = body["choices"][0]["message"]["content"]
    return gemini._validate(gemini._parse_json(content), brief)


# ---------------------------------------------------------------------------
# A general ask: any prompt, any JSON schema, the same chain
# ---------------------------------------------------------------------------

def _groq_once(prompt: str, key: str, model: str, timeout: float, max_tokens: int = 2000) -> str:
    """One Groq call, returning the raw content string."""
    payload = {
        "model": model,
        "messages": [
            {"role": "system", "content": "You answer with a single JSON object and nothing else."},
            {"role": "user", "content": prompt},
        ],
        "temperature": 0.3,
        "max_tokens": max_tokens,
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
    except urllib.error.HTTPError as error:
        detail = ""
        try:
            detail = error.read().decode("utf-8", "replace")[:200]
        except Exception:  # pragma: no cover - defensive
            pass
        raise RuntimeError("HTTP %s %s" % (error.code, detail[:120].replace("\n", " ")))
    return str(((body.get("choices") or [{}])[0].get("message") or {}).get("content") or "")


def ask(prompt: str, schema: Dict[str, Any], *, temperature: float = 0.3,
        max_output_tokens: int = 2048, timeout: Optional[float] = None,
        deadline_seconds: Optional[float] = None) -> Dict[str, Any]:
    """Send one prompt through the same chain the extractor uses.

    Same order, same cooldowns, same deadline: a model that is out of quota for
    extraction is out of quota here too, so this never asks a parked model
    again. Returns the raw text and which step served it; validating the answer
    against the caller's contract is the caller's job, because only the caller
    knows what a usable answer looks like.
    """
    chain = providers()
    if not chain:
        raise RuntimeError("no AI provider is configured")
    timeout = ATTEMPT_TIMEOUT if timeout is None else timeout
    deadline_seconds = REQUEST_DEADLINE if deadline_seconds is None else deadline_seconds
    steps = plan(chain)
    if not steps:
        raise RuntimeError("no model is available for the configured keys")

    started = time.time()
    attempts: List[str] = []
    for step in steps:
        if time.time() - started > deadline_seconds:
            attempts.append("%s:skipped_deadline" % step["provider"])
            break
        label = "%s/%s" % (step["provider"], step["model"])
        remaining = max(3.0, deadline_seconds - (time.time() - started))
        try:
            if step["kind"] == "gemini":
                text = _gemini_once(prompt, step["key"], step["model"], min(timeout, remaining),
                                    schema, temperature, max_output_tokens)
            else:
                text = _groq_once(prompt, step["key"], step["model"], min(timeout, remaining),
                                  max_output_tokens)
            if not str(text or "").strip():
                raise RuntimeError("empty response")
            attempts.append(label + ":ok")
            _COOLDOWN.pop(label, None)
            _log("ask served_by=%s model=%s attempts=%s"
                 % (step["provider"], step["model"], " | ".join(attempts)))
            return {"text": text, "provider": step["provider"], "model": step["model"],
                    "attempts": attempts}
        except Exception as error:  # noqa: BLE001 - any failure moves to the next step
            message = str(error)[:220]
            attempts.append("%s:failed(%s)" % (label, message))
            _cool(label, COOLDOWN_QUOTA_SECONDS if ("429" in message or "quota" in message.lower()) else COOLDOWN_SECONDS)

    _log("ask failed attempts=%s" % " | ".join(attempts))
    raise RuntimeError("; ".join(attempts)[:300])


# ---------------------------------------------------------------------------
# Public entry point
# ---------------------------------------------------------------------------

def extract(brief: str, timeout: Optional[float] = None, deadline_seconds: Optional[float] = None) -> Dict[str, Any]:
    """Walk the chain in order. Raises only when every step failed.

    Returns {"requirements": [...], "provider": "gemini#1", "model": "...",
             "attempts": ["gemini#1/gemini-3.5-flash-lite:ok", ...],
             "shifted": bool, "chain": [...]}
    """
    chain = providers()
    if not chain:
        raise RuntimeError("no AI provider is configured")

    timeout = ATTEMPT_TIMEOUT if timeout is None else timeout
    deadline_seconds = REQUEST_DEADLINE if deadline_seconds is None else deadline_seconds
    steps = plan(chain)
    if not steps:
        raise RuntimeError("no model is available for the configured keys")

    started = time.time()
    attempts: List[str] = []
    served: Optional[Tuple[str, str, List[Dict[str, Any]]]] = None

    for step in steps:
        if time.time() - started > deadline_seconds:
            attempts.append("%s:skipped_deadline" % step["provider"])
            break
        label = "%s/%s" % (step["provider"], step["model"])
        remaining = max(3.0, deadline_seconds - (time.time() - started))
        try:
            if step["kind"] == "gemini":
                requirements = _call_gemini_model(brief, step["key"], step["model"], min(timeout, remaining))
            else:
                requirements = _call_groq_model(brief, step["key"], step["model"], min(timeout, remaining))
            attempts.append(label + ":ok")
            served = (step["provider"], step["model"], requirements)
            _COOLDOWN.pop(label, None)
            break
        except Exception as error:  # noqa: BLE001 - any failure moves to the next step
            message = str(error)[:220]
            attempts.append("%s:failed(%s)" % (label, message))
            _cool(label, COOLDOWN_QUOTA_SECONDS if ("429" in message or "quota" in message.lower()) else COOLDOWN_SECONDS)

    first_provider = steps[0]["provider"]
    result: Dict[str, Any] = {
        "provider": served[0] if served else None,
        "model": served[1] if served else None,
        "attempts": attempts,
        "shifted": bool(served and served[0] != first_provider),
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
