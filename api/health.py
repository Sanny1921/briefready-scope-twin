"""GET /api/health -> service status and whether Gemini is configured"""
import os
import sys
from http.server import BaseHTTPRequestHandler

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import core  # noqa: E402


class handler(BaseHTTPRequestHandler):
    action = "health"

    def log_message(self, fmt, *args):
        return

    def do_OPTIONS(self):  # noqa: N802
        core.send_json(self, 204, {})

    def do_GET(self):  # noqa: N802
        core.route(self, self.action)

    def do_POST(self):  # noqa: N802
        core.route(self, self.action)
