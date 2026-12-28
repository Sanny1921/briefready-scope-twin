"""POST /api/alternatives -> what else would deliver this requirement's outcome,
and what happens when one of those is applied.

  {"analysis": {...}, "project": {...}, "requirement_id": "R6"}
      -> the current approach, 2-3 alternatives generated from this project's
         own context, and their effort against the current line.

  {"action": "apply", "analysis": {...}, "project": {...}, "requirement_id": "R6",
   "alternative": {...}}
      -> the project with that approach written in, the recomputed effort range
         and dependency links, and a plain account of what changed.

  {"action": "undo", "analysis": {...}, "project": {...}, "requirement_id": "R6"}
      -> the approach that was there before, put back.
"""
import os
import sys
from http.server import BaseHTTPRequestHandler

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import core  # noqa: E402


class handler(BaseHTTPRequestHandler):
    action = "alternatives"

    def log_message(self, fmt, *args):
        return

    def do_OPTIONS(self):  # noqa: N802
        core.send_json(self, 204, {})

    def do_GET(self):  # noqa: N802
        core.route(self, self.action)

    def do_POST(self):  # noqa: N802
        core.route(self, self.action)
