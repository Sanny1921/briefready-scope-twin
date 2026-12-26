"""POST /api/projects -> save, list or fetch a project (improvement 2).

One function, three verbs on the body: {"action": "save"|"list"|"get", ...}.
Flat endpoint, ids in the body, because the Python runtime gives one function
per file and dynamic routes are not worth the fight.
"""
import os
import sys
from http.server import BaseHTTPRequestHandler

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import core  # noqa: E402


class handler(BaseHTTPRequestHandler):
    action = "projects"

    def log_message(self, fmt, *args):
        return

    def do_OPTIONS(self):  # noqa: N802
        core.send_json(self, 204, {})

    def do_GET(self):  # noqa: N802
        core.route(self, self.action)

    def do_POST(self):  # noqa: N802
        core.route(self, self.action)
