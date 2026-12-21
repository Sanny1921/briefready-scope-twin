"""BriefReady API - a single Python serverless function.

Routes are exposed by one thin file per endpoint (analyze.py, simulate.py,
apply.py, health.py) so Vercel's zero-config Python runtime maps them to
/api/<name>. `route()` is shared with the local dev server.
"""
from __future__ import annotations

import json
import os
import sys
import traceback

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import service  # noqa: E402

MAX_BODY_BYTES = 96 * 1024


def send_json(request, status: int, payload: dict) -> None:
    body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
    request.send_response(status)
    request.send_header("Content-Type", "application/json; charset=utf-8")
    request.send_header("Content-Length", str(len(body)))
    request.send_header("Cache-Control", "no-store")
    request.send_header("Access-Control-Allow-Origin", "*")
    request.send_header("Access-Control-Allow-Headers", "Content-Type")
    request.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
    request.end_headers()
    request.wfile.write(body)


def read_json(request) -> dict:
    try:
        length = int(request.headers.get("Content-Length") or 0)
    except (TypeError, ValueError):
        length = 0
    if length <= 0:
        return {}
    if length > MAX_BODY_BYTES:
        raise ValueError("Request body is too large.")
    raw = request.rfile.read(length)
    try:
        data = json.loads(raw.decode("utf-8"))
    except (UnicodeDecodeError, json.JSONDecodeError):
        raise ValueError("Request body must be valid JSON.")
    if not isinstance(data, dict):
        raise ValueError("Request body must be a JSON object.")
    return data


ACTIONS = ("health", "example", "models", "analyze", "simulate", "apply")


def route(request, action: str) -> None:
    """Handle one request for the given action, whatever the HTTP method."""
    try:
        if action in ("health", "example", "models"):
            if action == "health":
                payload = service.health()
            elif action == "example":
                payload = service.example()
            else:
                payload = service.model_catalogue()
            send_json(request, 200, payload)
            return

        body = read_json(request)
        if action == "analyze":
            mode = str(body.get("mode") or "").lower()
            if mode in ("rules", "ai", "engine"):
                send_json(request, 200, service.analyse_stage(
                    body.get("brief", ""), mode, body.get("requirements"), body.get("engine")))
            else:
                send_json(request, 200, service.analyse_brief(body.get("brief", ""), allow_llm=not body.get("fast")))
            return
        if action == "simulate":
            send_json(request, 200, service.simulate_change(body.get("project") or {}, body.get("change", "")))
            return
        if action == "apply":
            send_json(request, 200, service.apply_scenario(body.get("twin") or {}))
            return
        send_json(request, 404, {"error": "Not found"})
    except ValueError as error:
        send_json(request, 400, {"error": str(error)})
    except Exception:  # noqa: BLE001
        traceback.print_exc()
        send_json(request, 500, {"error": "Unexpected server error."})
