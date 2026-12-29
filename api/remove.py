"""POST /api/remove -> what taking one scope item out would cause, what could
take its place, and the scenario that keeps it.

  {"action": "impact", "analysis": {...}, "item": {"kind": "requirement", "requirement_id": "R4"},
   "rate": 1200}
      -> the project rebuilt without it, and every difference that follows.

  {"action": "replace", "analysis": {...}, "item": {...}, "impact": {...}}
      -> 2-3 replacements generated from this project's own context.

  {"action": "apply", "analysis": {...}, "item": {...}, "replacement": {...}, "rate": 1200,
   "name": "Without payments"}
      -> the project with the removal written in, and the scenario to save.

An item is one requirement ("kind": "requirement", "requirement_id") or one
dependency link ("kind": "dependency", "from", "to"). Nothing is written until
an apply, and an apply only builds the project and the scenario for the caller
to keep: it does not touch the working project.
"""
import os
import sys
from http.server import BaseHTTPRequestHandler

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import core  # noqa: E402


class handler(BaseHTTPRequestHandler):
    action = "remove"

    def log_message(self, fmt, *args):
        return

    def do_OPTIONS(self):  # noqa: N802
        core.send_json(self, 204, {})

    def do_GET(self):  # noqa: N802
        core.route(self, self.action)

    def do_POST(self):  # noqa: N802
        core.route(self, self.action)
